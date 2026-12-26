import {html,mount,$,icon} from '../lib/html.js';
import {catalog,getCart,setQty,removeLine,acceptPrices,on} from '../lib/store.js';
import {reconcile,optionText,money,photoUrl,productPath,clampQty} from '../lib/shop.js';
let bound=false,list=null,failed=false;
export async function render(){
  const d=$('#cart');
  try{list=await catalog();failed=false}catch{failed=true}
  draw();
  if(bound)return;bound=true;
  on('cart',draw);on('catalog',()=>catalog().then(l=>{list=l;draw()}));
  d.addEventListener('click',e=>{
    const line=e.target.closest('[data-key]'),k=line?.dataset.key,st=e.target.closest('[data-step]');
    if(st){const i=$('input',line),n=clampQty(i.value)+Number(st.dataset.step);if(n>=1)setQty(k,n);$(`[data-key="${k}"] [data-step="${st.dataset.step}"]`,d)?.focus()}
    if(e.target.closest('[data-del]')){removeLine(k);$('.sheet-h .ib',d)?.focus()}
    if(e.target.closest('[data-accept]'))acceptPrices(list);
    if(e.target.closest('[data-again]'))catalog(true).then(render,()=>{});
  });
  d.addEventListener('change',e=>{const l=e.target.closest('[data-key]');if(l)setQty(l.dataset.key,e.target.value)});
}
function draw(){
  const d=$('#cart'),cart=getCart(),r=reconcile(cart,list||[]);
  const body=failed&&!list?html`<div class="empty"><p>Le catalogue ne répond pas. Votre panier est conservé.</p><button class="btn" data-again>Réessayer</button></div>`
   :!cart.length?html`<div class="empty"><p>Votre panier est vide.</p><a class="btn" href="/boutique">Voir la boutique</a></div>`
   :html`${r.missing?html`<p class="note">Certaines créations ne sont plus proposées. Retirez-les pour continuer.</p>`:''}${r.changed?html`<p class="note">Des prix ont changé depuis votre ajout. <button class="lk" data-accept>J’ai compris</button></p>`:''}
     <ul class="lines">${r.lines.map(l=>html`<li data-key="${l.key}" class="${l.product?'':'off'}"><span class="s-ph">${l.product?.photo_path?html`<img src="${photoUrl(l.product.photo_path)}" alt="" width="72" height="72" loading="lazy">`:icon('crown')}</span>
       <div class="line-b">${l.product?html`<a href="${productPath(l.product)}"><b>${l.product.title}</b></a><small>${l.price?money(l.price)+' / '+(l.product.unit||'pièce'):'Prix sur devis'}</small>`:html`<b>Création ou option indisponible</b>`}${optionText(l)?html`<small>${optionText(l)}</small>`:''}${l.note?html`<p class="line-n">${l.note}</p>`:''}
       ${l.product?html`<div class="qty s"><button type="button" data-step="-1" aria-label="Diminuer">−</button><input type="number" inputmode="numeric" min="1" max="5000" value="${l.qty}" aria-label="Quantité de ${l.product.title}"><button type="button" data-step="1" aria-label="Augmenter">+</button></div>`:''}</div>
       <div class="line-e"><b>${l.product?(l.price?money(l.total):'Sur devis'):''}</b><button class="ib" data-del aria-label="Retirer du panier">${icon('trash')}</button></div></li>`)}</ul>`;
  mount(d,html`<div class="sheet-h"><h2 id="cart-t">Panier</h2><button class="ib" data-close aria-label="Fermer">${icon('close')}</button></div><div class="sheet-b">${body}</div>
   ${cart.length&&list?html`<div class="sheet-f"><div class="est"><span>Sous-total estimé</span><b>${money(r.total)}</b></div>${r.quote?html`<p class="fine">Hors articles sur devis.</p>`:''}${r.missing||r.changed?html`<button class="btn full" disabled>Commander</button>`:html`<a class="btn full" href="/commande">Commander</a>`}<p class="fine">Aucun paiement en ligne. Règlement au retrait.</p></div>`:''}`);
}
