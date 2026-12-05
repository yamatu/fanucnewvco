export interface PublicTrackingConfig {
  enabled?: boolean;
  code?: string;
}

// Third-party analytics that are not needed to render the page. They are
// loaded on the first user interaction (or a few seconds after `load`) so
// they stay off the critical path and do not compete with LCP / hydration.
const DEFERRED_SRC = /^https:\/\/(?:www\.)?googletagmanager\.com\//i;
const DEFERRED_INLINE = /clarity\.ms\/tag\//i;
const FALLBACK_DELAY_MS = 8000;

const DEFER_BOOTSTRAP = `(function(w,d){if(w.__vcoDefer)return;var q=[],done=false,ev=['pointerdown','keydown','touchstart','scroll','mousemove'];
function off(){for(var i=0;i<ev.length;i++)w.removeEventListener(ev[i],run,true)}
function run(){if(done)return;done=true;off();var f=q;q=[];for(var i=0;i<f.length;i++){try{f[i]()}catch(e){}}}
for(var i=0;i<ev.length;i++)w.addEventListener(ev[i],run,{passive:true,capture:true});
function arm(){setTimeout(run,${FALLBACK_DELAY_MS})}
if(d.readyState==='complete')arm();else w.addEventListener('load',arm,{once:true});
w.__vcoDefer=function(f){if(done){try{f()}catch(e){}}else q.push(f)};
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
    return src ? DEFERRED_SRC.test(src) : DEFERRED_INLINE.test(body);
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
          return <script key={`tracking-src-${index}`} async={/\basync(?:\s|=|$)/i.test(attributes)} defer={/\bdefer(?:\s|=|$)/i.test(attributes)} src={src} />;
        }
        if (DEFERRED_INLINE.test(body)) {
          // Clarity's snippet is a self-contained IIFE, so wrapping it does not change scope.
          return <script key={`tracking-inline-${index}`} dangerouslySetInnerHTML={{ __html: escapeScript(`window.__vcoDefer(function(){${body}\n});`) }} />;
        }
        return <script key={`tracking-inline-${index}`} dangerouslySetInnerHTML={{ __html: escapeScript(body) }} />;
      })}
    </>
  );
}
