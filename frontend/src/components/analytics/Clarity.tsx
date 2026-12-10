'use client';

import { useEffect } from 'react';

const CLARITY_PROJECT_ID = 't9h8f5viyl';

const BOT_UA_RE =
  /bot|crawler|spider|scraper|headless|phantom|selenium|playwright|puppeteer|ptst\/|lighthouse|sogou|baidu|bytespider|googlebot|googleother|bingbot|yandex|applebot|duckduck|facebookexternal|meta-external|gptbot|claudebot|perplexity|slurp|ahrefs|semrush|mj12|dotbot/i;

function isLikelyBotBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return true;
  const ua = navigator.userAgent || '';
  if (!ua || BOT_UA_RE.test(ua)) return true;

  // Legacy spoofed Chrome (<115) used heavily by Stage-2 headless scraper pools (Chrome/99, 101, 48)
  const cm = ua.match(/Chrome\/(\d+)\./i);
  if (cm && Number(cm[1]) > 0 && Number(cm[1]) < 115) return true;

  const nav = navigator as Navigator & { webdriver?: boolean };
  if (nav.webdriver) return true;

  const w = window as unknown as Record<string, unknown>;
  if (
    w._phantom ||
    w.callPhantom ||
    w.__nightmare ||
    w.__playwright ||
    w.__pw_manual ||
    w.__pwInitScripts ||
    w.__puppeteer ||
    w.__puppeteer_evaluation_script__ ||
    w.domAutomation ||
    w.domAutomationController ||
    w.callSelenium ||
    w._Selenium_IDE_Recorder
  ) {
    return true;
  }

  try {
    const keys = Object.getOwnPropertyNames(window);
    for (let i = 0; i < keys.length; i++) {
      if (/^(?:cdc_|__webdriver|__driver_|__selenium_|__fxdriver_)/i.test(keys[i])) return true;
    }
    if ((document as unknown as Record<string, unknown>)['$' + 'cdc_asdjflasutopfhvcZLmcfl_']) {
      return true;
    }
  } catch {
    // ignore
  }

  // Mobile phone UA claiming desktop screen or zero touch
  if (/(Mobile|iPhone|iPod)/i.test(ua) && !/iPad|Tablet/i.test(ua)) {
    const sw = Math.round(window.screen?.width || 0);
    const sh = Math.round(window.screen?.height || 0);
    const minD = sh > 0 ? Math.min(sw, sh) : sw;
    if ((sw >= 1024 && minD >= 600) || (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints === 0 && !('ontouchstart' in window))) {
      return true;
    }
  }

  // Floating desktop headless window (0px browser UI bar while not fullscreen)
  const sw = Math.round(window.screen?.width || 0);
  const sh = Math.round(window.screen?.height || 0);
  if (
    sw >= 800 &&
    window.outerHeight > 0 &&
    window.innerHeight > 0 &&
    window.outerHeight === window.innerHeight &&
    ((sw > 0 && window.outerWidth > 0 && window.outerWidth < sw - 24) ||
      (sh > 0 && window.outerHeight < sh - 24))
  ) {
    return true;
  }

  // Impossible window height exceeding physical screen (zoom-safe OS DIP check)
  if (sw >= 800 && sh > 0 && window.outerHeight > sh + 48 && window.innerHeight > sh) {
    return true;
  }

  // Software WebGL renderer & OS<->GPU physics check
  try {
    const cv = document.createElement('canvas');
    const gl = (cv.getContext('webgl') || cv.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '').toLowerCase();
      if (/swiftshader|llvmpipe|mesa offscreen|mesa\/x\.org|mesa dri|softpipe|subzero|brian paul|microsoft basic render|angle \(google|software rasterizer/.test(renderer)) return true;
      const isLinMac = (/x11;\s*linux/i.test(ua) && !/android/i.test(ua)) || (/macintosh|mac os x/i.test(ua) && !/iphone|ipad/i.test(ua));
      if (isLinMac && /direct3d|d3d11|d3d9/.test(renderer)) return true;
    }
  } catch {
    // ignore
  }

  return false;
}

export default function Clarity() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return;
    if (window.location.pathname.startsWith('/admin')) return;
    if (isLikelyBotBrowser()) return;

    const w = window as unknown as Record<string, unknown>;
    let loaded = false;
    let lastX = -1;
    let lastY = -1;

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('wheel', onTrustedAction, true);
      window.removeEventListener('touchstart', onTrustedAction, true);
      window.removeEventListener('pointerdown', onTrustedAction, true);
      window.removeEventListener('keydown', onTrustedAction, true);
    };

    const loadClarity = () => {
      if (loaded) return;
      loaded = true;
      cleanup();
      if (w.__vcoClarityLoaded || document.querySelector('script[src*="clarity.ms"]')) return;
      w.__vcoClarityLoaded = true;

      const script = document.createElement('script');
      script.type = 'text/javascript';
      script.innerHTML = `
        (function(c,l,a,r,i,t,y){
          c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
          t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
          y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
        })(window, document, "clarity", "script", "${CLARITY_PROJECT_ID}");
      `;
      document.head.appendChild(script);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!e.isTrusted) return;
      if (lastX < 0) {
        lastX = e.clientX;
        lastY = e.clientY;
        return;
      }
      if (Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY) >= 16) {
        loadClarity();
      }
    };

    const onTrustedAction = (e: Event) => {
      if (!e.isTrusted) return;
      loadClarity();
    };

    // Wait strictly for genuine human input (programmatic scrollTo & idle timers NEVER trigger Clarity)
    window.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
    window.addEventListener('wheel', onTrustedAction, { passive: true, capture: true });
    window.addEventListener('touchstart', onTrustedAction, { passive: true, capture: true });
    window.addEventListener('pointerdown', onTrustedAction, { passive: true, capture: true });
    window.addEventListener('keydown', onTrustedAction, { passive: true, capture: true });

    return cleanup;
  }, []);

  return null;
}
