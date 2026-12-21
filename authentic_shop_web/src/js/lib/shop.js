// Règles métier pures, partagées par le site et le worker. Testées dans test/shop.test.js.
import {SUPABASE,CONTACT,MAX_LINES,MAX_QTY,NOTE_MAX} from '../config.js';

const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
export const money=n=>nf.format(Number(n)||0).replace(/[\u202f\u00a0]/g,'\u00a0')+'\u00a0DA';
export const priceLabel=p=>Number(p.sale_price)>0?money(p.sale_price):'Prix sur devis';
export const photoUrl=p=>p?SUPABASE+'/storage/v1/object/public/authentic-product-images/'+p.split('/').map(encodeURIComponent).join('/'):'';
export const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const slug=s=>fold(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'creation';
export const productPath=p=>'/produit/'+slug(p.title)+'-'+p.id.slice(0,8);
export function productFromPath(path,list){
  const m=/^\/produit\/(?:.*-)?([0-9a-f]{8})\/?$/.exec(path);
  return m?list.find(p=>p.id.startsWith(m[1]))||null:null;
}
export const categories=list=>[...list.reduce((m,p)=>p.category?m.set(p.category,(m.get(p.category)||0)+1):m,new Map())].map(([name,count])=>({name,count}));

export function search(list,{q='',cat='',max=0,sort='new'}={}){
  const words=fold(q).split(/\s+/).filter(Boolean);
  const out=list.filter(p=>{
    if(cat&&p.category!==cat)return false;
    if(max&&Number(p.sale_price)>max)return false;
    if(!words.length)return true;
    const hay=fold([p.title,p.sku,p.category,p.description].join(' '));
    return words.every(w=>hay.includes(w));
  });
  // Le catalogue arrive déjà trié du plus récent au plus ancien ; « sur devis » (0) passe en dernier.
  const v=p=>Number(p.sale_price)||0;
  if(sort==='asc')out.sort((a,b)=>(v(a)||Infinity)-(v(b)||Infinity));
  if(sort==='desc')out.sort((a,b)=>v(b)-v(a));
  return out;
}
export const similar=(p,list,n=4)=>[...list.filter(x=>x.id!==p.id&&x.category===p.category),...list.filter(x=>x.id!==p.id&&x.category!==p.category)].slice(0,n);

export function clampQty(v){const n=Math.floor(Number(v));return Number.isFinite(n)?Math.min(MAX_QTY,Math.max(1,n)):1}
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function cleanCart(a){
  if(!Array.isArray(a))return [];
  // Reprend aussi l'ancien format V2 ({id, quantity}).
  return a.map(x=>({key:String(x?.key||x?.id||''),id:x?.id,qty:Number(x?.qty??x?.quantity),note:String(x?.note||'').slice(0,NOTE_MAX),seen:x?.seen==null?null:Number(x.seen)}))
    .filter(x=>UUID.test(x.id)&&Number.isInteger(x.qty)&&x.qty>=1&&x.qty<=MAX_QTY).slice(0,MAX_LINES);
}
// Confronte le panier au catalogue actuel : produits retirés et prix modifiés.
export function reconcile(cart,list){
  const lines=cart.map(l=>{
    const p=list.find(x=>x.id===l.id)||null, price=p?Number(p.sale_price):0;
    return {...l,product:p,price,total:Math.round(price*l.qty*100)/100,changed:!!p&&l.seen!=null&&l.seen!==price};
  });
  const ok=lines.filter(l=>l.product);
  return {lines,count:ok.reduce((s,l)=>s+l.qty,0),total:ok.reduce((s,l)=>s+l.total,0),
    missing:lines.length-ok.length,changed:ok.filter(l=>l.changed).length,quote:ok.some(l=>!l.price)};
}
export const orderLines=r=>r.lines.filter(l=>l.product).map(l=>({product_id:l.id,quantity:l.qty,note:l.note,unit_price:l.price}));
export const whatsapp=text=>'https://wa.me/'+CONTACT.whatsapp+'?text='+encodeURIComponent(text);
export const STAGES={received:['Reçue','AUTHENTIC vérifie votre demande.'],confirmed:['Confirmée','Votre commande est validée, le fichier d’impression est en préparation.'],artwork_ready:['Fichier prêt','Le fichier d’impression est prêt et en cours de contrôle.'],workshop:['À l’atelier','Votre commande est entre les mains de l’atelier.'],cancelled:['Annulée','Cette commande a été annulée.']};
export const STEPS=['received','confirmed','artwork_ready','workshop'];
