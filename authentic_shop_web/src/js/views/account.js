import {html,mount,$,icon} from '../lib/html.js';
import {session,signOut,rpc,newPassword} from '../lib/auth.js';
import {money,photoUrl,STAGES,STEPS,whatsapp} from '../lib/shop.js';
import {authForm} from './authform.js';
import {toast} from './parts.js';
import {reload} from '../main.js';
const date=d=>new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric'}).format(new Date(d));
export default async v=>{
  const s=session();
  if(!s){mount(v,html`<div class="wrap page narrow"><h1>Mon compte</h1><p class="sub-t">Suivez vos commandes et retrouvez vos demandes.</p><div class="host"></div></div>`);authForm($('.host',v),reload);return}
  if(sessionStorage.getItem('authentic-recovery'))return reset(v);
  mount(v,html`<div class="wrap page"><div class="head"><div><h1>Mes commandes</h1><p class="sub-t">${s.user?.email}</p></div><button class="btn line" data-out>Se déconnecter</button></div><div class="host"><p role="status">Chargement de vos commandes…</p></div></div>`);
  $('[data-out]',v).onclick=async()=>{await signOut();toast('Vous êtes déconnecté');reload()};
  const host=$('.host',v);
  try{
    const o=await rpc('authentic_shop_my_orders');
    if(!host.isConnected)return;
    mount(host,o.length?html`<div class="orders">${o.map(order)}</div>`:html`<div class="empty"><p>Vous n’avez pas encore passé de commande avec ce compte.</p><a class="btn" href="/boutique">Voir la boutique</a></div>`);
  }catch(e){
    if(e.status===401){toast(e.message);return reload()}
    mount(host,html`<div class="empty"><p>${e.message}</p><button class="btn">Réessayer</button></div>`);$('.btn',host).onclick=reload;
  }
};
function order(o){
  const [name,help]=STAGES[o.stage]||STAGES.received,at=STEPS.indexOf(o.stage);
  return html`<details class="order"><summary><span class="s-ph">${o.photo_path?html`<img src="${photoUrl(o.photo_path)}" alt="" width="72" height="72" loading="lazy">`:icon('crown')}</span><span><b>${o.product_title}</b><small>${o.code} · ${date(o.created_at)}</small></span><span class="st ${o.stage}">${name}</span><b class="tot">${Number(o.total)?money(o.total):'Sur devis'}</b></summary>
  <div class="order-b"><p>${help}</p>${at>=0?html`<ol class="track">${STEPS.map((k,i)=>html`<li class="${i<=at?'on':''}" ${i===at?html`aria-current="step"`:''}>${STAGES[k][0]}</li>`)}</ol>`:''}
  <dl class="facts"><div><dt>Quantité</dt><dd>${o.quantity} ${o.unit}</dd></div><div><dt>Référence</dt><dd>${o.product_sku}</dd></div><div><dt>À régler au retrait</dt><dd>${o.stage==='cancelled'?'—':Number(o.total)?money(o.total):'Montant communiqué par AUTHENTIC'}</dd></div>${o.notes?html`<div><dt>Instructions</dt><dd class="pre">${o.notes}</dd></div>`:''}</dl>
  <p class="fine">AUTHENTIC vous contacte pour le retrait lorsque la commande est prête. <a target="_blank" rel="noopener" href="${whatsapp('Bonjour AUTHENTIC, à propos de ma commande '+o.code+' : ')}">Écrire au sujet de cette commande</a></p></div></details>`;
}
function reset(v){
  mount(v,html`<div class="wrap page narrow"><h1>Nouveau mot de passe</h1><form><label class="field">Mot de passe<input type="password" name="password" required minlength="8" autocomplete="new-password"></label><button class="btn full">Enregistrer</button><p class="msg" role="status"></p></form></div>`);
  $('form',v).onsubmit=async e=>{e.preventDefault();const m=$('.msg',v),b=$('.btn',v);b.disabled=true;try{await newPassword(e.target.password.value);sessionStorage.removeItem('authentic-recovery');toast('Mot de passe enregistré');reload()}catch(x){m.className='msg bad';m.textContent=x.message;b.disabled=false}};
}
