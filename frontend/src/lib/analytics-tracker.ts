// First-party storefront analytics tracker (v2).
// Sends lightweight beacons to POST /api/v1/public/analytics/collect.
// - No third-party cookies or PII
// - Accurate active engagement time (paused in background tabs) & scroll depth
// - 30-minute rolling sessions with preserved landing attribution (referrer + UTMs)
// - Never throws and never blocks UI rendering

const COLLECT_URL = '/api/v1/public/analytics/collect';
const VID_STORAGE_KEY = 'vco_an_vid_v1';
const SESSION_STORAGE_KEY = 'vco_an_sess_v1';
const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes inactivity
const HEARTBEAT_INTERVAL_MS = 15 * 1000; // keep live presence & engagement fresh

interface SessionState {
  sid: string;
  nv: boolean;
  lastActivity: number;
  ref: string;
  landingQuery: string;
}

interface CollectEventPayload {
  t: 'pageview' | 'event' | 'engagement';
  id: string;
  n?: string;
  u?: string;
  ti?: string;
  e?: number;
  sc?: number;
  p?: Record<string, string | number | boolean>;
  v?: number;
}

interface CollectBody {
  v: number;
  vid: string;
  sid: string;
  nv: boolean;
  sw: number;
  sh?: number;
  ih?: number;
  ow?: number;
  oh?: number;
  tp: number;
  hi?: number;
  lang: string;
  tz?: string;
  gl?: string;
  imf?: number;
  wd: boolean;
  hl?: boolean;
  src: {
    r: string;
    q: string;
  };
  ev: CollectEventPayload[];
}

let memoryVid = '';
let memorySession: SessionState | null = null;

// Active pageview engagement tracking state
let activePageUid = '';
let activePageHref = '';
let lastPageviewHref = '';
let lastPageviewAt = 0;
let engagedAccumMs = 0;
let visibleSince: number | null = null;
let maxScrollPct = 0;
let lastFlushedEngagedMs = 0;
let lastFlushedScrollPct = 0;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let listenersAttached = false;
let scrollRafPending = false;
let humanInteractionCount = 0;
let lastPtrX = -1;
let lastPtrY = -1;
let cachedWebGLRenderer: string | null = null;

function getWebGLRenderer(): string {
  if (cachedWebGLRenderer !== null) return cachedWebGLRenderer;
  cachedWebGLRenderer = '';
  if (typeof document === 'undefined') return '';
  try {
    const cv = document.createElement('canvas');
    const gl = (cv.getContext('webgl') || cv.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (typeof r === 'string') cachedWebGLRenderer = r.slice(0, 96);
    }
  } catch {
    // ignore
  }
  return cachedWebGLRenderer;
}

function countFailedVisibleImages(): number {
  if (typeof document === 'undefined') return 0;
  try {
    const imgs = document.querySelectorAll('img');
    let failed = 0;
    for (let i = 0; i < imgs.length && i < 40; i++) {
      const img = imgs[i];
      if (!img.complete) continue;
      if (img.naturalWidth === 0 && (img.getAttribute('src') || img.currentSrc)) {
        const rect = img.getBoundingClientRect();
        if (rect.width >= 20 && rect.height >= 20) failed += 1;
      }
    }
    return failed;
  } catch {
    return 0;
  }
}

function generateId(prefix = ''): string {
  const bytes = new Uint8Array(12);
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = prefix;
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function getOrCreateVisitorId(): { vid: string; isNew: boolean } {
  if (typeof window === 'undefined') return { vid: '', isNew: false };
  try {
    const existing = window.localStorage.getItem(VID_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,40}$/.test(existing)) {
      memoryVid = existing;
      return { vid: existing, isNew: false };
    }
    const created = generateId('v_');
    window.localStorage.setItem(VID_STORAGE_KEY, created);
    memoryVid = created;
    return { vid: created, isNew: true };
  } catch {
    if (memoryVid) return { vid: memoryVid, isNew: false };
    memoryVid = generateId('v_');
    return { vid: memoryVid, isNew: true };
  }
}

