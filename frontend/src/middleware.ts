import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { PUBLIC_CONTENT_SIGNAL_POLICY, isPrivateRobotsPath } from '@/lib/robots';
import { renderPoWChallengeHTML, type PoWChallengePayload } from '@/lib/shield-pow-html';

// Define protected routes
const protectedRoutes = ['/admin'];
const authRoutes = ['/admin/login', '/admin/forgot-password'];

// List of search engine crawlers
const SEARCH_ENGINE_BOTS = [
  'googlebot',
  'bingbot',
  'slurp', // Yahoo
  'duckduckbot',
  'baiduspider',
  'yandexbot',
  'facebookexternalhit',
  'twitterbot',
  'linkedinbot',
  'whatsapp',
  'telegrambot',
  // AI search engine bots
  'gptbot',
  'oai-searchbot',
  'chatgpt-user',
  'perplexitybot',
  'claudebot',
  'anthropic-ai',
  'google-extended',
  'applebot',
  'cohere-ai',
];

function isSearchEngineCrawler(userAgent: string): boolean {
  const ua = userAgent.toLowerCase();
  return SEARCH_ENGINE_BOTS.some(bot => ua.includes(bot));
}

const CORE_SEO_BOT_PATTERNS = [
  'googlebot',
  'google-inspectiontool',
  'storebot-google',
  'googleother',
  'google-extended',
  'google-cloudvertexbot',
  'adsbot-google',
  'bingbot',
  'bingpreview',
  'adidxbot',
  'msnbot',
  'applebot',
  'gptbot',
  'oai-searchbot',
  'chatgpt-user',
  'perplexitybot',
  'perplexity-user',
];

const HARD_BLOCK_SCRAPER_PATTERNS = [
  'chrome/99.0.4844.51',
  'chrome/48.0.2564.116',
  'chrome/101.0.4951.64',
  'headlesschrome',
  'phantomjs',
];

const CLAIMED_OFFICIAL_BOT_PATTERNS = [
  'googlebot',
  'google-inspectiontool',
  'storebot-google',
  'googleother',
  'google-extended',
  'google-cloudvertexbot',
  'adsbot-google',
  'bingbot',
  'bingpreview',
  'adidxbot',
  'msnbot',
  'applebot',
  'gptbot',
  'oai-searchbot',
  'chatgpt-user',
  'perplexitybot',
  'perplexity-user',
  'baiduspider',
  'erniebot',
  'baidu-yunguance',
  'yandexbot',
  'yandeximages',
  'yandexmobilebot',
  'yandexrenderingbot',
  'duckduckbot',
  'duckassistbot',
  // Chinese AI & Search crawlers (Doubao/ByteDance, DeepSeek, Kimi, Qwen/Quark, Yuanbao/Sogou, Zhipu, Huawei, 360, Metaso, MiniMax...)
  'bytespider',
  'bytedance',
  'doubao',
  'tiktokspider',
  'toutiaospider',
  'coze',
  'deepseek',
  'kimi',
  'moonshot',
  'qwen',
  'tongyi',
  'yisouspider',
  'quarkbot',
  'shenma',
  'yuanbao',
  'hunyuan',
  'sogou',
  'tencentbot',
  'chatglm',
  'zhipu',
  'glm-bot',
  'petalbot',
  'petalsearch',
  'pangubot',
  '360spider',
  'haosouspider',
  'namiai',
  'metaso',
  'minimax',
  'hailuo',
  'stepbot',
  'stepfun',
  'sparkbot',
  'iflytek',
  'youdaobot',
  // Global AI & Ecosystem crawlers
  'claudebot',
  'anthropic-ai',
  'claude-web',
  'claude-user',
  'claude-searchbot',
  'meta-webindexer',
  'meta-externalagent',
  'meta-externalfetcher',
  'facebookbot',
  'facebookexternalhit',
  'amazonbot',
  'cloudflare-ai-search',
  'cloudflare-autorag',
  'cohere-ai',
  'youbot',
  'mistralai',
  'diffbot',
  'twitterbot',
  'linkedinbot',
  'telegrambot',
  'whatsapp',
  'slackbot',
];

