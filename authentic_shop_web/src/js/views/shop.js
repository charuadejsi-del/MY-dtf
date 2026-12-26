import {html,mount,$} from '../lib/html.js';
import {catalog} from '../lib/store.js';
import {categories,search,money} from '../lib/shop.js';
import {card,emptyShop} from './parts.js';
const STEP=24;
export default async v=>{
  const list=await catalog(),u=new URLSearchParams(location.search);
  if(!list.length){mount(v,html`<div class="wrap page"><h1>Boutique</h1>${emptyShop}</div>`);return}
  const cats=categories(list),top=Math.max(0,...list.map(p=>Number(p.sale_price)||0));
  const s={q:u.get('q')||'',cat:cats.some(c=>c.name===u.get('c'))?u.get('c'):'',max:Math.min(top,Number(u.get('max'))||0),sort:['asc','desc'].includes(u.get('tri'))?u.get('tri'):'new'};
  let shown=STEP;
  mount(v,html`<div class="wrap page"><h1>Boutique</h1>
    <form class="bar" role="search"><input type="search" name="q" value="${s.q}" placeholder="Nom, référence ou catégorie" aria-label="Rechercher dans la boutique" autocomplete="off">
      ${top?html`<label class="range">Prix maximum <output></output><input type="range" name="max" min="0" max="${Math.ceil(top/100)*100}" step="100" value="${s.max||Math.ceil(top/100)*100}"></label>`:''}
      <label class="sel">Trier<select name="sort"><option value="new">Nouveautés</option><option value="asc">Prix croissant</option><option value="desc">Prix décroissant</option></select></label></form>
    <div class="chips" role="group" aria-label="Catégories"></div>
    <p class="count" role="status"></p><div class="out"></div></div>`);
  const f=$('.bar',v),out=$('.out',v);f.sort.value=s.sort;
  const draw=()=>{
    const lim=f.max?Number(f.max.value):0,full=!f.max||lim>=Number(f.max.max);
    s.max=full?0:Math.max(1,lim);
    if(f.max)$('output',f).textContent=full?'sans limite':money(lim);
    const r=search(list,s);
    mount($('.chips',v),html`${[{name:'',count:list.length},...cats].map(c=>html`<button type="button" class="chip" data-cat="${c.name}" aria-pressed="${c.name===s.cat}">${c.name||'Tout'}<small>${c.count}</small></button>`)}`);
    $('.count',v).textContent=r.length+(r.length>1?' créations':' création');
    mount(out,r.length?html`<div class="grid">${r.slice(0,shown).map(card)}</div>${r.length>shown?html`<button class="btn line center" data-moreitems>Afficher la suite (${r.length-shown})</button>`:''}`
      :html`<div class="empty"><h2>Aucun résultat</h2><p>Aucune création ne correspond à ces critères.</p><button class="btn" data-reset>Effacer les filtres</button></div>`);
    const n=new URLSearchParams();if(s.q)n.set('q',s.q);if(s.cat)n.set('c',s.cat);if(s.max)n.set('max',s.max);if(s.sort!=='new')n.set('tri',s.sort);
    const url=location.pathname+(n.size?'?'+n:'');if(url!==location.pathname+location.search)history.replaceState(null,'',url);
  };
  f.addEventListener('input',()=>{s.q=f.q.value.trim();s.sort=f.sort.value;shown=STEP;draw()});
  f.addEventListener('submit',e=>e.preventDefault());
  $('.page',v).addEventListener('click',e=>{
    const c=e.target.closest('[data-cat]');
    if(c){s.cat=c.dataset.cat;shown=STEP;draw();$('.chips [aria-pressed=true]',v)?.focus()}
    if(e.target.closest('[data-moreitems]')){const at=shown;shown+=STEP;draw();out.querySelectorAll('.card-l')[at]?.focus()}
    if(e.target.closest('[data-reset]')){f.q.value='';if(f.max)f.max.value=f.max.max;s.q='';s.cat='';draw()}
  });
  draw();
};