function isSameHost(urlStr: string): boolean {
  if (!urlStr || typeof window === 'undefined') return false;
  try {
    const parsed = new URL(urlStr);
    const a = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const b = window.location.hostname.toLowerCase().replace(/^www\./, '');
    return a === b;
  } catch {
    return false;
  }
}

function hasCampaignParams(search: string): boolean {
  if (!search) return false;
  return /[?&](utm_source|utm_medium|utm_campaign|gclid|gbraid|wbraid|fbclid|msclkid|ttclid)=/i.test(search);
}

function getOrCreateSession(isNewVisitorHint: boolean): SessionState {
  const now = Date.now();
  let state: SessionState | null = null;

  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionState>;
      if (parsed && typeof parsed.sid === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(parsed.sid)) {
        state = {
          sid: parsed.sid,
          nv: Boolean(parsed.nv),
          lastActivity: Number(parsed.lastActivity) || 0,
          ref: typeof parsed.ref === 'string' ? parsed.ref : '',
          landingQuery: typeof parsed.landingQuery === 'string' ? parsed.landingQuery : '',
        };
      }
    }
  } catch {
    state = memorySession;
  }

  const currentSearch = typeof window !== 'undefined' ? window.location.search || '' : '';
  let currentRef = typeof document !== 'undefined' ? document.referrer || '' : '';
  if (!currentRef || isSameHost(currentRef)) {
    try {
      const savedRef = window.sessionStorage.getItem('vco_pow_ref') || '';
      if (savedRef && !isSameHost(savedRef)) {
        currentRef = savedRef;
        window.sessionStorage.removeItem('vco_pow_ref');
      }
    } catch {
      // ignore storage access issues
    }
  }
  const expired = !state || now - state.lastActivity > SESSION_TIMEOUT_MS;

  // Start a new session on expiration or if a fresh external campaign link lands
  const newCampaignArrival =
    !expired &&
    state !== null &&
    hasCampaignParams(currentSearch) &&
    currentSearch !== state.landingQuery &&
    currentRef !== '' &&
    !isSameHost(currentRef);

  if (expired || newCampaignArrival || !state) {
    state = {
      sid: generateId('s_'),
      nv: isNewVisitorHint,
      lastActivity: now,
      ref: currentRef && !isSameHost(currentRef) ? currentRef.slice(0, 1000) : '',
      landingQuery: currentSearch.slice(0, 1000),
    };
  } else {
    state.lastActivity = now;
  }

  memorySession = state;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota / private mode
  }
  return state;
}

function detectHeadlessAutomation(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(
    w._phantom ||
      w.callPhantom ||
      w.__nightmare ||
      w.__playwright ||
      w.__puppeteer_evaluation_script__ ||
      w.domAutomation ||
      w.domAutomationController
  );
}

function shouldSkipCurrentPath(): boolean {
  if (typeof window === 'undefined') return true;
  const p = window.location.pathname || '/';
  return p === '/admin' || p.startsWith('/admin/');
}

