// Moteur d'illustration du coffret. L'état (texte, teintes, dimensions) est indépendant du rendu :
// un futur moteur 2D/3D n'aura qu'à fournir les mêmes fonctions create / update.
import {html,mount,$} from './html.js';

export const VELVETS=[['bordeaux','Bordeaux','#6b0f21'],['rouge','Rouge','#a90d1c'],['noir','Noir','#1c1b1f'],['vert','Vert','#0f3b2c'],['bleu','Bleu','#16275c'],['lin','Lin','#b9b19f'],['blanc','Blanc','#e9e6e1']];
export const FOILS=[['or','Doré','#c8a04c'],['argent','Argenté','#b9bcc4'],['blanc','Blanc','#f4f2ee'],['noir','Noir','#222126']];
export const RIBBONS=[['','Sans ruban','transparent'],['noir','Noir','#1f1e22'],['ivoire','Ivoire','#e8dfcb'],['rose','Rose','#cf8f9c']];
export const FORMATS=[[24,16,6],[31,23,6],[31,23,8],[31,23,11],[40,28,6]];
export const START={text:'Amira',velvet:'bordeaux',foil:'or',ribbon:'noir',crown:true,l:31,w:23,h:8};
const name=(list,id)=>list.find(x=>x[0]===id)?.[1]||'';
const num=(v,min,max,d)=>{const n=Math.round(Number(v)*10)/10;return Number.isFinite(n)&&n>=min&&n<=max?n:d};
export function clean(s={}){
  const pick=(list,v,d)=>list.some(x=>x[0]===v)?v:d;
  return {text:String(s.text??START.text).replace(/\s+/g,' ').slice(0,24),velvet:pick(VELVETS,s.velvet,'bordeaux'),foil:pick(FOILS,s.foil,'or'),
    ribbon:pick(RIBBONS,s.ribbon,'noir'),crown:s.crown!==false,l:num(s.l,4,80,31),w:num(s.w,4,80,23),h:num(s.h,2,40,8)};
}
export function describe(s){
  return [s.text.trim()&&'Texte extérieur : « '+s.text.trim()+' »'+(s.crown?' avec couronne':''),'Velours : '+name(VELVETS,s.velvet),'Marquage : '+name(FOILS,s.foil),
    s.ribbon?'Ruban : '+name(RIBBONS,s.ribbon):'Sans ruban','Dimensions souhaitées : '+[s.l,s.w,s.h].map(n=>String(n).replace('.',',')).join(' × ')+' cm'].filter(Boolean).join('\n');
}
const label='Authentic';
export function create(host,state){
  const band=c=>html`<span class="band ${c}"><i>${Array(9).fill(label).join('   ')}</i></span>`;
  mount(host,html`<div class="scene" aria-hidden="true"><div class="box3d">
    <div class="b-shadow"></div>
    <div class="b-side b-left"><span class="band"></span></div><div class="b-side b-right"></div>
    <div class="b-side b-front"><span class="band"></span></div>
    <div class="b-lid">${band('across')}${band('down')}
      <div class="foil"><svg class="crown" viewBox="0 0 64 40"><path d="M9 33 3 9l15 11L32 2l14 18L61 9l-6 24zM9 36h46v3H9z"/></svg><span class="word"></span></div>
      <svg class="bow" viewBox="0 0 120 120"><path class="t" d="M58 62 34 116l14-5 8 8 10-54zM64 62l30 48 3-15 15 2-40-40z"/><path class="l" d="M60 60C36 20 6 18 8 42c1 20 30 26 52 18zM60 60c8-46 40-56 46-34 5 20-22 36-46 34z"/><path class="s" d="M58 58C42 36 20 30 18 42c0 10 20 18 40 16zM63 57c10-30 30-40 34-28 3 11-14 26-34 28z"/><circle class="k" cx="61" cy="59" r="8"/></svg>
    </div></div></div>`);
  const scene=$('.scene',host),box=$('.box3d',host);
  if(matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches){
    let raf=0;
    host.addEventListener('pointermove',e=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;const r=host.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      box.style.setProperty('--rz',(-22+x*14).toFixed(1)+'deg');box.style.setProperty('--rx',(50-y*10).toFixed(1)+'deg');scene.style.setProperty('--glint',(50+x*90).toFixed(0)+'%')})});
    host.addEventListener('pointerleave',()=>{box.style.removeProperty('--rz');box.style.removeProperty('--rx');scene.style.removeProperty('--glint')});
  }
  update(host,state);
  document.fonts?.ready.then(()=>fit(host));
  return state=>update(host,state);
}
function fit(host){
  const word=$('.word',host),foil=$('.foil',host);
  if(!word)return;
  word.style.fontSize='1em';
  const room=foil.clientWidth*.94,w=word.scrollWidth;
  if(w>room&&w)word.style.fontSize=(room/w).toFixed(3)+'em';
}
export function update(host,s){
  const scene=$('.scene',host),box=$('.box3d',host),word=$('.word',host);
  scene.dataset.velvet=s.velvet;scene.dataset.foil=s.foil;scene.dataset.ribbon=s.ribbon;scene.dataset.crown=s.crown?'1':'';
  // Le coffret garde ses vraies proportions, ramenées à l'espace disponible.
  const k=31/Math.max(s.l,s.w*1.15,s.h*1.9);
  box.style.setProperty('--l',(s.l*k).toFixed(2));box.style.setProperty('--w',(s.w*k).toFixed(2));box.style.setProperty('--h',(s.h*k).toFixed(2));
  const ar=/[\u0600-\u06ff]/.test(s.text);
  word.textContent=s.text||'\u00a0';word.lang=ar?'ar':'fr';word.dir=ar?'rtl':'ltr';
  if(ar&&document.fonts)document.fonts.load('700 40px Ruqaa',s.text).then(()=>fit(host)).catch(()=>{});
  fit(host);
}
export const swatches=(list,name,value)=>html`${list.map(([id,label,color])=>html`<label class="sw" title="${label}"><input type="radio" name="${name}" value="${id}" ${id===value?html`checked`:''}><span class="dot c-${name}-${id||'none'}"></span><span class="sw-l">${label}</span></label>`)}`;
