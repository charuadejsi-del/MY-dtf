const SUPABASE='https://rgvstogngayhbyvijrbd.supabase.co';
const KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJndnN0b2duZ2F5aGJ5dmlqcmJkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNzc3MjIsImV4cCI6MjExMTk1MzcyMn0.TfiRtb6p1jmDd3AEan4_sFUj0yk8z9z0qRts8hH-6VE';
const el=id=>document.getElementById(id), money=n=>new Intl.NumberFormat('fr-DZ',{maximumFractionDigits:2}).format(Number(n)||0)+' DA';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photo=p=>p?SUPABASE+'/storage/v1/object/public/authentic-product-images/'+p.split('/').map(encodeURIComponent).join('/'):null;
const state={products:[],filter:'all',cart:[],session:null,token:null,sending:false};
try{const a=JSON.parse(localStorage.getItem('authentic-cart')||'[]');if(Array.isArray(a))state.cart=a.filter(x=>typeof x?.id==='string'&&Number.isInteger(x?.quantity)&&x.quantity>=1&&x.quantity<=5000).slice(0,8);}catch{}
async function rpc(name,body={},jwt=KEY){
 const r=await fetch(SUPABASE+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json().catch(()=>null);
 if(!r.ok)throw Error(data?.message||'Connexion indisponible. Réessayez.');
 return data;
}
function saveCart(){try{localStorage.setItem('authentic-cart',JSON.stringify(state.cart));}catch{}}
function catButtons(){
 const cats=['all',...new Set(state.products.map(p=>p.category).filter(Boolean))];
 el('filters').innerHTML=cats.map(c=>'<button data-category="'+esc(c)+'" class="'+(c===state.filter?'selected':'')+'">'+(c==='all'?'Toutes les créations':esc(c))+'</button>').join('');
 el('filters').querySelectorAll('button').forEach(b=>b.onclick=()=>{state.filter=b.dataset.category;catButtons();products()});
}
function products(){
 const arr=state.filter==='all'?state.products:state.products.filter(p=>p.category===state.filter);
 el('product-counter').textContent=arr.length+' produit'+(arr.length>1?'s':'');
 if(!arr.length){el('product-grid').innerHTML='<div class="empty"><h3>La collection prend forme.</h3><p>De nouvelles créations arrivent très bientôt. Notre équipe prépare la boutique avec soin.</p></div>';return;}
 el('product-grid').innerHTML=arr.map(p=>'<article class="product-card"><div class="image-wrap">'+(p.photo_path?'<img loading="lazy" decoding="async" alt="'+esc(p.title)+'" src="'+esc(photo(p.photo_path))+'">':'<span class="image-empty">A.</span>')+'<span class="category-label">'+esc(p.category)+'</span><button class="quick-add" data-add="'+esc(p.id)+'">Ajouter au panier +</button></div><div class="product-meta"><div><h3>'+esc(p.title)+'</h3><p>'+esc((p.description||'Création personnalisée').slice(0,95))+'</p></div><strong>'+money(p.sale_price)+'</strong></div></article>').join('');
 el('product-grid').querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>add(b.dataset.add));
}
async function catalog(){
 el('catalog-error').hidden=true;
 try{const a=await rpc('authentic_shop_catalog');state.products=Array.isArray(a)?a:[];state.cart=state.cart.filter(x=>state.products.some(p=>p.id===x.id));catButtons();products();cart();}
 catch(e){el('product-grid').replaceChildren();el('product-counter').textContent='Indisponible';el('catalog-error').hidden=false;}
}
function add(id){
 const p=state.products.find(p=>p.id===id);if(!p)return;
 const item=state.cart.find(x=>x.id===id);
 if(item)item.quantity=Math.min(5000,item.quantity+1);
 else if(state.cart.length<8)state.cart.push({id,quantity:1});
 else return alert('8 références maximum par panier.');
 saveCart();cart();openCart();
}
function update(id,change){
 const item=state.cart.find(x=>x.id===id);if(!item)return;
 item.quantity=Math.min(5000,Math.max(0,item.quantity+change));
 state.cart=state.cart.filter(x=>x.quantity>0);saveCart();cart();
}
function cart(){
 const n=state.cart.reduce((s,x)=>s+x.quantity,0);
 el('cart-badge').textContent=n;
 el('cart-total').textContent=money(state.cart.reduce((s,x)=>s+x.quantity*(Number(state.products.find(p=>p.id===x.id)?.sale_price)||0),0));
 el('checkout-button').disabled=!n;
 if(!n){el('cart-items').innerHTML='<div class="empty">Votre panier est vide.<p>Découvrez nos créations personnalisées !</p></div>';return;}
 el('cart-items').innerHTML=state.cart.map(x=>{const p=state.products.find(y=>y.id===x.id);if(!p)return '';
 return '<div class="cart-line"><div class="cart-thumb">'+(p.photo_path?'<img alt="" src="'+esc(photo(p.photo_path))+'">':'A')+'</div><div><h3>'+esc(p.title)+'</h3><small>'+money(p.sale_price)+' / '+esc(p.unit)+'</small><div class="quantity"><button data-minus="'+esc(x.id)+'" aria-label="Réduire">−</button><span>'+x.quantity+'</span><button data-plus="'+esc(x.id)+'" aria-label="Augmenter">+</button></div></div><div><strong>'+money(x.quantity*Number(p.sale_price))+'</strong><br><button class="cart-remove" data-remove="'+esc(x.id)+'">Retirer</button></div></div>'}).join('');
 el('cart-items').querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>update(b.dataset.minus,-1));
 el('cart-items').querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>update(b.dataset.plus,1));
 el('cart-items').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>update(b.dataset.remove,-5000));
}
function openCart(){el('shade').hidden=false;el('cart').classList.add('open');el('cart').setAttribute('aria-hidden','false');document.body.classList.add('lock');el('cart-close').focus()}
function closeCart(){el('cart').classList.remove('open');el('cart').setAttribute('aria-hidden','true');el('shade').hidden=true;document.body.classList.remove('lock')}
function openModal(){if(!state.cart.length)return;closeCart();state.token=crypto.randomUUID();el('message').textContent='';el('modal').classList.add('open');el('modal').setAttribute('aria-hidden','false');document.body.classList.add('lock');sessionUI();el('modal-close').focus()}
function closeModal(){el('modal').classList.remove('open');el('modal').setAttribute('aria-hidden','true');document.body.classList.remove('lock')}
function message(s,err=false){const e=el('message');e.textContent=s;e.className=err?'error':'success'}
function sessionUI(){const s=state.session;el('login-form').hidden=!!s;el('order-form').hidden=!s;if(s)el('signedin').textContent='Connecté : '+(s.user?.email||'adresse vérifiée')}
function storeSession(s){state.session=s;try{sessionStorage.setItem('authentic-session',JSON.stringify(s));}catch{}sessionUI()}
function readSession(){try{const s=JSON.parse(sessionStorage.getItem('authentic-session')||'null');return s?.expires_at*1000>Date.now()+30000?s:null}catch{return null}}
async function refreshSession(){
 if(state.session?.expires_at*1000>Date.now()+30000)return state.session;
 if(!state.session?.refresh_token)return null;
 const r=await fetch(SUPABASE+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:state.session.refresh_token})});
 if(!r.ok){state.session=null;sessionUI();return null}
 const d=await r.json();storeSession({...d,expires_at:Math.floor(Date.now()/1000)+(d.expires_in||3600)});return state.session;
}
async function magicLink(e){
 e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;
 try{
  const email=el('email').value.trim();
  const r=await fetch(SUPABASE+'/auth/v1/otp',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email,create_user:true,email_redirect_to:location.origin+'/#connexion'})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(d.msg||d.message||'Impossible d’envoyer le lien de connexion.');
  message('Consultez votre e-mail et ouvrez le lien sur cet appareil pour poursuivre la commande.');
 }catch(err){message(err.message,true)}finally{b.disabled=false}
}
async function incomingSession(){
 const h=new URLSearchParams(location.hash.slice(1));if(!h.get('access_token'))return;
 const access_token=h.get('access_token'),refresh_token=h.get('refresh_token'),expires_in=Number(h.get('expires_in')||3600);
 history.replaceState(null,'',location.pathname+location.search);
 if(!refresh_token)return;
 const r=await fetch(SUPABASE+'/auth/v1/user',{headers:{apikey:KEY,Authorization:'Bearer '+access_token}});
 if(!r.ok)return;
 const user=await r.json();
 storeSession({access_token,refresh_token,expires_at:Math.floor(Date.now()/1000)+expires_in,user});
 if(state.cart.length){openModal();message('Adresse e-mail confirmée. Vous pouvez maintenant envoyer la commande.')}
}
async function checkout(e){
 e.preventDefault();if(state.sending)return;
 const s=await refreshSession();if(!s)return message('Session expirée. Reconnectez-vous avec votre e-mail.',true);
 state.sending=true;el('send-order').disabled=true;message('Enregistrement de votre commande…');
 try{
  const result=await rpc('authentic_shop_checkout',{p_lines:state.cart.map(x=>({product_id:x.id,quantity:x.quantity})),p_client_name:el('name').value.trim(),p_client_phone:el('phone').value.trim(),p_client_note:el('note').value.trim(),p_token:state.token},s.access_token);
  const codes=Array.isArray(result.orders)?result.orders.map(x=>x.code).join(' · '):'';
  state.cart=[];saveCart();cart();
  el('order-form').reset();el('message').className='success';el('message').innerHTML='<div class="success-box"><strong>Votre demande a été enregistrée.</strong><code>'+esc(codes)+'</code><p>AUTHENTIC vérifiera les détails avant la fabrication. Aucun paiement n’a été effectué.</p></div>';
 }catch(err){message(err.message,true)}finally{state.sending=false;el('send-order').disabled=false}
}
function init(){
 el('year').textContent=String(new Date().getFullYear());state.session=readSession();sessionUI();
 el('cart-open').onclick=openCart;el('cart-close').onclick=closeCart;el('shade').onclick=closeCart;
 el('checkout-button').onclick=openModal;el('modal-close').onclick=closeModal;
 el('login-form').onsubmit=magicLink;el('order-form').onsubmit=checkout;
 el('reload').onclick=catalog;
 el('modal').onclick=e=>{if(e.target===el('modal'))closeModal()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();closeCart()}});
 el('menu-toggle').onclick=()=>{el('mobile-menu').hidden=!el('mobile-menu').hidden};
 el('mobile-menu').querySelectorAll('a').forEach(a=>a.onclick=()=>{el('mobile-menu').hidden=true});
 cart();void catalog();void incomingSession();
}
init();
