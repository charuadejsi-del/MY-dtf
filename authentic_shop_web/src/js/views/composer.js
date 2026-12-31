import {html,mount,$} from '../lib/html.js';
import {catalog,tab} from '../lib/store.js';
import {create,clean,describe,swatches,VELVETS,FOILS,RIBBONS,FORMATS} from '../lib/box.js';
import {whatsapp,priceLabel,clampQty,fold,money} from '../lib/shop.js';
import {qty,toast} from './parts.js';
import {bindQty} from './product.js';
import {addToCart} from '../main.js';
export default async v=>{
  const s=clean(tab.get('authentic-box')||{});
  mount(v,html`<div class="wrap page comp"><div class="comp-v"><div class="boxhost" id="comp-box"></div><p class="mention">Illustration indicative : teintes, police et placement sont validés avec l’atelier avant fabrication.</p></div>
   <form class="comp-f"><h1>Composer un coffret</h1>
    <label class="field">Prénom, date ou initiales<input name="text" maxlength="24" value="${s.text}" autocomplete="off" spellcheck="false"></label>
    <label class="tick"><input type="checkbox" name="crown" ${s.crown?html`checked`:''}>Ajouter la couronne</label>
    <fieldset class="sws"><legend>Velours</legend>${swatches(VELVETS,'velvet',s.velvet)}</fieldset>
    <fieldset class="sws"><legend>Marquage</legend>${swatches(FOILS,'foil',s.foil)}</fieldset>
    <fieldset class="sws"><legend>Ruban</legend>${swatches(RIBBONS,'ribbon',s.ribbon)}</fieldset>
    <fieldset><legend>Dimensions en cm</legend><div class="chips">${FORMATS.map(d=>html`<button type="button" class="chip" data-dim="${d.join('x')}">${d.join(' × ')}</button>`)}</div>
     <div class="dims"><label>Longueur<input type="number" name="l" min="4" max="80" step="0.5" value="${s.l}" inputmode="decimal"></label><label>Largeur<input type="number" name="w" min="4" max="80" step="0.5" value="${s.w}" inputmode="decimal"></label><label>Hauteur<input type="number" name="h" min="2" max="40" step="0.5" value="${s.h}" inputmode="decimal"></label></div></fieldset>
    <label class="field">Autres instructions<textarea name="more" rows="3" maxlength="400" placeholder="Texte intérieur, logo, date de l’événement…"></textarea></label>
    <div class="buy-q"><span class="lab">Quantité</span>${qty(1)}</div>
    <div class="comp-p"></div>
    <details class="recap"><summary>Récapitulatif de ma demande</summary><pre></pre></details>
    <div class="comp-a"></div></form></div>`);
  const up=create($('#comp-box',v),s),f=$('.comp-f',v),q=$('.qty input',f);
  let list=[],p=null;
  const note=()=>[describe(s),f.more.value.trim()].filter(Boolean).join('\n');
  const sync=()=>{
    Object.assign(s,clean({text:f.text.value,crown:f.crown.checked,velvet:f.velvet.value,foil:f.foil.value,ribbon:f.ribbon.value,l:f.l.value,w:f.w.value,h:f.h.value}));
    up(s);tab.set('authentic-box',s);
    const cur=[f.l.value,f.w.value,f.h.value].join('x');
    f.querySelectorAll('[data-dim]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.dim===cur));
    p=list.find(x=>x.id===f.product?.value)||null;
    const n=clampQty(q.value);
    $('pre',f).textContent=[p?'Produit : '+p.title:'',note(),'Quantité : '+n,p&&Number(p.sale_price)?'Montant estimé : '+money(n*p.sale_price):''].filter(Boolean).join('\n');
    const wa=$('[data-send]',f);if(wa)wa.href=whatsapp('Bonjour AUTHENTIC, je souhaite un prix pour ce coffret :\n'+note()+'\nQuantité : '+n);
  };
  const acts=()=>{
    // Seuls les vrais produits du catalogue sont commandables ; sinon, demande de prix directe.
    const boxes=list.filter(x=>/boite|coffret|box/.test(fold(x.title+' '+x.category)));
    mount($('.comp-p',f),boxes.length?html`<label class="field">Produit à personnaliser<select name="product">${boxes.map(x=>html`<option value="${x.id}">${x.title} — ${priceLabel(x)}</option>`)}</select></label>`:'');
    mount($('.comp-a',f),html`${boxes.length?html`<button class="btn full" type="submit">Ajouter au panier</button>`:''}<a class="btn full ${boxes.length?'line':''}" data-send target="_blank" rel="noopener" href="#">Demander un prix sur WhatsApp</a>`);
    sync();
  };
  bindQty(f,sync);f.addEventListener('input',sync);
  f.addEventListener('click',e=>{const b=e.target.closest('[data-dim]');if(b){[f.l.value,f.w.value,f.h.value]=b.dataset.dim.split('x');sync()}});
  f.addEventListener('submit',e=>{e.preventDefault();if(!p)return;if(!f.reportValidity())return;if(!s.text.trim()&&!f.more.value.trim())return toast('Écrivez un texte ou une instruction.');addToCart(p,clampQty(q.value),note())});
  acts();
  catalog().then(l=>{if(f.isConnected){list=l;acts()}}).catch(()=>{});
};