function sendPayload(events: CollectEventPayload[], useBeacon = false): void {
  if (typeof window === 'undefined' || events.length === 0 || shouldSkipCurrentPath()) return;

  const { vid, isNew } = getOrCreateVisitorId();
  if (!vid) return;
  const session = getOrCreateSession(isNew);

  let tz = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    // ignore
  }

  const body: CollectBody = {
    v: 1,
    vid,
    sid: session.sid,
    nv: session.nv,
    sw: Math.round(window.screen?.width || window.innerWidth || 0),
    sh: Math.round(window.screen?.height || window.innerHeight || 0),
    ih: Math.round(window.innerHeight || 0),
    ow: Math.round(window.outerWidth || 0),
    oh: Math.round(window.outerHeight || 0),
    tp: typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0,
    hi: humanInteractionCount,
    lang: typeof navigator !== 'undefined' ? (navigator.language || '').slice(0, 20) : '',
    tz: tz.slice(0, 48),
    gl: getWebGLRenderer(),
    imf: events.some((ev) => ev.t === 'engagement') ? countFailedVisibleImages() : 0,
    wd: typeof navigator !== 'undefined' ? Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver) : false,
    hl: detectHeadlessAutomation(),
    src: {
      r: session.ref,
      q: session.landingQuery,
    },
    ev: events,
  };

  const json = JSON.stringify(body);

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([json], { type: 'text/plain;charset=UTF-8' });
      if (navigator.sendBeacon(COLLECT_URL, blob)) return;
    } catch {
      // fall through to fetch keepalive
    }
  }

  try {
    void fetch(COLLECT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: json,
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore network errors
  }
}

function computeCurrentScrollPct(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  const docEl = document.documentElement;
  const body = document.body;
  const scrollTop = window.scrollY || docEl?.scrollTop || body?.scrollTop || 0;
  const viewportH = window.innerHeight || docEl?.clientHeight || 0;
  const docH = Math.max(
    body?.scrollHeight || 0,
    docEl?.scrollHeight || 0,
    viewportH
  );
  if (docH <= 0) return 0;
  if (docH <= viewportH + 16) return 100;
  const pct = Math.round(((scrollTop + viewportH) / docH) * 100);
  return Math.max(0, Math.min(100, pct));
}

function getLiveEngagedMs(): number {
  let total = engagedAccumMs;
  if (visibleSince !== null) {
    total += Math.max(0, Date.now() - visibleSince);
  }
  return Math.min(total, 6 * 3600 * 1000);
}

function flushEngagement(useBeacon: boolean): void {
  if (!activePageUid || shouldSkipCurrentPath()) return;
  const currentScroll = computeCurrentScrollPct();
  if (currentScroll > maxScrollPct) maxScrollPct = currentScroll;

  const engagedMs = Math.round(getLiveEngagedMs());
  const scrollPct = maxScrollPct;

  // Avoid noisy zero-delta heartbeats
  if (engagedMs - lastFlushedEngagedMs < 1000 && scrollPct <= lastFlushedScrollPct) {
    return;
  }

  lastFlushedEngagedMs = engagedMs;
  lastFlushedScrollPct = scrollPct;

  sendPayload(
    [
      {
        t: 'engagement',
        id: activePageUid,
        e: engagedMs,
        sc: scrollPct,
      },
    ],
    useBeacon
  );
}

function attachGlobalListeners(): void {
  if (listenersAttached || typeof window === 'undefined' || typeof document === 'undefined') return;
  listenersAttached = true;

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      if (visibleSince !== null) {
        engagedAccumMs += Math.max(0, Date.now() - visibleSince);
        visibleSince = null;
      }
      flushEngagement(true);
    } else if (document.visibilityState === 'visible') {
      if (visibleSince === null) {
        visibleSince = Date.now();
      }
    }
  };

  const onPageHide = () => {
    if (visibleSince !== null) {
      engagedAccumMs += Math.max(0, Date.now() - visibleSince);
      visibleSince = null;
    }
    flushEngagement(true);
  };

  const onScroll = () => {
    if (scrollRafPending) return;
    scrollRafPending = true;
    window.requestAnimationFrame(() => {
      scrollRafPending = false;
      const pct = computeCurrentScrollPct();
      if (pct > maxScrollPct) maxScrollPct = pct;
    });
  };

  const onHumanPointerMove = (e: PointerEvent) => {
    if (!e.isTrusted) return;
    const dx = lastPtrX < 0 ? 0 : Math.abs(e.clientX - lastPtrX);
    const dy = lastPtrY < 0 ? 0 : Math.abs(e.clientY - lastPtrY);
    if (lastPtrX < 0 || dx + dy >= 15) {
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      if (humanInteractionCount < 500) humanInteractionCount += 1;
    }
  };
  const onHumanTrustedInput = (e: Event) => {
    if (!e.isTrusted) return;
    if (humanInteractionCount < 500) humanInteractionCount += 1;
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('pointermove', onHumanPointerMove, { passive: true });
  window.addEventListener('wheel', onHumanTrustedInput, { passive: true });
  window.addEventListener('touchstart', onHumanTrustedInput, { passive: true });
  window.addEventListener('pointerdown', onHumanTrustedInput, { passive: true });
  window.addEventListener('keydown', onHumanTrustedInput, { passive: true });

  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        flushEngagement(false);
      }
    }, HEARTBEAT_INTERVAL_MS);
  }
}

