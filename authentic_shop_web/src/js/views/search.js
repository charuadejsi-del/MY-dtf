import {html,mount,$,icon} from '../lib/html.js';
import {catalog} from '../lib/store.js';
import {search,photoUrl,priceLabel,productPath} from '../lib/shop.js';
import {go} from '../main.js';
export async function render(){
  const d=$('#search');
  mount(d,html`<form class="wrap s-form" role="search">${icon('search')}<input type="text" inputmode="search" name="q" placeholder="Nom, référence ou catégorie" aria-label="Rechercher un produit" autocomplete="off" autofocus enterkeyhint="search"><button type="button" class="ib" data-close aria-label="Fermer">${icon('close')}</button></form><div class="wrap s-res" aria-live="polite"></div>`);
  const f=$('form',d),out=$('.s-res',d);
  const draw=async()=>{
    const q=f.q.value.trim();
    if(!q){out.replaceChildren();return}
    let list;try{list=await catalog()}catch{mount(out,html`<p>Le catalogue ne répond pas. Réessayez dans un instant.</p>`);return}
    if(q!==f.q.value.trim())return;
    const r=search(list,{q});
    mount(out,r.length?html`${r.slice(0,6).map(p=>html`<a class="s-i" href="${productPath(p)}"><span class="s-ph">${p.photo_path?html`<img src="${photoUrl(p.photo_path)}" alt="" width="56" height="56" loading="lazy">`:icon('crown')}</span><span><b>${p.title}</b><small>${p.sku} · ${p.category}</small></span><span>${priceLabel(p)}</span></a>`)}${r.length>6?html`<a class="more" href="/boutique?q=${encodeURIComponent(q)}">Voir les ${r.length} résultats</a>`:''}`:html`<p>Aucun produit pour « ${q} ». Essayez un autre mot, ou <a href="/personnaliser">composez un coffret</a>.</p>`);
  };
  f.addEventListener('input',draw);
  f.addEventListener('submit',e=>{e.preventDefault();if(f.q.value.trim())go('/boutique?q='+encodeURIComponent(f.q.value.trim()))});
}