const BLOCKED_COMMERCIAL_BOT_PATTERNS = [
  'serankingbacklinksbot',
  'seranking',
  'keenablebot',
  'epochal-search',
  'ahrefsbot',
  'semrushbot',
  'mj12bot',
  'dotbot',
  'blexbot',
  'barkrowler',
  'dataforseobot',
  'megaindex',
  'rogerbot',
  'turnitin',
  'imagesiftbot',
  'omgili',
  'webmeup',
  'zoominfobot',
  'ltx71',
  'seekport',
  'censysinspect',
  'zgrab',
  'masscan',
  'httrack',
  'nuclei',
  'sqlmap',
  'nikto',
];

const UNKNOWN_BOT_RE = /(?:^|[^a-z0-9])(?:[a-z0-9_-]{0,24}bot|crawler|spider|scraper|archiver|fetcher|indexer)(?:$|[^a-z0-9])/i;

const TRUSTED_REFERER_HOSTS = [
  'vcocncspare.com',
  'google.',
  'bing.com',
  'baidu.com',
  'yandex.',
  'duckduckgo.com',
  'yahoo.com',
  'ecosia.org',
  'search.brave.com',
  'chatgpt.com',
  'openai.com',
  'perplexity.ai',
  'claude.ai',
  'doubao.com',
  'deepseek.com',
  'kimi.moonshot.cn',
  'kimi.com',
  'tongyi.aliyun.com',
  'qianwen.',
  'yuanbao.tencent.com',
  'sogou.com',
  'so.com',
  'sm.cn',
  'quark.cn',
  'metaso.cn',
  'linkedin.com',
  'youtube.com',
  'facebook.com',
  't.co',
  'reddit.com',
  'github.com',
];

const STATIC_EXT_RE = /\.(?:ico|png|jpe?g|gif|svg|webp|avif|css|js|mjs|woff2?|ttf|eot|map|pdf|txt|xml|webmanifest)$/i;

const SCRIPT_SCRAPER_PATTERNS = [
  'python-requests',
  'python-urllib',
  'aiohttp',
  'httpx',
  'scrapy',
  'curl/',
  'wget/',
  'go-http-client',
  'libwww-perl',
  'java/',
  'okhttp',
  'axios/',
  'node-fetch',
  'headlesschrome',
  'puppeteer',
  'playwright',
  'phantomjs',
  'selenium',
];

const SHIELD_SKIP_PREFIXES = ['/admin', '/account', '/checkout', '/unsubscribe', '/homepage-preview', '/page-preview'];

// Bounded in-memory caches inside middleware process (zero memory leak)
const botVerdictCache = new Map<string, { action: string; expires: number }>();
const localBanCache = new Map<string, number>();
const subnetWindowCache = new Map<string, { count: number; expires: number }>();
const ipCatalogWindow = new Map<string, { count: number; expires: number }>();
const subCatalogWindow = new Map<string, { count: number; expires: number }>();
const verifiedPassCache = new Map<string, number>();

function extractExternalClientIP(request: NextRequest): string {
  const cf = (request.headers.get('cf-connecting-ip') || '').trim();
  if (cf) return cf;
  const xff = (request.headers.get('x-forwarded-for') || '').split(',')[0]?.trim() || '';
  if (xff) return xff;
  return (request.headers.get('x-real-ip') || '').trim();
}

function isPrivateOrEmptyIP(ip: string): boolean {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true;
  }
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function ipv4Subnet24(ip: string): string {
  const parts = ip.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  return ip.slice(0, 20);
}

