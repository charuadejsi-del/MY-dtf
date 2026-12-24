// Dictée : service vocal du navigateur (Chrome), rien n'est enregistré par le site.
export const voiceSupported=(w=globalThis)=>!!(w.SpeechRecognition||w.webkitSpeechRecognition);
const WHY={'not-allowed':'الميكروفون ممنوع. اسمح به من إعدادات المتصفح لهذا الموقع.','service-not-allowed':'خدمة الصوت غير متاحة في هذا المتصفح. جرّب Chrome.','audio-capture':'لم أجد ميكروفونًا.',network:'خدمة الصوت غير متاحة هنا. جرّب Chrome مع اتصال بالإنترنت.','no-speech':'لم أسمع شيئًا. أعد المحاولة.','language-not-supported':'هذه اللغة غير متاحة في هذا المتصفح.'};
export const voiceError=c=>WHY[c]||'توقف الاستماع. أعد المحاولة.';
/** Une phrase. onText(texte, final), onLevel(0..1), onEnd(texte, erreur). Renvoie {stop, cancel}. */
export function listen({lang='ar-DZ',onText=()=>{},onLevel=()=>{},onEnd=()=>{},win=globalThis}={}){
  const R=win.SpeechRecognition||win.webkitSpeechRecognition,r=new R();let text='',err='',over=false,quit=false,stream=null,ctx=null,raf=0;
  r.lang=lang;r.interimResults=true;r.continuous=false;r.maxAlternatives=1;
  const free=()=>{win.cancelAnimationFrame?.(raf);stream?.getTracks().forEach(t=>t.stop());ctx?.close?.().catch?.(()=>{});stream=ctx=null;onLevel(0)};
  const end=()=>{if(over)return;over=true;free();onEnd(quit?'':text.trim(),quit?'':err)};
  r.onresult=e=>{text=Array.from(e.results).map(x=>x[0].transcript).join(' ').replace(/\s+/g,' ').trim();if(!quit)onText(text,Array.from(e.results).every(x=>x.isFinal));if(!stream)onLevel(.35+Math.random()*.5)};
  r.onerror=e=>{if(e.error!=='aborted'&&!(e.error==='no-speech'&&text))err=e.error};
  r.onend=end;r.start();
  // Niveau réel du micro sur ordinateur ; sur téléphone deux captures à la fois coupent la dictée.
  if(win.navigator?.mediaDevices?.getUserMedia&&!/Android|iPhone|iPad/i.test(win.navigator.userAgent||''))win.navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{
    if(over)return s.getTracks().forEach(t=>t.stop());
    stream=s;ctx=new win.AudioContext();const a=ctx.createAnalyser(),b=new Uint8Array(a.fftSize=512);ctx.createMediaStreamSource(s).connect(a);
    const tick=()=>{if(over||!stream)return;a.getByteTimeDomainData(b);let n=0;for(const v of b)n+=(v-128)**2;onLevel(Math.min(1,Math.sqrt(n/b.length)/26));raf=win.requestAnimationFrame(tick)};tick();
  }).catch(()=>{});
  return {stop(){try{r.stop()}catch{end()}},cancel(){quit=true;try{r.abort()}catch{}end()}};
}
