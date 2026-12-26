import {html,mount,$,icon} from '../lib/html.js';
import {catalog,isFav} from '../lib/store.js';
import {productFromPath,productPath,priceLabel,photoUrl,similar,clampQty,photosOf,money,whatsapp} from '../lib/shop.js';
import {NOTE_MAX} from '../config.js';
import {photo,card,qty,toast,options} from './parts.js';
import {meta,addToCart,open} from '../main.js';
import missing from './missing.js';

export default async (v,alive)=>{
  let list=await catalog(),p=productFromPath(location.pathname,list);
  if(!p){list=await catalog(true);p=productFromPath(location.pathname,list)}
  if(!alive())return;
  if(!p)return missing(v);
  if(location.pathname!==productPath(p))history.replaceState(null,'',productPath(p));
  meta(p.title+' — AUTHENTIC',(p.description||p.title+', création personnalisée AUTHENTIC.').replace(/\s+/g,' ').slice(0,155));
  const priced=Number(p.sale_price)>0,near=similar(p,list),shots=photosOf(p);
  mount(v,html`<div class="wrap page">
    <nav class="crumbs" aria-label="Fil d’Ariane"><a href="/boutique">Boutique</a><a href="/boutique?c=${encodeURIComponent(p.category)}">${p.category}</a></nav>
    <div class="pdp"><div class="pdp-g">${p.photo_path?html`<button class="zoomer" data-zoom aria-label="Agrandir la photo">${photo(p,false)}<span class="z">${icon('zoom')}</span></button>`:photo(p)}${shots.length>1?html`<div class="thumbs" role="group" aria-label="Photos du produit">${shots.map((s,i)=>html`<button type="button" data-shot="${i}" aria-pressed="${i===0}" aria-label="Photo ${i+1} sur ${shots.length}"><img src="${photoUrl(s)}" alt="" width="84" height="84" loading="lazy" decoding="async"></button>`)}</div>`:''}</div>
      <div class="pdp-i"><h1>${p.title}</h1><p class="price">${priceLabel(p)}${priced?html` <small>/ ${p.unit||'pièce'}</small>`:''}</p>
        ${p.description?html`<p class="desc">${p.description}</p>`:''}
        <form class="buy">${options(p)}<div class="buy-q"><span class="lab">Quantité</span>${qty(1)}<div class="quicks" role="group" aria-label="Quantités courantes">${[10,50,100,500].map(n=>html`<button type="button" class="chip" data-q="${n}">${n}</button>`)}</div></div>
          <label class="field">Instructions de personnalisation<textarea name="note" rows="4" maxlength="${NOTE_MAX}" placeholder="Texte à marquer, logo, date de l’événement…"></textarea></label>
          <div class="est"><span>Montant estimé</span><b aria-live="polite"></b></div>
          <button class="btn full" type="submit">Ajouter au panier</button>
          <p class="fine">Montant vérifié par AUTHENTIC avant fabrication. Règlement au retrait.</p></form>
        <div class="pdp-a"><button class="lk" data-fav="${p.id}" aria-pressed="${isFav(p.id)}">${icon('heart')}Favori</button><button class="lk" data-share>${icon('share')}Partager</button><a class="lk" target="_blank" rel="noopener" href="${whatsapp('Bonjour AUTHENTIC, une question sur « '+p.title+' » (réf. '+p.sku+').')}">${icon('chat')}Une question</a></div>
        <dl class="facts"><div><dt>Référence</dt><dd>${p.sku}</dd></div><div><dt>Catégorie</dt><dd>${p.category}</dd></div></dl>
      </div></div>
    ${near.length?html`<section class="near"><h2>À voir aussi</h2><div class="grid">${near.map(card)}</div></section>`:''}</div>`);
  const f=$('.buy',v),q=$('.qty input',f);
  const est=()=>{$('.est b',f).textContent=priced?money(clampQty(q.value)*Number(p.sale_price)):'Sur devis'};
  bindQty(f,est);est();
  f.addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(b){q.value=b.dataset.q;est()}});
  f.addEventListener('submit',e=>{e.preventDefault();addToCart(p,clampQty(q.value),f.note.value.trim(),f.color?.value||'',f.size?.value||'')});
  $('[data-share]',v).onclick=async()=>{const url=location.origin+productPath(p);
    try{if(navigator.share)await navigator.share({title:p.title,url});else{await navigator.clipboard.writeText(url);toast('Lien copié')}}catch(e){if(e.name!=='AbortError')toast('Copie impossible sur ce navigateur')}};
  let shot=0;
  $('.thumbs',v)?.addEventListener('click',e=>{const b=e.target.closest('[data-shot]');if(!b)return;shot=Number(b.dataset.shot);
    $('.zoomer img',v)?.setAttribute('src',photoUrl(shots[shot]));v.querySelectorAll('[data-shot]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $('[data-zoom]',v)?.addEventListener('click',()=>zoom(p,shots[shot]));
};
export function bindQty(form,change){
  const q=$('.qty input',form);
  form.addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b){q.value=clampQty(clampQty(q.value)+Number(b.dataset.step));change()}});
  q.addEventListener('input',change);q.addEventListener('blur',()=>{q.value=clampQty(q.value);change()});
}
function zoom(p,path){
  const d=$('#zoom');
  mount(d,html`<button class="ib" data-close aria-label="Fermer">${icon('close')}</button><div class="zoom-s"><img src="${photoUrl(path)}" alt="${p.title}"></div>`);
  open('zoom');
  const s=$('.zoom-s',d),i=$('img',d);
  i.onclick=e=>{const r=i.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height,big=s.classList.toggle('big');if(big){s.scrollLeft=(s.scrollWidth-s.clientWidth)*x;s.scrollTop=(s.scrollHeight-s.clientHeight)*y}};
}