function ipv4Subnet16(ip: string): string {
  const parts = ip.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.0.0/16`;
  return '';
}

// Lightweight 8-second in-memory hotlist synced from Go backend (/api/v1/public/shield/hotlist).
// Enforces manual admin bans (IP /24 /16), honeypot bans, and auto-detected headless farm PoW subnets
// in <0.01ms RAM lookup with ZERO per-request network hop on normal browsers.
const shieldHotlist = {
  enabled: true,
  powEnabled: true,
  powMode: 'global' as 'off' | 'risk' | 'catalog' | 'global',
  strictCatalogPoW: false,
  forceGlobalPoW: true,
  bannedIPs: new Set<string>(),
  bannedSubnets: new Set<string>(),
  powSubnets: new Set<string>(),
  expires: 0,
  refreshing: null as Promise<void> | null,
};

function ensureShieldHotlistFresh(nowMs: number): Promise<void> | null {
  if (nowMs < shieldHotlist.expires) return null;
  if (shieldHotlist.refreshing) return shieldHotlist.refreshing;
  const p = (async () => {
    try {
      const res = await fetch(`${getBackendBaseUrl()}/api/v1/public/shield/hotlist`, {
        method: 'GET',
        signal: AbortSignal.timeout(1200),
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        const d = json?.data;
        if (d) {
          shieldHotlist.enabled = Boolean(d.enabled);
          const mode = d.pow_mode === 'off' || d.pow_mode === 'risk' || d.pow_mode === 'catalog' || d.pow_mode === 'global'
            ? d.pow_mode
            : (!d.enabled || d.pow_enabled === false)
              ? 'off'
              : d.force_global_pow
                ? 'global'
                : d.strict_catalog_pow
                  ? 'catalog'
                  : 'risk';
          shieldHotlist.powMode = mode;
          shieldHotlist.powEnabled = mode !== 'off';
          shieldHotlist.strictCatalogPoW = mode === 'catalog';
          shieldHotlist.forceGlobalPoW = mode === 'global';
          shieldHotlist.bannedIPs = new Set<string>(Array.isArray(d.banned_ips) ? d.banned_ips : []);
          shieldHotlist.bannedSubnets = new Set<string>(Array.isArray(d.banned_subnets) ? d.banned_subnets : []);
          shieldHotlist.powSubnets = new Set<string>(Array.isArray(d.pow_subnets) ? d.pow_subnets : []);
        }
      }
    } catch {
      // keep previous hotlist snapshot on transient error
    } finally {
      shieldHotlist.expires = Date.now() + 8_000;
      shieldHotlist.refreshing = null;
    }
  })();
  shieldHotlist.refreshing = p;
  return p;
}

function isClaimedOfficialBotUA(ua: string): boolean {
  const lower = ua.toLowerCase();
  return CLAIMED_OFFICIAL_BOT_PATTERNS.some((p) => lower.includes(p));
}

function isCoreSEOBotUA(ua: string): boolean {
  const lower = ua.toLowerCase();
  return CORE_SEO_BOT_PATTERNS.some((p) => lower.includes(p));
}

function isBlockedCommercialBotUA(ua: string): boolean {
  const lower = ua.toLowerCase();
  return (
    BLOCKED_COMMERCIAL_BOT_PATTERNS.some((p) => lower.includes(p)) ||
    HARD_BLOCK_SCRAPER_PATTERNS.some((p) => lower.includes(p))
  );
}

function isCatalogPath(pathname: string): boolean {
  return (
    pathname === '/products' ||
    pathname.startsWith('/products/') ||
    pathname === '/categories' ||
    pathname.startsWith('/categories/')
  );
}

function hasTrustedLandingReferer(referer: string): boolean {
  if (!referer) return false;
  try {
    const host = new URL(referer).hostname.toLowerCase();
    return TRUSTED_REFERER_HOSTS.some((h) => host.includes(h));
  } catch {
    return false;
  }
}

function bumpWindowCounter(
  store: Map<string, { count: number; expires: number }>,
  key: string,
  windowMs: number,
  now: number
): number {
  if (store.size > 3000) {
    for (const [k, v] of store) {
      if (now > v.expires) store.delete(k);
    }
  }
  const ent = store.get(key);
  if (!ent || now > ent.expires) {
    store.set(key, { count: 1, expires: now + windowMs });
    return 1;
  }
  ent.count += 1;
  return ent.count;
}

function detectLocalScraperRisk(request: NextRequest, clientIP: string, ua: string, pathname: string): string {
  const lower = ua.toLowerCase().trim();
  if (!lower) return 'empty_ua';
  if (SCRIPT_SCRAPER_PATTERNS.some((p) => lower.includes(p))) return 'script_ua';

  // Unknown unapproved *bot/*crawler/*spider/*scraper UA (approved search & AI GEO bots already handled by claimedBot)
  if (!lower.includes('cubot') && UNKNOWN_BOT_RE.test(lower)) {
    return 'unknown_bot_ua';
  }

  // Real domestic super-app WebViews (WeChat/DingTalk/Alipay) skip heuristic-only checks in risk/catalog mode
  // (mqqbrowser removed because headless scrapers frequently spoof Huawei MQQBrowser UA)
  if (/(micromessenger|dingtalk|alipayclient)/i.test(ua)) {
    return '';
  }

  // Classic curl_cffi / tls-client hardcoded ChromeOS impersonation template
  if (ua.includes('CrOS x86_64 14541.0.0')) {
    return 'cros_impersonation';
  }

  const acceptLang = (request.headers.get('accept-language') || '').trim();
  const chromeMatch = ua.match(/Chrome\/(\d+)\./i);
  if (chromeMatch) {
    const major = Number(chromeMatch[1]);
    // Only flag fossil spoofed Chrome (<85); real Win7/dual-core browsers (85-114) pass freely
    if (Number.isFinite(major) && major > 0 && major < 85) {
      return `ancient_chrome_${major}`;
    }
    const proto = request.headers.get('x-forwarded-proto') || request.nextUrl.protocol;
    const isHttps = proto.includes('https');
    const secMode = request.headers.get('sec-fetch-mode') || '';
    const secSite = request.headers.get('sec-fetch-site') || '';
    // Require BOTH missing Sec-Fetch-* AND missing Accept-Language so proxies & CN AI web fetchers are never mischallenged
    if (major >= 100 && isHttps && !secMode && !secSite && !acceptLang) {
      return 'missing_browser_headers';
    }
  }

  const now = Date.now();
  const subKey = ipv4Subnet24(clientIP);
  const isRSC = request.headers.get('rsc') === '1' || request.headers.get('next-router-prefetch') === '1';

  if (isCatalogPath(pathname)) {
    const pageNum = Number(request.nextUrl.searchParams.get('page') || '0');
    if (Number.isFinite(pageNum) && pageNum > 8) {
      return `deep_page_${pageNum}`;
    }

    if (!isRSC) {
      // Per-IP catalog SSR scraping velocity: >=10 product/category full HTML hits in 2 min without PoW pass
      const ipCatHits = bumpWindowCounter(ipCatalogWindow, clientIP, 120_000, now);
      if (ipCatHits >= 10) {
        return 'catalog_velocity';
      }

      // Per-/24 catalog SSR scraping velocity: >=25 product/category full HTML hits in 1 min
      const subCatHits = bumpWindowCounter(subCatalogWindow, subKey, 60_000, now);
      if (subCatHits >= 25) {
        return 'subnet_catalog_burst';
      }

      // Strict Catalog PoW Mode: challenge direct no-referrer anonymous /products/* & /categories/* HTML fetches
      // (approved search/AI bots, organic search click-ins from Google/Bing/etc., internal navigation & RSC are exempt!)
      if (shieldHotlist.strictCatalogPoW && (pathname.startsWith('/products/') || pathname.startsWith('/categories/'))) {
        const ref = (request.headers.get('referer') || '').trim();
        const secSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
        if (secSite !== 'same-origin' && !hasTrustedLandingReferer(ref)) {
          return 'strict_catalog_direct';
        }
      }
    }
  }

  // Lightweight /24 subnet burst detector (triggers Go inspection above 150 req/min)
  const subAllHits = bumpWindowCounter(subnetWindowCache, subKey, 60_000, now);
  if (subAllHits > 150) return 'subnet_burst';

  return '';
}

function getBackendBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://backend:8080').replace(/\/+$/, '');
}

// decodeJwtExpiryMs reads the exp claim without verifying the signature —
// verification stays on the backend; this only improves routing so an
// expired cookie is treated as "not logged in" instead of bouncing the user
// between the login page and a 401-storming admin page.
function decodeJwtExpiryMs(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(normalized));
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

function isAuthTokenUsable(token: string | undefined): boolean {
  if (!token) return false;
  const expiry = decodeJwtExpiryMs(token);
  // Unparseable tokens are treated as expired so the user reaches the login form.
  if (expiry === null) return false;
  return expiry > Date.now();
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get('auth_token')?.value;
  const userAgent = request.headers.get('user-agent') || '';

  const indexNowKeyMatch = pathname.match(/^\/([A-Za-z0-9_-]{8,128})\.txt$/);
  if (indexNowKeyMatch) {
    const requestedKey = indexNowKeyMatch[1];
    try {
      const res = await fetch(`${getBackendBaseUrl()}/api/v1/public/indexnow/key`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        return new NextResponse('Not Found', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
          },
        });
      }

      const json = await res.json();
      const configuredKey = String(json?.data?.key || '').trim();
      if (!configuredKey || configuredKey !== requestedKey) {
        return new NextResponse('Not Found', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
          },
        });
      }

      return new NextResponse(configuredKey, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      });
    } catch {
      return new NextResponse('Not Found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      });
    }
  }

  // Redirect legacy product sitemap URLs:
  // /sitemap-products-1.xml -> /sitemap-products/1.xml
  const legacySitemapMatch = pathname.match(/^\/sitemap-products-(\d+)\.xml$/);
  if (legacySitemapMatch) {
    const url = request.nextUrl.clone();
    url.pathname = `/sitemap-products/${legacySitemapMatch[1]}.xml`;
    return NextResponse.redirect(url, 301);
  }

  // Serve /sitemap-products/:page.xml by rewriting to an internal route
  // /sitemap-products/1.xml -> /sitemap-products/1 (keeps .xml in the URL)
  const productsSitemapMatch = pathname.match(/^\/sitemap-products\/(\d+)\.xml$/);
  if (productsSitemapMatch) {
    const url = request.nextUrl.clone();
    url.pathname = `/sitemap-products/${productsSitemapMatch[1]}`;
    return NextResponse.rewrite(url);
  }

  // Handle product URL redirects for SEO-friendly URLs
  // Redirect old format /products/[sku] to new format /products/[sku]-[slug]
  if (pathname.match(/^\/products\/[A-Z0-9][A-Z0-9\-._]*$/i) && !pathname.includes('-')) {
    // This looks like an old SKU-only URL, but we need to check if it exists first
    // For now, let the route handler deal with it to avoid complexity here
  }

  // Canonicalize legacy FANUC-prefixed product URLs to the shared product slug rule.
  if (/^\/products\/FANUC-/i.test(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.replace(/^\/products\/FANUC-/i, '/products/');
    return NextResponse.redirect(url, 301);
  }

  // ── Pure-Code Anti-Bot Shield (Zero overhead on clean real browsers & verified SEO/AI bots) ──
  const externalIP = extractExternalClientIP(request);
  const hasExternalIP = !isPrivateOrEmptyIP(externalIP);

  // 1. Invisible Honeypot Trap (/_vco_trap/* — disallowed in robots.txt)
  if (pathname.startsWith('/_vco_trap/')) {
    if (hasExternalIP) {
      try {
        const trapRes = await fetch(`${getBackendBaseUrl()}/api/v1/public/shield/honeypot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip: externalIP, user_agent: userAgent, path: pathname }),
          signal: AbortSignal.timeout(1800),
          cache: 'no-store',
        });
        if (trapRes.status === 403) {
          if (localBanCache.size > 4000) localBanCache.clear();
          localBanCache.set(externalIP, Date.now() + 24 * 60 * 60 * 1000);
        }
      } catch {
        // fail-safe
      }
    }
    return new NextResponse('Forbidden', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  // 2. Skip shield on admin/auth/checkout/robots/static routes
  const skipShieldPath =
    pathname === '/robots.txt' ||
    STATIC_EXT_RE.test(pathname) ||
    SHIELD_SKIP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (hasExternalIP && !skipShieldPath && request.method === 'GET') {
    const nowMs = Date.now();
    const isColdHotlist = shieldHotlist.expires === 0;
    const refreshProm = ensureShieldHotlistFresh(nowMs);
    if (isColdHotlist && refreshProm) {
      await refreshProm;
    }

    const sub24 = ipv4Subnet24(externalIP);
    const sub16 = ipv4Subnet16(externalIP);
    const bannedUntil = localBanCache.get(externalIP);
    const isHotBanned =
      shieldHotlist.enabled &&
      (shieldHotlist.bannedIPs.has(externalIP) ||
        (sub24 && shieldHotlist.bannedSubnets.has(sub24)) ||
        (sub16 && shieldHotlist.bannedSubnets.has(sub16)));

    if ((bannedUntil && nowMs < bannedUntil) || isHotBanned) {
      return new NextResponse('Access denied', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // Immediate 403 for zero-SEO commercial scrapers (SERanking, Keenable, Epochal, Ahrefs, Semrush...)
    if (shieldHotlist.enabled && isBlockedCommercialBotUA(userAgent)) {
      return new NextResponse('Forbidden', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    const claimedBot = isClaimedOfficialBotUA(userAgent);
    // Under mandatory Global PoW mode, ONLY core global SEO/AI engines (Google, Bing, Apple,
    // OpenAI, Perplexity) use the direct verified-bot fast path. Non-core crawlers (Baidu,
    // Bytespider/Doubao, Meta, Amazonbot, Yandex, DeepSeek, etc.) enter the PoW gate!
    const exemptClaimedBot = claimedBot && (shieldHotlist.powMode !== 'global' || isCoreSEOBotUA(userAgent));
    const hasAdminCookie = isAuthTokenUsable(request.cookies.get('auth_token')?.value || request.cookies.get('admin_token')?.value);
    const passCookie = request.cookies.get('vco_shield_pass')?.value || '';
    const passCacheKey = passCookie ? `${externalIP}|${passCookie.slice(0, 36)}|${userAgent.slice(0, 48).toLowerCase()}` : '';
    const hasCachedValidPass = Boolean(passCacheKey && (verifiedPassCache.get(passCacheKey) || 0) > nowMs);

    const isRSC =
      request.headers.get('rsc') === '1' ||
      request.headers.get('next-router-prefetch') === '1' ||
      request.nextUrl.searchParams.has('_rsc');
    const isExemptSitemap = pathname.includes('sitemap') || pathname === '/llms.txt';

    let localRisk = '';
    if (shieldHotlist.enabled && shieldHotlist.powEnabled && !exemptClaimedBot && !hasAdminCookie && !hasCachedValidPass && !isExemptSitemap) {
      if (shieldHotlist.powMode === 'global') {
        // Global mode: EVERY unverified visitor (/, /products/*, /categories/*, /login, /register, RSC)
        // and non-core crawler must present a valid Exact-IP + UA-bound 4h vco_shield_pass cookie.
        localRisk = detectLocalScraperRisk(request, externalIP, userAgent, pathname) || 'force_global_pow';
      } else {
        // Risk mode or Catalog mode: evaluate heuristic risks (and direct catalog/login cold hits in catalog mode)
        localRisk = detectLocalScraperRisk(request, externalIP, userAgent, pathname);
        if (!localRisk && shieldHotlist.powMode === 'catalog' && (pathname === '/login' || pathname === '/register') && !hasTrustedLandingReferer(request.headers.get('referer') || '')) {
          localRisk = 'direct_auth_cold_hit';
        }
        if (
          !localRisk &&
          ((sub24 && shieldHotlist.powSubnets.has(sub24)) || (sub16 && shieldHotlist.powSubnets.has(sub16)))
        ) {
          localRisk = 'headless_farm_subnet';
        }
      }
    }


    // Only call Go shield verifier when UA claims to be an exempt official bot OR local risk signals fired.
    // Clean real browsers with valid pass cookies incur ZERO extra network hops and hit Next.js ISR directly!
    if (exemptClaimedBot) {
      const cacheKey = `${externalIP}|${userAgent.slice(0, 48).toLowerCase()}`;
      const cached = botVerdictCache.get(cacheKey);
      let action = cached && nowMs < cached.expires ? cached.action : '';

      if (!action) {
        try {
          const res = await fetch(`${getBackendBaseUrl()}/api/v1/public/shield/inspect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ip: externalIP,
              user_agent: userAgent,
              path: pathname,
            }),
            signal: AbortSignal.timeout(1800),
            cache: 'no-store',
          });
          if (res.ok) {
            const payload = await res.json();
            action = String(payload?.data?.action || 'allow');
            if (action !== 'challenge_pow') {
              if (botVerdictCache.size > 3000) botVerdictCache.clear();
              botVerdictCache.set(cacheKey, { action, expires: nowMs + 5 * 60 * 1000 });
            }
          }
        } catch {
          action = 'allow'; // fail-open so real search bots are never blocked on transient timeout
        }
      }

      if (action === 'block_403' || action === 'banned') {
        return new NextResponse('Forbidden', {
          status: 403,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
    } else if (localRisk && !pathname.includes('sitemap') && pathname !== '/llms.txt') {
      try {
        const pageNum = Number(request.nextUrl.searchParams.get('page') || '0') || 0;
        const res = await fetch(`${getBackendBaseUrl()}/api/v1/public/shield/inspect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: externalIP,
            user_agent: userAgent,
            path: pathname,
            accept_language: request.headers.get('accept-language') || '',
            sec_fetch_mode: request.headers.get('sec-fetch-mode') || '',
            sec_fetch_site: request.headers.get('sec-fetch-site') || '',
            pass_cookie: passCookie,
            page_num: pageNum,
            local_risk: localRisk,
          }),
          signal: AbortSignal.timeout(1800),
          cache: 'no-store',
        });
        if (res.ok) {
          const payload = await res.json();
          const data = payload?.data;
          if (data?.action === 'banned' || data?.action === 'block_403') {
            if (data.action === 'banned') {
              localBanCache.set(externalIP, nowMs + 10 * 60 * 1000);
            }
            return new NextResponse('Access denied', {
              status: 403,
              headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
            });
          }
          if (data?.action === 'allow' && data?.reason === 'valid_pass_cookie' && passCacheKey) {
            if (verifiedPassCache.size > 4000) verifiedPassCache.clear();
            verifiedPassCache.set(passCacheKey, nowMs + 5 * 60 * 1000);
          }
          if (data?.action === 'challenge_pow' && data?.pow) {
            if (isRSC) {
              return NextResponse.json(
                { success: false, error: 'shield_verification_required' },
                {
                  status: 429,
                  headers: {
                    'Cache-Control': 'private, no-store, max-age=0',
                    'Retry-After': '2',
                    'X-Robots-Tag': 'noindex, nofollow, noarchive',
                  },
                },
              );
            }
            const html = renderPoWChallengeHTML(data.pow as PoWChallengePayload);
            return new NextResponse(html, {
              status: 429,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'private, no-store, no-cache, must-revalidate',
                'Retry-After': '2',
                'X-Robots-Tag': 'noindex, nofollow, noarchive',
              },
            });
          }
        }
      } catch {
        // Fail-open on transient inspect timeout so storefront stays 100% reachable
      }
    }
  }

  // Check if the current path is a protected route
  const isProtectedRoute = protectedRoutes.some(route =>
    pathname.startsWith(route) && !authRoutes.some(authRoute => pathname.startsWith(authRoute))
  );

  // Check if the current path is an auth route
  const isAuthRoute = authRoutes.some(route => pathname.startsWith(route));

  // A cookie that is present but expired/unparseable must not count as a
  // session: the client-side guard (authUtils.isAuthenticated + /auth/profile)
  // treats it as logged out, so counting it here would ping-pong the browser
  // between /admin and /admin/login. Normalise the disagreement by clearing
  // the stale cookie and letting the login page render.
  const tokenUsable = isAuthTokenUsable(token);
  const isStaleAuthSession = Boolean(token) && !tokenUsable;

  // If accessing a protected route without a usable token, redirect to login
  // and drop the stale cookie so the login page is reachable immediately.
  if (isProtectedRoute && !tokenUsable) {
    const loginUrl = new URL('/admin/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    const redirectResponse = NextResponse.redirect(loginUrl);
    if (isStaleAuthSession) {
      redirectResponse.cookies.delete('auth_token');
    }
    return redirectResponse;
  }

  // If accessing auth route with a usable token, redirect to admin dashboard
  if (isAuthRoute && tokenUsable) {
    return NextResponse.redirect(new URL('/admin', request.url));
  }

  // Create response with SEO optimizations
  const response = NextResponse.next();

  // The stale cookie reached the login page: clear it on this response so the
  // next login starts from a clean slate.
  if (isAuthRoute && isStaleAuthSession) {
    response.cookies.delete('auth_token');
  }

  // Special handling for search engine crawlers
  if (isSearchEngineCrawler(userAgent)) {
    // Ensure no caching for crawlers on dynamic pages
    if (pathname.startsWith('/products') || pathname.includes('sitemap')) {
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      response.headers.set('Pragma', 'no-cache');
      response.headers.set('Expires', '0');
    }
    // Do not force X-Robots-Tag here; let per-page metadata control indexing
  }

  // Add security headers
  // Same-origin framing is needed for the admin homepage visual editor preview.
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'origin-when-cross-origin');

  // Let per-page metadata control robots; avoid overriding here

  // Content-usage policy for search and AI crawlers on public pages only
  // (same private list as robots.txt).
  if (!isPrivateRobotsPath(pathname)) {
    response.headers.set('Content-Signal', PUBLIC_CONTENT_SIGNAL_POLICY);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!api|_next/static|_next/image|favicon.ico|public).*)',
  ],
};
