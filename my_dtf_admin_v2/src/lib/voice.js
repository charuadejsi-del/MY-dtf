// Dictée. Trois sources possibles : notre propre service (server), l'application debieb AI (app) ou le navigateur (track, alone).
// Le site ne garde aucun enregistrement : le son part au service de transcription puis disparaît.
/** Pont de l'application Android debieb AI (absent dans un navigateur). */
export const phoneApp=(w=globalThis)=>w.debiebApp?.postMessage?w.debiebApp:null;
export const voiceSupported=(w=globalThis)=>!!(w.SpeechRecognition||w.webkitSpeechRecognition);
/** Le navigateur intégré à l'application Claude refuse toujours le micro. */
export const voiceBlocked=ua=>/\bClaude\/\d/.test(ua||'');
/** Façons d'écouter, dans l'ordre d'essai.
 *  track : le texte vient exactement du même flux que l'indicateur de volume (Chrome 135 et plus).
 *  alone : le navigateur ouvre le micro tout seul ; seule façon possible du navigateur sur téléphone.
 *  server : on enregistre nous-mêmes, sans service du téléphone. app : reconnaissance du téléphone, appelée par l'application. */
export function voiceRoutes(ua='',{server=false,app=false,web=true}={}){const own=app?['app']:web?browserRoutes(ua):[];return server?['server',...own]:own}
function browserRoutes(ua){return /Android|iPhone|iPad/i.test(ua)||+(/Chrome\/(\d+)/.exec(ua)?.[1]||0)<135?['alone']:['track','alone']}
const DENIED=new Set(['not-allowed','service-not-allowed','audio-capture']);
/** Bilan de plusieurs essais : un son entendu ou une panne réseau comptent, même si le dernier essai n'a rien donné. */
export const voiceSum=tries=>({code:DENIED.has(tries.at(-1).code)?tries.at(-1).code:tries.find(t=>t.code==='network')?.code||tries.at(-1).code,heard:tries.some(t=>t.heard)});
/** Suite à donner quand aucun texte n'est arrivé : blocked, quiet (aucun son), again (autre façon à essayer) ou fail. */
export function voiceNext(code,heard,left){return DENIED.has(code)?'blocked':!heard&&!/^(network|start|server:)/.test(code||'')?'quiet':left?'again':'fail'}

/** Écoute une phrase. onEnd(texte, code, {heard}) est toujours appelé, même si le service vocal ne répond jamais. */
export function listen(o={}){return o.route==='server'?listenServer(o):o.route==='app'?listenApp(o):listenBrowser(o)}

