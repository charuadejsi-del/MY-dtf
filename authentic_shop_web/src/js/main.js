import {html,mount,$,$$,icon} from './lib/html.js';
import {catalog,peek,on,getCart,favIds,isFav,toggleFav,addLine} from './lib/store.js';
import {categories,productFromPath,productPath,whatsapp,search,money,showcase} from './lib/shop.js';
import {fromLink} from './lib/auth.js';
import {card,toast,skeleton} from './views/parts.js';

const root=document.documentElement,view=$('#view');
const TITLES={'/boutique':['Boutique — AUTHENTIC','Coffrets, boîtes, rubans, étiquettes et sacs personnalisés AUTHENTIC, avec prix en dinars algériens.'],
 '/personnaliser':['Composer un coffret — AUTHENTIC','Choisissez le velours, le marquage, le ruban et les dimensions de votre coffret personnalisé.'],
 '/favoris':['Mes favoris — AUTHENTIC',''],'/compte':['Mon compte — AUTHENTIC',''],'/commande':['Ma commande — AUTHENTIC','']};
const HOME=[document.title,$('meta[name=description]').content];
if(root.dataset.route==='page'){HOME[1]='Coffrets en velours marqués à votre prénom, rubans imprimés, étiquettes et sacs personnalisés, en Algérie.';HOME[0]='AUTHENTIC — Coffrets, boîtes et rubans personnalisés en Algérie'}
export function meta(title,desc,path=location.pathname){
  document.title=title;
  $('meta[name=description]').content=desc||title;
  $('link[rel=canonical]').href='https://authentic-dz-shop.pages.dev'+path;
}

/* Dialogues */
export function open(id){const d=$('#'+id);if(!d.open)d.showModal();return d}
export function closeAll(){$$('dialog[open]').forEach(d=>d.close())}
const lazyPanel={cart:()=>import('./views/cart.js'),search:()=>import('./views/search.js')};
async function openPanel(id){
  try{if(lazyPanel[id])await (await lazyPanel[id]()).render()}catch{return toast('Connexion indisponible. Réessayez.')}
  open(id);
}

