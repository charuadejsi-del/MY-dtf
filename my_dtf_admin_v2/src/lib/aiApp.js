// « debieb AI » : l'application téléphone du gérant. C'est la même page que le site, ouverte sur /ai, seule à l'écran.
export const aiApp=(loc=globalThis.location)=>/^\/ai\/?$/.test(loc?.pathname||'');
/** Chrome réglé sur « version pour ordinateur » : page dessinée sur 980 px, donc minuscule sur un téléphone. Rend le facteur à corriger, sinon 0. */
export function deskScale({inner,screen,touch}){return touch&&screen>0&&screen<700&&inner>screen*1.5?inner/screen:0}
/** Corrige ce réglage : la page se recharge dans un cadre à la vraie largeur du téléphone, agrandi à l'écran. true si le cadre est posé. */
export function fitPhone(w=window){
  const k=()=>deskScale({inner:w.innerWidth,screen:w.screen.width,touch:w.navigator.maxTouchPoints>0});
  if(w!==w.parent||!k())return false;
  const d=w.document,f=d.createElement('iframe'),v=w.visualViewport;f.title='debieb AI';f.allow='microphone; clipboard-write';f.src='/ai';
  f.style.cssText='position:fixed;left:0;top:0;border:0;transform-origin:0 0;background:#010503';
  const fit=()=>{const s=k()||1;f.style.width=w.innerWidth/s+'px';f.style.height=(v?.height||w.innerHeight)/s+'px';f.style.transform=`translateY(${v?.offsetTop||0}px) scale(${s})`};
  fit();w.addEventListener('resize',fit);v?.addEventListener('resize',fit);v?.addEventListener('scroll',fit);
  d.getElementById('boot')?.remove();d.body.style.cssText='margin:0;overflow:hidden;background:#010503';d.body.append(f);return true;
}
/** Dans l'application Android, la page n'a pas le droit de copier : l'application le fait pour elle. */
export function appClipboard(w=window){
  const app=w.debiebApp;if(!app?.postMessage||!w.navigator.clipboard)return false;
  w.navigator.clipboard.writeText=async t=>{app.postMessage(JSON.stringify({cmd:'copy',text:String(t)}))};return true;
}
/** Fichier principal de la page : son nom change à chaque publication du site. */
export const buildOf=html=>/\/assets\/index-[\w-]+\.js/.exec(html||'')?.[0]||'';
/** Au retour dans l'application, compare avec la version publiée. onNew est appelé une fois par nouvelle version. */
export function watchBuild({current,onNew,get=()=>fetch('/ai',{cache:'no-store'}).then(r=>r.ok?r.text():''),doc=document,every=60e3,now=Date.now}){
  let last=now(),seen='',busy=false;
  async function check(){
    if(doc.hidden||busy||now()-last<every)return;last=now();busy=true;
    try{const b=buildOf(await get());if(b&&current&&b!==current&&b!==seen){seen=b;onNew(b)}}catch{/* hors ligne : on revérifiera */}finally{busy=false}
  }
  doc.addEventListener('visibilitychange',check);const t=setInterval(check,every*5);
  return {check,stop(){doc.removeEventListener('visibilitychange',check);clearInterval(t)}};
}
