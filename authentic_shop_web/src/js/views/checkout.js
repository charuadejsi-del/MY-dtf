import {html,mount,$} from '../lib/html.js';
import {catalog,getCart,clearCart,local,tab} from '../lib/store.js';
import {reconcile,optionText,orderLines,money,whatsapp} from '../lib/shop.js';
import {session,rpc} from '../lib/auth.js';
import {authForm} from './authform.js';
import {reload} from '../main.js';
// Un même panier garde le même jeton, même après actualisation : le serveur renvoie alors la commande existante.
function token(sig){
  let t=tab.get('authentic-token');
  if(t?.sig!==sig){t={sig,id:crypto.randomUUID()};tab.set('authentic-token',t)}
  return t.id;
}
export default async v=>{
  let r=reconcile(getCart(),await catalog(true));
  if(!r.lines.length){mount(v,html`<div class="wrap page empty"><h1>Votre panier est vide</h1><p>Ajoutez une création pour passer commande.</p><a class="btn" href="/boutique">Voir la boutique</a></div>`);return}
  const s=session(),who=local.get('authentic-who')||{};
  const blocked=r.missing||r.changed;
  mount(v,html`<div class="wrap page order-p"><div><h1>Ma commande</h1><div class="host"></div></div>
   <aside class="sum"><h2>Récapitulatif</h2><ul>${r.lines.map(l=>html`<li><span><b>${l.product?.title||'Création indisponible'}</b>${l.product?html`<small>${l.qty} × ${l.price?money(l.price):'sur devis'}</small>`:''}${optionText(l)?html`<small>${optionText(l)}</small>`:''}${l.note?html`<small class="pre">${l.note}</small>`:''}</span><span>${l.price?money(l.total):''}</span></li>`)}</ul><div class="est"><span>Total estimé</span><b>${money(r.total)}</b></div>${r.quote?html`<p class="fine">Hors articles sur devis.</p>`:''}<button class="lk" data-open="cart">Modifier le panier</button></aside></div>`);
  const host=$('.host',v),panel=$('#cart'),before=JSON.stringify(getCart());let sent=false;
  // Le panier modifié depuis cette page : on recalcule le récapitulatif.
  const onClose=()=>{if(!sent&&JSON.stringify(getCart())!==before)reload()};
  panel.addEventListener('close',onClose);const off=()=>panel.removeEventListener('close',onClose);
  if(blocked){mount(host,html`<p class="note">${r.missing?'Une création de votre panier n’est plus proposée.':'Un prix a changé depuis votre ajout.'} Ouvrez le panier pour vérifier avant de commander.</p><button class="btn" data-open="cart">Ouvrir le panier</button>`);return off}
  if(!s){mount(host,html`<p>Connectez-vous pour envoyer votre demande et suivre sa fabrication. Votre panier est conservé.</p><div class="ah"></div>`);authForm($('.ah',host),reload,'up');return off}
  mount(host,html`<form><p class="sub-t">Connecté : ${s.user?.email}</p>
    <label class="field">Nom et prénom<input name="name" required minlength="2" maxlength="180" autocomplete="name" value="${who.name}"></label>
    <label class="field">Téléphone<input name="phone" type="tel" required minlength="8" maxlength="30" pattern="[0-9+ .\\-]{8,30}" autocomplete="tel" inputmode="tel" value="${who.phone}" title="Numéro de téléphone, 8 chiffres au minimum"></label>
    <label class="field">Message pour toute la commande <small>facultatif</small><textarea name="note" rows="3" maxlength="1200"></textarea></label>
    <button class="btn full">Envoyer ma commande</button><p class="msg" role="status"></p><p class="fine">Aucun paiement maintenant. AUTHENTIC vérifie votre demande avant fabrication.</p></form>`);
  const f=$('form',host),msg=$('.msg',host);let busy=false;
  f.onsubmit=async e=>{
    e.preventDefault();if(busy)return;busy=true;const b=$('.btn',f);b.disabled=true;msg.className='msg';msg.textContent='Envoi de votre commande…';
    const name=f.name.value.trim(),phone=f.phone.value.trim(),lines=orderLines(r);
    try{
      const d=await rpc('authentic_shop_checkout',{p_lines:lines,p_client_name:name,p_client_phone:phone,p_client_note:f.note.value.trim(),p_token:token(JSON.stringify(lines))});
      sent=true;local.set('authentic-who',{name,phone});tab.set('authentic-token',null);clearCart();
      const codes=[...new Set((d.orders||[]).map(o=>o.code))];
      mount(v,html`<div class="wrap page empty done"><h1>Votre commande est enregistrée</h1><p class="codes">${codes.join(', ')}</p><p>Total calculé : <b>${money(d.total)}</b>. AUTHENTIC vérifie votre demande et vous contacte au ${phone}.</p><div class="row"><a class="btn" href="/compte">Suivre ma commande</a><a class="more" target="_blank" rel="noopener" href="${whatsapp('Bonjour AUTHENTIC, voici mon fichier pour la commande '+codes.join(', ')+'.')}">Envoyer mon logo par WhatsApp</a></div></div>`);
      scrollTo(0,0);
    }catch(x){
      busy=false;b.disabled=false;msg.className='msg bad';msg.textContent=x.message;
      if(x.status===401)reload();
      if(/prix|indisponible/i.test(x.message)){await catalog(true).catch(()=>{});reload()}
    }
  };
  return off;
};