/**
 * Record a storefront pageview. Flushes engagement for any previous page first.
 */
export function trackPageview(explicitUrl?: string): void {
  if (typeof window === 'undefined' || shouldSkipCurrentPath()) return;
  attachGlobalListeners();

  const href = explicitUrl || window.location.href;
  const now = Date.now();

  // Deduplicate StrictMode double-invoke or redundant re-renders on the same URL
  if (href === lastPageviewHref && now - lastPageviewAt < 800) {
    return;
  }

  const events: CollectEventPayload[] = [];

  // Bundle final engagement of the previous page in the same beacon
  if (activePageUid && activePageHref && activePageHref !== href) {
    const prevEngaged = Math.round(getLiveEngagedMs());
    const prevScroll = Math.max(maxScrollPct, computeCurrentScrollPct());
    if (prevEngaged >= 500 || prevScroll > lastFlushedScrollPct) {
      events.push({
        t: 'engagement',
        id: activePageUid,
        e: prevEngaged,
        sc: prevScroll,
      });
    }
  }

  // Start new pageview tracking window
  const uid = generateId('pv_');
  activePageUid = uid;
  activePageHref = href;
  lastPageviewHref = href;
  lastPageviewAt = now;
  engagedAccumMs = 0;
  visibleSince = document.visibilityState === 'visible' ? now : null;
  maxScrollPct = computeCurrentScrollPct();
  lastFlushedEngagedMs = 0;
  lastFlushedScrollPct = 0;

  events.push({
    t: 'pageview',
    id: uid,
    u: href,
    ti: (typeof document !== 'undefined' ? document.title : '').slice(0, 300),
  });

  sendPayload(events, false);
}

/**
 * Record a named storefront conversion or interaction event
 * (e.g. add_to_cart, begin_checkout, purchase, search).
 */
export function trackAnalyticsEvent(
  name: string,
  options?: {
    props?: Record<string, string | number | boolean | null | undefined>;
    value?: number;
    url?: string;
  }
): void {
  if (typeof window === 'undefined' || shouldSkipCurrentPath()) return;
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) return;

  const cleanProps: Record<string, string | number | boolean> = {};
  if (options?.props) {
    for (const [k, val] of Object.entries(options.props)) {
      if (val === null || val === undefined || val === '') continue;
      if (!/^[a-z][a-z0-9_]{0,29}$/.test(k)) continue;
      if (typeof val === 'string') cleanProps[k] = val.slice(0, 200);
      else if (typeof val === 'number' && Number.isFinite(val)) cleanProps[k] = val;
      else if (typeof val === 'boolean') cleanProps[k] = val;
    }
  }

  const val = typeof options?.value === 'number' && Number.isFinite(options.value) && options.value > 0
    ? Math.round(options.value * 100) / 100
    : undefined;

  sendPayload(
    [
      {
        t: 'event',
        id: generateId('ev_'),
        n: name,
        u: options?.url || window.location.href,
        p: Object.keys(cleanProps).length > 0 ? cleanProps : undefined,
        v: val,
      },
    ],
    false
  );
}