/** Notre propre écoute : s'arrête seule après la phrase, puis envoie le son à `transcribe` (rend le texte). */
export function listenServer({transcribe,onLevel=()=>{},onHeard=()=>{},onWait=()=>{},onMic=()=>{},onEnd=()=>{},win=globalThis}={}){
  const now=()=>win.performance.now();let over=false,quit=false,heard=false,stream=null,ctx=null,rec=null,raf=0,parts=[],t0=0,last=0,prev=0,loud=0,floor=.05;
  // Page quittée pendant l'écoute : le micro se coupe, rien n'est envoyé.
  const away=()=>{if(win.document?.hidden)drop()};
  const free=()=>{win.document?.removeEventListener?.('visibilitychange',away);win.cancelAnimationFrame?.(raf);stream?.getTracks().forEach(t=>t.stop());try{ctx?.close?.()?.catch?.(()=>{})}catch{/* déjà fermé */}stream=ctx=null;onLevel(0)};
  const end=(text,code)=>{if(over)return;over=true;free();onEnd(quit?'':text,quit||text?'':code||'empty',{heard,quit})};
  const finish=()=>{if(over||!rec||rec.state==='inactive')return;rec.stop()};
  function watch(s){
    ctx=new win.AudioContext();const a=ctx.createAnalyser(),b=new Uint8Array(a.fftSize=512);ctx.createMediaStreamSource(s).connect(a);ctx.resume?.()?.catch?.(()=>{});
    t0=last=now();
    const tick=()=>{
      if(over||!stream)return;a.getByteTimeDomainData(b);let n=0;for(const v of b)n+=(v-128)**2;
      const level=Math.min(1,Math.sqrt(n/b.length)/26),t=now(),dt=prev?Math.min(100,t-prev):0;
      // Bruit de l'atelier : le seuil suit le fond sonore, sinon la fin de phrase n'arrive jamais.
      floor+=(level-floor)*(level<floor?.3:dt/5000);
      if(level>Math.max(.09,floor*1.9)){loud+=dt;last=t}prev=t;onLevel(level);
      if(!heard&&loud>250){heard=true;onHeard()}
      if(heard?t-last>1500||t-t0>30000:t-t0>9000)return finish();
      raf=win.requestAnimationFrame(tick);
    };tick();
  }
  const media=win.navigator?.mediaDevices;
  if(!media?.getUserMedia||!win.MediaRecorder){end('','audio-capture');return {stop(){},cancel(){}}}
  media.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).then(s=>{
    if(over)return s.getTracks().forEach(t=>t.stop());
    stream=s;onMic('');
    const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>win.MediaRecorder.isTypeSupported(x));
    rec=new win.MediaRecorder(s,{...(type?{mimeType:type}:{}),audioBitsPerSecond:32000});
    let asked=false;const long=()=>now()-t0>600;
    rec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data)};
    rec.onstop=async()=>{
      if(over)return;const blob=new win.Blob(parts,{type:(rec.mimeType||type||'audio/webm').split(';')[0]});asked=heard||long();free();
      if(!heard&&!manual||!asked||blob.size<800)return end('','empty');
      onWait();try{end(String(await transcribe(blob)||'').trim(),'empty')}catch(e){end('','server:'+String(e?.message||e).slice(0,120))}
    };
    rec.start();try{watch(s)}catch{t0=now()}
  }).catch(e=>end('',/NotAllowed|Security/.test(e?.name)?'not-allowed':'audio-capture'));
  let manual=false;
  function drop(){quit=true;end('');try{rec?.state==='recording'&&rec.stop()}catch{/* rien */}}
  win.document?.addEventListener?.('visibilitychange',away);
  return {stop(){manual=true;finish()},cancel:drop};
}

/** Reconnaissance du téléphone, pilotée par l'application (messages JSON). */
function listenApp({lang='ar-DZ',onText=()=>{},onLevel=()=>{},onHeard=()=>{},onEnd=()=>{},win=globalThis}={}){
  const app=phoneApp(win),id=String(Math.random()).slice(2),set=win.setTimeout||setTimeout,clear=win.clearTimeout||clearTimeout;let over=false,quit=false,heard=false,text='',idle=0;
  const post=cmd=>{try{app.postMessage(JSON.stringify({cmd,id,lang}))}catch{/* application fermée */}};
  const end=(t,code)=>{if(over)return;over=true;clear(idle);onLevel(0);onEnd(quit?'':t,quit||t?'':code||'empty',{heard,quit})};
  const wait=ms=>{clear(idle);idle=set(()=>{post('cancel');end(text,'empty')},ms)};
  app.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.id!==id||over)return;
    if(m.t==='level')onLevel(Math.max(0,Math.min(1,+m.v||0)));
    else if(m.t==='heard'){if(!heard){heard=true;onHeard()}}
    else if(m.t==='text'){text=String(m.text||'').trim();if(text&&!heard){heard=true;onHeard()}onText(text);wait(8000)}
    else if(m.t==='end')end(String(m.text||text).trim(),m.code);
  };
  post('listen');wait(20000);
  return {stop(){post('stop');wait(4000)},cancel(){quit=true;post('cancel');end('')}};
}

/** Le micro donne-t-il un vrai signal ? ok, mute (zéros : micro coupé dans les réglages), blocked. Sert à dire où est la panne. */
export async function micCheck(win=globalThis,ms=900){
  let s=null,ctx=null;
  try{
    s=await win.navigator.mediaDevices.getUserMedia({audio:true});ctx=new win.AudioContext();const a=ctx.createAnalyser(),b=new Uint8Array(a.fftSize=1024);ctx.createMediaStreamSource(s).connect(a);await ctx.resume?.();
    const end=Date.now()+ms;let top=0;while(Date.now()<end){await new Promise(r=>(win.setTimeout||setTimeout)(r,60));a.getByteTimeDomainData(b);for(const v of b)top=Math.max(top,Math.abs(v-128))}
    return top>1?'ok':'mute';
  }catch(e){return /NotAllowed|Security/.test(e?.name)?'blocked':'mute'}finally{s?.getTracks().forEach(t=>t.stop());try{ctx?.close?.()?.catch?.(()=>{})}catch{/* rien */}}
}

