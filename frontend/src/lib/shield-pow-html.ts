export interface PoWChallengePayload {
  nonce: string;
  difficulty: number;
  expires_at: number;
  sig: string;
}

/**
 * Generates a lightweight (~5 KB), branded SHA-256 Proof-of-Work challenge page
 * aligned with our 7-layer anti-crawler engine:
 * - Pure-JS SHA-256 solver (works across all modern browsers/WebViews) + 2x requestAnimationFrame frame wait
 * - Same-origin 67-byte PNG badge probe, WebGL renderer/vendor, Notification permission trap,
 *   pointer/hover media queries, window geometry, platform/mobile checks
 * - Smooth progress bar (~320ms min display) for real buyers; permanent 403 stuck state (no reload) for bots
 * - Preserves external document.referrer across reload via sessionStorage ('vco_pow_ref')
 */
export function renderPoWChallengeHTML(ch: PoWChallengePayload): string {
  const safeJson = JSON.stringify({
    nonce: ch.nonce,
    difficulty: ch.difficulty,
    expires_at: ch.expires_at,
    sig: ch.sig,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="robots" content="noindex,nofollow,noarchive"/>
<title>Checking your browser — Vcocnc</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px}
.card{width:100%;max-width:410px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px 26px;text-align:center;box-shadow:0 10px 30px -15px rgba(15,23,42,.12)}
.brand{display:inline-flex;align-items:center;gap:8px;margin-bottom:18px;font-size:19px;font-weight:800;letter-spacing:-.02em;color:#0f172a}
.mark{width:30px;height:30px;border-radius:8px;background:#18181b;color:#fff;font-weight:700;font-size:15px;display:inline-flex;align-items:center;justify-content:center}
.spin{width:34px;height:34px;margin:0 auto 16px;border:3px solid #e2e8f0;border-top-color:#18181b;border-radius:50%;animation:r .75s linear infinite}
.spin.stopped{animation:none;border-color:#fecaca;border-top-color:#dc2626}
h1{font-size:17px;font-weight:700;letter-spacing:-.01em}
p{margin-top:8px;font-size:13px;color:#64748b;line-height:1.5}
.bar{width:100%;height:5px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-top:16px}
.bar-fill{width:28%;height:100%;background:linear-gradient(90deg,#18181b,#2563eb);border-radius:999px;transition:width .25s ease}
.bar-fill.err{background:#dc2626}
.status{margin-top:12px;font-size:12px;color:#18181b;font-weight:600}
.status.err{color:#b91c1c}
noscript{display:block;margin-top:16px;font-size:13px;color:#b91c1c}
@keyframes r{to{transform:rotate(360deg)}}
</style>
</head>
<body>
<div class="card">
  <div class="brand"><span class="mark">V</span>Vcocnc</div>
  <div class="spin" id="sp"></div>
  <h1>Checking your browser...</h1>
  <p>This automatic security check protects our industrial CNC spare parts catalog from automated scraping and takes less than a second.</p>
  <div class="bar"><div class="bar-fill" id="bf"></div></div>
  <div class="status" id="st">Verifying browser &amp; computing SHA-256 proof...</div>
  <noscript>Please enable JavaScript and cookies in your browser to continue.</noscript>
</div>
<script>
(function(){
  var C=${safeJson};
  var st=document.getElementById("st");
  var sp=document.getElementById("sp");
  var bf=document.getElementById("bf");
  function setProg(pct,msg,isErr){
    if(bf){bf.style.width=pct+"%";if(isErr)bf.className="bar-fill err";}
    if(st){st.textContent=msg;if(isErr)st.className="status err";}
    if(isErr&&sp)sp.className="spin stopped";
  }
  var extRef=false;
  try{
    var rf=document.referrer||"";
    if(rf){
      var u=new URL(rf);
      var a=u.hostname.toLowerCase().replace(/^www\\./,"");
      var b=location.hostname.toLowerCase().replace(/^www\\./,"");
      if(a&&a!==b){extRef=true;sessionStorage.setItem("vco_pow_ref",rf.slice(0,1000));}
    }
  }catch(e){}
  var K=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];
  var W=new Int32Array(64);
  function rr(x,n){return(x>>>n)|(x<<(32-n))}
  function sha256(str){
    var len=str.length,bitLen=len*8,padLen=((len+9+63)&~63);
    var b=new Uint8Array(padLen);
    for(var i=0;i<len;i++)b[i]=str.charCodeAt(i)&255;
    b[len]=128;
    b[padLen-4]=(bitLen>>>24)&255;b[padLen-3]=(bitLen>>>16)&255;b[padLen-2]=(bitLen>>>8)&255;b[padLen-1]=bitLen&255;
    var h0=1779033703|0,h1=-1150833019|0,h2=1013904242|0,h3=-1521486534|0,h4=1359893119|0,h5=-1694144372|0,h6=528734635|0,h7=1541459225|0;
    for(var off=0;off<padLen;off+=64){
      for(var i=0;i<16;i++)W[i]=(b[off+i*4]<<24)|(b[off+i*4+1]<<16)|(b[off+i*4+2]<<8)|b[off+i*4+3];
      for(var i=16;i<64;i++){
        var s0=rr(W[i-15],7)^rr(W[i-15],18)^(W[i-15]>>>3);
        var s1=rr(W[i-2],17)^rr(W[i-2],19)^(W[i-2]>>>10);
        W[i]=(W[i-16]+s0+W[i-7]+s1)|0;
      }
      var a=h0,bb=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
      for(var i=0;i<64;i++){
        var S1=rr(e,6)^rr(e,11)^rr(e,25),ch=(e&f)^((~e)&g),t1=(h+S1+ch+K[i]+W[i])|0;
        var S0=rr(a,2)^rr(a,13)^rr(a,22),maj=(a&bb)^(a&c)^(bb&c),t2=(S0+maj)|0;
        h=g;g=f;f=e;e=(d+t1)|0;d=c;c=bb;bb=a;a=(t1+t2)|0;
      }
      h0=(h0+a)|0;h1=(h1+bb)|0;h2=(h2+c)|0;h3=(h3+d)|0;h4=(h4+e)|0;h5=(h5+f)|0;h6=(h6+g)|0;h7=(h7+h)|0;
    }
    return h0>>>0;
  }
  function getGLInfo(){
    try{
      var cv=document.createElement("canvas");
      var gl=cv.getContext("webgl")||cv.getContext("experimental-webgl");
      if(!gl)return{r:"",v:""};
      var ext=gl.getExtension("WEBGL_debug_renderer_info");
      var r=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
      var v=ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR);
      return{r:typeof r==="string"?r.slice(0,96):"",v:typeof v==="string"?v.slice(0,64):""};
    }catch(e){return{r:"",v:""};}
  }
  function detectHeadlessGlobals(){
    try{
      if(navigator.webdriver||/HeadlessChrome|PhantomJS/i.test(navigator.userAgent||""))return true;
      if(window._phantom||window.callPhantom||window.__nightmare||window.__playwright||window.__pw_manual||window.__pwInitScripts||window.__puppeteer||window.__puppeteer_evaluation_script__||window.domAutomation||window.domAutomationController||window.callSelenium||window._Selenium_IDE_Recorder)return true;
      var keys=Object.getOwnPropertyNames(window);
      for(var i=0;i<keys.length;i++){
        if(/^(?:cdc_|__webdriver|__driver_|__selenium_|__fxdriver_)/i.test(keys[i]))return true;
      }
      if(document&&document["$"+"cdc_asdjflasutopfhvcZLmcfl_"])return true;
    }catch(e){}
    return false;
  }
  function getPointerMask(){
    try{
      var m=0;
      if(window.matchMedia&&window.matchMedia("(any-pointer: fine)").matches)m|=1;
      if(window.matchMedia&&window.matchMedia("(any-hover: hover)").matches)m|=2;
      return m;
    }catch(e){return 3;}
  }
  function checkBadge(){
    return new Promise(function(resolve){
      var done=false;
      try{
        var img=new Image();
        var t=setTimeout(function(){if(!done){done=true;resolve(0);}},2200);
        img.onload=function(){if(!done){done=true;clearTimeout(t);resolve(img.naturalWidth>0?1:0);}};
        img.onerror=function(){if(!done){done=true;clearTimeout(t);resolve(0);}};
        img.src="/api/v1/public/shield/badge?n="+encodeURIComponent(C.nonce);
      }catch(e){if(!done){done=true;resolve(0);}}
    });
  }
  function checkNotifTrap(){
    return new Promise(function(resolve){
      try{
        if(typeof Notification!=="undefined"&&Notification.permission==="denied"&&navigator.permissions&&typeof navigator.permissions.query==="function"){
          var t=setTimeout(function(){resolve(0);},400);
          navigator.permissions.query({name:"notifications"}).then(function(res){
            clearTimeout(t);resolve(res&&res.state==="prompt"?1:0);
          }).catch(function(){clearTimeout(t);resolve(0);});
          return;
        }
      }catch(e){}
      resolve(0);
    });
  }
  function waitFrames(){
    return new Promise(function(resolve){
      if(typeof window.requestAnimationFrame!=="function"){setTimeout(resolve,120);return;}
      window.requestAnimationFrame(function(){window.requestAnimationFrame(resolve);});
    });
  }
  var badgeP=checkBadge();
  var notifP=checkNotifTrap();
  var framesP=waitFrames();
  var t0=Date.now();
  var needBits=C.difficulty,mask=needBits>=32?0xFFFFFFFF:((0xFFFFFFFF<<(32-needBits))>>>0);
  var counter=0;
  function step(){
    var end=counter+8192;
    for(;counter<end;counter++){
      if((sha256(C.nonce+":"+counter)&mask)===0){
        var solved=counter;
        setProg(75,"Validating browser integrity...",false);
        Promise.all([badgeP,notifP,framesP]).then(function(arr){
          var gl=getGLInfo();
          var tz="";
          try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||"";}catch(e){}
          var payload={
            nonce:C.nonce,
            counter:solved,
            difficulty:C.difficulty,
            expires_at:C.expires_at,
            sig:C.sig,
            wd:Boolean(navigator.webdriver),
            hl:detectHeadlessGlobals(),
            oz:Boolean(window.outerWidth===0&&window.outerHeight===0),
            sw:/swiftshader|llvmpipe|mesa offscreen|mesa\\/x\\.org|mesa dri|softpipe|subzero|brian paul|microsoft basic render|angle \\(google|software rasterizer/i.test(gl.r),
            gl:gl.r,
            glv:gl.v,
            pf:String(navigator.platform||"").slice(0,48),
            sw_px:Math.round((window.screen&&window.screen.width)||0),
            sh_px:Math.round((window.screen&&window.screen.height)||0),
            aw:Math.round((window.screen&&window.screen.availWidth)||0),
            ah:Math.round((window.screen&&window.screen.availHeight)||0),
            iw:Math.round(window.innerWidth||0),
            ih:Math.round(window.innerHeight||0),
            ow:Math.round(window.outerWidth||0),
            oh:Math.round(window.outerHeight||0),
            dpr:Number(window.devicePixelRatio||1),
            hc:Number(navigator.hardwareConcurrency||0),
            tp:typeof navigator.maxTouchPoints==="number"?navigator.maxTouchPoints:0,
            pl:navigator.plugins?navigator.plugins.length:-1,
            ch:typeof window.chrome==="object"&&window.chrome!==null,
            lang:String(navigator.language||"").slice(0,20),
            langs:navigator.languages?navigator.languages.length:(navigator.language?1:0),
            tz:String(tz).slice(0,48),
            np:arr[1],
            fp:getPointerMask(),
            img:arr[0],
            ms:Math.max(0,Date.now()-t0),
            er:extRef
          };
          return fetch("/api/v1/public/shield/pow/verify",{
            method:"POST",
            credentials:"same-origin",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify(payload)
          });
        }).then(function(r){
          if(r.ok){
            setProg(100,"Verified! Redirecting...",false);
            var remain=Math.max(0,320-(Date.now()-t0));
            setTimeout(function(){window.location.reload();},remain);
            return;
          }
          if(r.status===403){
            setProg(100,"Security verification failed. Automated access is blocked.",true);
            return;
          }
          setProg(50,"Verification expired, retrying...",false);
          setTimeout(function(){window.location.reload();},400);
        }).catch(function(){
          setProg(100,"Verification failed. Please refresh the page.",true);
        });
        return;
      }
    }
    setTimeout(step,0);
  }
  setTimeout(step,5);
})();
</script>
</body>
</html>`;
}
