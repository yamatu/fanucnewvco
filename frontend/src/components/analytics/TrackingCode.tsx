export interface PublicTrackingConfig {
  enabled?: boolean;
  code?: string;
}

// Third-party analytics that are not needed to render the page.
// - Bot / headless / WebGL SwiftShader / search-crawler browsers NEVER load third-party trackers.
// - Microsoft Clarity (clarity.ms/tag/*) is strictly gated behind __vcoHumanDefer: it ONLY fires
//   after a genuine e.isTrusted human interaction (real pointer move >=16px, wheel, touchstart,
//   pointerdown, or keydown) — NEVER on programmatic scrollTo or blind timers — so crawlers
//   never appear in Clarity session recordings.
// - Google Tag (googletagmanager.com) uses __vcoDefer (bot-filtered, fires on interaction or 8s).
const DEFERRED_SRC = /^https:\/\/(?:www\.)?googletagmanager\.com\//i;
const DEFERRED_CLARITY = /clarity\.ms\/tag\//i;
const FALLBACK_DELAY_MS = 8000;

const DEFER_BOOTSTRAP = `(function(w,d){if(w.__vcoDefer)return;
function isBot(){
  try{
    if(location.pathname.indexOf('/admin')===0)return true;
    var ua=(navigator&&navigator.userAgent)||'';
    if(!ua||/bot|crawler|spider|scraper|headless|phantom|selenium|playwright|puppeteer|ptst\\/|lighthouse|sogou|baidu|bytespider|googlebot|googleother|bingbot|yandex|applebot|duckduck|facebookexternal|meta-external|gptbot|claudebot|perplexity|slurp|ahrefs|semrush|mj12|dotbot/i.test(ua))return true;
    var cm=ua.match(/Chrome\\/(\\d+)\\./i);
    if(cm&&Number(cm[1])>0&&Number(cm[1])<115)return true;
    if(navigator.webdriver)return true;
    if(w._phantom||w.callPhantom||w.__nightmare||w.__playwright||w.__pw_manual||w.__pwInitScripts||w.__puppeteer||w.__puppeteer_evaluation_script__||w.domAutomation||w.domAutomationController||w.callSelenium)return true;
    if(d&&d['$'+'cdc_asdjflasutopfhvcZLmcfl_'])return true;
    var sw=Math.round((w.screen&&w.screen.width)||0),sh=Math.round((w.screen&&w.screen.height)||0);
    if(/(Mobile|iPhone|iPod)/i.test(ua)&&!/iPad|Tablet/i.test(ua)){
      var md=sh>0?Math.min(sw,sh):sw;
      if((sw>=1024&&md>=600)||(typeof navigator.maxTouchPoints==='number'&&navigator.maxTouchPoints===0&&!('ontouchstart' in w)))return true;
    }
    if(sw>=800&&sh>0&&w.outerHeight>sh+48&&w.innerHeight>sh)return true;
    var cv=d.createElement('canvas');
    var gl=cv.getContext('webgl')||cv.getContext('experimental-webgl');
    if(gl){
      var ext=gl.getExtension('WEBGL_debug_renderer_info');
      var r=String((ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER))||'').toLowerCase();
      if(/swiftshader|llvmpipe|mesa offscreen|mesa\\/x\\.org|mesa dri|softpipe|subzero|brian paul|microsoft basic render|angle \\(google|software rasterizer/.test(r))return true;
      var lm=(/x11;\\s*linux/i.test(ua)&&!/android/i.test(ua))||(/macintosh|mac os x/i.test(ua)&&!/iphone|ipad/i.test(ua));
      if(lm&&/direct3d|d3d11|d3d9/.test(r))return true;
    }
  }catch(e){}
  return false;
}
if(isBot()){
  w.__vcoDefer=function(){};
  w.__vcoHumanDefer=function(){};
  w.__vcoLoad=function(){};
  return;
}
var q=[],hq=[],done=false,hdone=false,lx=-1,ly=-1;
function runSoft(){if(done)return;done=true;var f=q;q=[];for(var i=0;i<f.length;i++){try{f[i]()}catch(e){}}}
function runHuman(){
  if(hdone)return;hdone=true;
  w.removeEventListener('pointermove',onMove,true);
  w.removeEventListener('wheel',onAct,true);
  w.removeEventListener('touchstart',onAct,true);
  w.removeEventListener('pointerdown',onAct,true);
  w.removeEventListener('keydown',onAct,true);
  runSoft();
  var f=hq;hq=[];for(var i=0;i<f.length;i++){try{f[i]()}catch(e){}}
}
function onMove(e){
  if(!e||!e.isTrusted)return;
  if(lx<0){lx=e.clientX;ly=e.clientY;return;}
  if(Math.abs(e.clientX-lx)+Math.abs(e.clientY-ly)>=16)runHuman();
}
function onAct(e){if(e&&e.isTrusted)runHuman();}
w.addEventListener('pointermove',onMove,{passive:true,capture:true});
w.addEventListener('wheel',onAct,{passive:true,capture:true});
w.addEventListener('touchstart',onAct,{passive:true,capture:true});
w.addEventListener('pointerdown',onAct,{passive:true,capture:true});
w.addEventListener('keydown',onAct,{passive:true,capture:true});
function arm(){setTimeout(runSoft,${FALLBACK_DELAY_MS})}
if(d.readyState==='complete')arm();else w.addEventListener('load',arm,{once:true});
w.__vcoDefer=function(f){if(done){try{f()}catch(e){}}else q.push(f)};
w.__vcoHumanDefer=function(f){if(hdone){try{f()}catch(e){}}else hq.push(f)};
w.__vcoLoad=function(src){w.__vcoDefer(function(){var s=d.createElement('script');s.async=true;s.src=src;d.head.appendChild(s)})};
})(window,document);`;

