import {MAX_LINES} from '../config.js';
import {cleanCart,clampQty} from './shop.js';

const read=(s,k)=>{try{return JSON.parse(s.getItem(k))}catch{return null}};
const write=(s,k,v)=>{try{v==null?s.removeItem(k):s.setItem(k,JSON.stringify(v))}catch{/* stockage indisponible */}};
const bus=new EventTarget();
export const on=(n,f)=>bus.addEventListener(n,f);
export const emit=n=>bus.dispatchEvent(new Event(n));

/* Catalogue : une seule requête à la fois, réutilisée 2 minutes. */
const FRESH=120000;
let cached=read(sessionStorage,'authentic-catalog'),flight=null;
if(!Array.isArray(cached?.list))cached=null;
export const peek=()=>cached?.list||null;
export function catalog(force){
  if(!force&&cached&&Date.now()-cached.at<FRESH)return Promise.resolve(cached.list);
  return flight||=(async()=>{
    try{
      const r=await fetch('/api/catalog',{headers:{Accept:'application/json'},cache:force?'reload':'default'});
      if(!r.ok)throw Error('catalog');
      const list=await r.json();
      if(!Array.isArray(list))throw Error('catalog');
      cached={list,at:Date.now()};write(sessionStorage,'authentic-catalog',cached);emit('catalog');
      return list;
    }catch(e){if(cached)return cached.list;throw e}
    finally{flight=null}
  })();
}

/* Panier */
let cart=cleanCart(read(localStorage,'authentic-cart'));
const saveCart=()=>{write(localStorage,'authentic-cart',cart);emit('cart')};
export const getCart=()=>cart;
export function addLine(p,qty=1,note='',color='',size=''){
  const same=cart.find(l=>l.id===p.id&&l.note===note&&(l.color||'')===color&&(l.size||'')===size);
  if(same)same.qty=clampQty(same.qty+qty);
  else if(cart.length>=MAX_LINES)return false;
  else cart.push({key:p.id.slice(0,8)+'-'+Date.now().toString(36),id:p.id,qty:clampQty(qty),note,color,size,seen:Number(p.sale_price)});
  saveCart();return true;
}
export const setQty=(key,q)=>{const l=cart.find(x=>x.key===key);if(l){l.qty=clampQty(q);saveCart()}};
export const removeLine=key=>{cart=cart.filter(x=>x.key!==key);saveCart()};
export const acceptPrices=list=>{cart.forEach(l=>{const p=list.find(x=>x.id===l.id);if(p)l.seen=Number(p.sale_price)});saveCart()};
export const clearCart=()=>{cart=[];saveCart()};

/* Favoris */
let favs=read(localStorage,'authentic-favs');favs=new Set(Array.isArray(favs)?favs.filter(x=>typeof x==='string'):[]);
export const isFav=id=>favs.has(id);
export const favIds=()=>[...favs];
export const toggleFav=id=>{favs.has(id)?favs.delete(id):favs.add(id);write(localStorage,'authentic-favs',[...favs]);emit('favs');return favs.has(id)};

addEventListener('storage',e=>{
  if(e.key==='authentic-cart'){cart=cleanCart(read(localStorage,'authentic-cart'));emit('cart')}
  if(e.key==='authentic-favs'){favs=new Set(read(localStorage,'authentic-favs')||[]);emit('favs')}
  if(e.key==='authentic-session')emit('session');
});
export const local={get:k=>read(localStorage,k),set:(k,v)=>write(localStorage,k,v)};
export const tab={get:k=>read(sessionStorage,k),set:(k,v)=>write(sessionStorage,k,v)};