/* Navigation */
let run=0,cleanup=null;
export function go(url,replace){
  const u=new URL(url,location.href);
  if(u.pathname===location.pathname&&u.search===location.search&&u.hash){location.hash=u.hash;closeAll();$(u.hash)?.scrollIntoView();return}
  history[replace?'replaceState':'pushState'](null,'',u);route();
}
const ROUTES={'/boutique':()=>import('./views/shop.js'),'/personnaliser':()=>import('./views/composer.js'),'/favoris':()=>import('./views/favs.js'),'/compte':()=>import('./views/account.js'),'/commande':()=>import('./views/checkout.js')};
async function route(first){
  const id=++run,path=location.pathname.replace(/\/$/,'')||'/';
  closeAll();cleanup?.();cleanup=null;
  $$('.nav a,.dock a').forEach(a=>{const p=new URL(a.href).pathname;!a.hash&&(p==='/'?path==='/':path.startsWith(p)||p==='/boutique'&&path.startsWith('/produit'))?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
  root.dataset.route=path==='/'?'home':'page';
  if(path==='/'){
    view.replaceChildren();if(!first)meta(HOME[0],HOME[1]);home();
    const t=location.hash&&document.getElementById(location.hash.slice(1));
    if(t)t.scrollIntoView();else if(!first)scrollTo(0,0);
    return;
  }
  if(!first){scrollTo(0,0);if(path.startsWith('/produit/')||path==='/boutique')mount(view,html`<div class="wrap page">${skeleton(path==='/boutique'?8:0)}</div>`);else view.replaceChildren()}
  const load=path.startsWith('/produit/')?()=>import('./views/product.js'):ROUTES[path];
  if(TITLES[path])meta(...TITLES[path]);
  try{
    const mod=await (load||(()=>import('./views/missing.js')))();
    if(id!==run)return;
    const c=await mod.default(view,()=>id===run);
    if(id===run)cleanup=c||null;else c?.();
  }catch(e){
    if(id!==run)return;
    mount(view,html`<div class="wrap page empty"><h1>La page ne répond pas</h1><p>Vérifiez votre connexion, puis réessayez. Votre panier est conservé.</p><button class="btn" data-retry>Réessayer</button></div>`);
    $('[data-retry]',view).onclick=()=>catalog(true).catch(()=>{}).then(()=>route());
  }
}
addEventListener('popstate',()=>route());
export const reload=()=>route();

/* Accueil */
let homeReady=false;
async function home(){
  if(!homeReady){
    homeReady=true;
    const {create,clean,swatches,VELVETS,START}=await import('./lib/box.js');
    const {tab}=await import('./lib/store.js');
    const s=clean({...START});
    mount($('#try-velvet'),swatches(VELVETS,'velvet',s.velvet));
    const up=create($('#hero-box'),s),f=$('#try');
    s.text=f.text.value;up(s);
    f.addEventListener('input',()=>{s.text=f.text.value;s.velvet=f.velvet.value;up(s)});
    f.addEventListener('submit',e=>{e.preventDefault();tab.set('authentic-box',s);go('/personnaliser')});
  }
  catalog().then(news).catch(()=>{});
}
function news(list){
  const sec=$('#new'),pick=showcase(list);
  sec.hidden=!pick.length;
  $('h2',sec).textContent=pick[0]?.featured?'Notre sélection':'Nouveautés';
  mount($('#new-grid'),html`${pick.map(card)}`);
}

/* Éléments permanents */
function counts(){
  const n=getCart().reduce((s,l)=>s+l.qty,0),f=favIds().length;
  $$('[data-count]').forEach(b=>{b.hidden=!n;b.textContent=n>999?'999+':n});
  $$('[data-favs]').forEach(b=>{b.hidden=!f;b.textContent=f});
  $$('[data-fav]').forEach(b=>b.setAttribute('aria-pressed',isFav(b.dataset.fav)));
}
function mega(){
  const list=peek()||[],cats=categories(list),m=$('#mega');
  mount($('#menu-cats'),html`${cats.map(c=>html`<a class="sub" href="/boutique?c=${encodeURIComponent(c.name)}">${c.name}</a>`)}`);
  // Le grand menu n'apparaît que lorsque le catalogue le justifie.
  m.hidden=cats.length<2;
  if(!m.hidden)mount(m,html`<div class="mega-c">${cats.map(c=>html`<a href="/boutique?c=${encodeURIComponent(c.name)}">${c.name}<small>${c.count}</small></a>`)}</div><div class="mega-p">${list.filter(p=>p.photo_path).slice(0,3).map(card)}</div>`);
}
on('cart',counts);on('favs',counts);on('catalog',mega);

document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-open],[data-close],[data-fav],[data-quick],[data-add],a[href]');
  if(e.target.nodeName==='DIALOG'){e.target.close();return}
  if(!t)return;
  const d=t.dataset;
  if(d.open){openPanel(d.open);return}
  if('close' in d){t.closest('dialog').close();return}
  if(d.fav){e.preventDefault();const yes=toggleFav(d.fav);toast(yes?'Ajouté aux favoris':'Retiré des favoris');return}
  if(d.quick){e.preventDefault();const p=(await catalog()).find(x=>x.id===d.quick);if(p)(await import('./views/quick.js')).quick(p);return}
  if(d.add){e.preventDefault();const p=(await catalog()).find(x=>x.id===d.add);if(p)addToCart(p,1,'');return}
  if(t.matches('a[data-wa]')){t.href=whatsapp(d.wa);t.target='_blank';t.rel='noopener';return}
  if(t.origin===location.origin&&!t.target&&!t.download&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();go(t.href)}
});
export function addToCart(p,qty,note,color='',size=''){
  if(!addLine(p,qty,note,color,size)){toast('Le panier est limité à 8 articles différents.');return false}
  openPanel('cart');return true;
}
document.addEventListener('error',e=>{const i=e.target;if(i.matches?.('.ph img')){i.closest('.ph').classList.add('nophoto');i.remove()}},true);
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.target.closest('input,textarea,select,dialog')){e.preventDefault();openPanel('search')}});

export {productFromPath,productPath,search,money,icon};
(async()=>{
  counts();mega();
  const back=await fromLink();
  if(back){
    if(back.error)toast(back.error);
    if(back.type==='recovery')sessionStorage.setItem('authentic-recovery','1');
    const next=back.error||back.type==='recovery'?'/compte':getCart().length?'/commande':'/compte';
    history.replaceState(null,'',next);
  }
  route(true);
  catalog().then(mega).catch(()=>{});
})();