function escapeScript(value: string): string {
  return value.replace(/<\/script/gi, '<\\/script');
}

/** Renders the enabled administrator-supplied analytics snippet in <head>. */
export default function TrackingCode({ config }: { config: PublicTrackingConfig | null }) {
  const code = config?.enabled ? String(config.code || '').trim() : '';
  if (!code) return null;

  const blocks = Array.from(code.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi));
  if (blocks.length === 0) {
    return <script dangerouslySetInnerHTML={{ __html: escapeScript(code) }} />;
  }

  const needsDefer = blocks.some(([, attributes, body]) => {
    const src = attributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    return src ? DEFERRED_SRC.test(src) : DEFERRED_CLARITY.test(body);
  });

  return (
    <>
      {needsDefer ? <script dangerouslySetInnerHTML={{ __html: DEFER_BOOTSTRAP }} /> : null}
      {blocks.map(([, attributes, body], index) => {
        const srcMatch = attributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
        const src = srcMatch?.[1]?.trim();
        if (src) {
          if (!/^https:\/\//i.test(src)) return null;
          if (DEFERRED_SRC.test(src)) {
            const literal = JSON.stringify(src).replace(/</g, '\\u003c');
            return <script key={`tracking-src-${index}`} dangerouslySetInnerHTML={{ __html: `window.__vcoLoad(${literal});` }} />;
          }
          return <script key={`tracking-src-${index}`} async src={src} />;
        }
        const trimmed = body.trim();
        if (!trimmed) return null;
        if (DEFERRED_CLARITY.test(trimmed)) {
          // Strictly gate Clarity behind verified non-bot + isTrusted human interaction, deduplicated with Clarity.tsx
          return (
            <script
              key={`tracking-inline-${index}`}
              dangerouslySetInnerHTML={{
                __html: `window.__vcoHumanDefer(function(){if(window.__vcoClarityLoaded||document.querySelector('script[src*="clarity.ms"]'))return;window.__vcoClarityLoaded=true;${escapeScript(trimmed)}});`,
              }}
            />
          );
        }
        return <script key={`tracking-inline-${index}`} dangerouslySetInnerHTML={{ __html: escapeScript(trimmed) }} />;
      })}
    </>
  );
}
