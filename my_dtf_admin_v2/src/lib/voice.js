// Dictée : service vocal du navigateur (Chrome). Le site n'enregistre pas la voix.
export const voiceSupported=(w=globalThis)=>!!(w.SpeechRecognition||w.webkitSpeechRecognition);
/** Le navigateur intégré à l'application Claude refuse toujours le micro. */
export const voiceBlocked=ua=>/\bClaude\/\d/.test(ua||'');
/** Façons d'écouter, dans l'ordre d'essai.
 *  track : le texte vient exactement du même flux que l'indicateur de volume (Chrome 135 et plus).
 *  alone : le navigateur ouvre le micro tout seul ; seule façon possible sur téléphone. */
export function voiceRoutes(ua=''){return /Android|iPhone|iPad/i.test(ua)||+(/Chrome\/(\d+)/.exec(ua)?.[1]||0)<135?['alone']:['track','alone']}
const DENIED=new Set(['not-allowed','service-not-allowed','audio-capture']);
/** Bilan de plusieurs essais : un son entendu ou une panne réseau comptent, même si le dernier essai n'a rien donné. */
export const voiceSum=tries=>({code:DENIED.has(tries.at(-1).code)?tries.at(-1).code:tries.find(t=>t.code==='network')?.code||tries.at(-1).code,heard:tries.some(t=>t.heard)});
/** Suite à donner quand aucun texte n'est arrivé : blocked, quiet (aucun son), again (autre façon à essayer) ou fail. */
export function voiceNext(code,heard,left){return DENIED.has(code)?'blocked':!heard&&code!=='network'&&code!=='start'?'quiet':left?'again':'fail'}

/** Écoute une phrase. onEnd(texte, code, {heard}) est toujours appelé, même si le service vocal ne répond jamais. */
export function listen({lang='ar-DZ',route='alone',onText=()=>{},onLevel=()=>{},onHeard=()=>{},onMic=()=>{},onEnd=()=>{},win=globalThis}={}){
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
