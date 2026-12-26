import {html,mount,$,icon} from '../lib/html.js';
import {priceLabel,productPath,clampQty} from '../lib/shop.js';
import {photo,qty,options} from './parts.js';
import {bindQty} from './product.js';
import {open,addToCart} from '../main.js';
export function quick(p){
  const d=$('#quick');
  mount(d,html`<button class="ib x" data-close aria-label="Fermer">${icon('close')}</button><div class="quick">${photo(p,false)}<form><h2>${p.title}</h2><p class="price">${priceLabel(p)}</p><p class="desc clamp">${p.description}</p>${options(p)}<div class="buy-q"><span class="lab">Quantité</span>${qty(1)}</div><button class="btn full">Ajouter au panier</button><a class="more" href="${productPath(p)}">Fiche complète et personnalisation ${icon('arrow')}</a></form></div>`);
  const f=$('form',d);bindQty(f,()=>{});
  f.addEventListener('submit',e=>{e.preventDefault();const n=clampQty($('.qty input',f).value);d.close();addToCart(p,n,'',f.color?.value||'',f.size?.value||'')});
  open('quick');
}