function listenBrowser({lang='ar-DZ',route='alone',onText=()=>{},onLevel=()=>{},onHeard=()=>{},onMic=()=>{},onEnd=()=>{},win=globalThis}={}){
  const R=win.SpeechRecognition||win.webkitSpeechRecognition,set=win.setTimeout||setTimeout,clear=win.clearTimeout||clearTimeout,now=()=>win.performance?.now?.()??Date.now();
  let r=null,text='',err='',over=false,quit=false,stopping=false,heard=false,stream=null,ctx=null,raf=0,loud=0,last=0,prev=0,first=0,idle=0,cap=0;
  const free=()=>{win.cancelAnimationFrame?.(raf);stream?.getTracks().forEach(t=>t.stop());try{ctx?.close?.()?.catch?.(()=>{})}catch{/* déjà fermé */}stream=ctx=null;onLevel(0)};
  const end=code=>{if(over)return;over=true;clear(idle);clear(cap);free();const t=text.trim();onEnd(quit?'':t,quit||t?'':code||err||'empty',{heard,quit})};
  // Le service peut rester muet sans jamais se terminer : on lui laisse 2,5 s puis on conclut.
  const finish=()=>{if(over||stopping)return;stopping=true;try{r?.stop()}catch{/* pas démarré */}cap=set(()=>{try{r?.abort()}catch{/* rien */}end()},2500)};
  const sound=()=>{if(!heard){heard=true;onHeard()}};
  function begin(track){
    if(over)return;
    r=new R();r.lang=lang;r.interimResults=true;r.continuous=false;r.maxAlternatives=1;
    r.onresult=e=>{if(over)return;text=Array.from(e.results).map(x=>x[0].transcript).join(' ').replace(/\s+/g,' ').trim();sound();onText(text);if(!stream)onLevel(.35+Math.random()*.5);clear(idle);idle=set(finish,5000)};
    r.onsoundstart=r.onspeechstart=()=>{if(!stream){sound();onLevel(.5)}};
    r.onerror=e=>{if(e.error!=='aborted'&&!(e.error==='no-speech'&&text))err=e.error};
    r.onend=()=>end();
    try{track?r.start(track):r.start()}catch{return end('start')}
    idle=set(finish,track?25000:15000);
  }
  function meter(s){
    ctx=new win.AudioContext();const a=ctx.createAnalyser(),b=new Uint8Array(a.fftSize=512);ctx.createMediaStreamSource(s).connect(a);ctx.resume?.()?.catch?.(()=>{});
    const tick=()=>{
      if(over||!stream)return;a.getByteTimeDomainData(b);let n=0;for(const v of b)n+=(v-128)**2;
      const level=Math.min(1,Math.sqrt(n/b.length)/26),t=now();if(prev&&level>.14){loud+=Math.min(100,t-prev);last=t}prev=t;onLevel(level);
      if(loud>300){sound();first||=t}
      // Silence après la phrase, ou bruit d'atelier continu : dans les deux cas un texte aurait déjà dû arriver.
      if(heard&&!text&&(t-last>2600||t-first>8000))finish();
      raf=win.requestAnimationFrame(tick);
    };tick();
  }
  const media=win.navigator?.mediaDevices;
  if(route==='track'&&media?.getUserMedia)media.getUserMedia({audio:true}).then(s=>{
    if(over)return s.getTracks().forEach(t=>t.stop());
    stream=s;const track=s.getAudioTracks()[0];onMic(track.label||'');try{meter(s)}catch{/* sans indicateur */}begin(track);
  }).catch(e=>end(/NotAllowed|Security/.test(e?.name)?'not-allowed':'audio-capture'));
  else begin();
  return {stop:finish,cancel(){quit=true;try{r?.abort()}catch{/* rien */}end()}};
}
