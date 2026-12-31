import { t as _t } from './i18n.js';
import { CONFIG } from '../config.js';
import {channelRetryDelay} from './network.js';
// Accès aux données du client connecté.
import { sb, q, rpc, BUCKET } from './sb.js';
import { me, settings, orders, messages, notifs, liveTick, services, myPrices, optionColors } from './store.js';
import { get } from 'svelte/store';
import {createDisplayCache} from './displayCache.js';
import {resetRewards,rewardsChanged} from './rewardReads.js';
import {catalogScope,catalogChanged,catalogLive,quotesChanged,detailsChanged} from './catalogSync.js';
import { uploadReady, sendWithProgress } from './files.js';
import {usesRelay,validateFile,isRaster,RASTER_MAX} from './fileFormats.js';

export const uid = () => get(me)?.id;
export const STAFF_ONLY = _t('هذا الحساب خاص بفريق الورشة، ادخل من موقع الإدارة ') + CONFIG.adminUrl;

export async function myProfile(knownUser) {
  let user=knownUser;
  if(!user){const {data,error}=await sb.auth.getUser();if(error)throw error;user=data.user;}
  if (!user) throw new Error(_t('انتهت الجلسة — أعد تسجيل الدخول'));
  let p = await q(sb.from('dtf_profiles').select('*').eq('id', user.id).maybeSingle());
  if (!p && user.user_metadata?.dtf) {
    const d = user.user_metadata.dtf;
    await q(sb.from('dtf_profiles').insert({ id: user.id, role: 'client', full_name: d.full_name || '', phone: d.phone || '', wilaya: d.wilaya, commune: d.commune, address: d.address }));
    p = await q(sb.from('dtf_profiles').select('*').eq('id', user.id).maybeSingle());
  }
  return p;
}
export async function createProfile(f) {
  const {data:{user},error}=await sb.auth.getUser();if(error)throw error;if(!user)throw Error(_t('انتهت الجلسة'));
  await q(sb.from('dtf_profiles').insert({ id: user.id, role: 'client', ...f }));
}
export async function saveMyProfile(id, f) {
  return q(sb.from('dtf_profiles').update({ full_name: f.full_name, phone: f.phone, wilaya: f.wilaya, commune: f.commune, address: f.address }).eq('id', id).select().single());
}
let loadingAll=null,loadingOwner=null,generation=0,colorsUsed=false,syncCursor=null;
const displayCache=createDisplayCache(),liveReads=createDisplayCache({ttl:0});
const versions={orders:0,messages:0,notifications:0};
function scope(){
  const p=get(me);if(!p?.id)return null;
  return JSON.stringify([generation,p.id,p.role]);
}
function syncScope(){const s=scope();displayCache.setScope(s);liveReads.setScope(s);return s;}
export function resetClientData(){
  resetRewards();catalogScope(null);syncCursor=null;generation++;loadingAll=null;loadingOwner=null;colorsUsed=false;displayCache.setScope(null);liveReads.setScope(null);
  for(const k of Object.keys(versions))versions[k]++;
  settings.set(null);orders.set([]);messages.set([]);notifs.set([]);services.set([]);myPrices.set({});optionColors.set([]);
}
function saveOrders(id,rows){
  orders.set(rows);
  try{localStorage.setItem('mydtf.orders.'+id,JSON.stringify(rows));}catch(_){}
}
export function loadAll(){
  const id=uid(),epoch=generation;if(!id)return Promise.resolve();
  if(loadingAll&&loadingOwner===id)return loadingAll;
  loadingOwner=id;syncScope();
  const stamp=Object.fromEntries(Object.keys(versions).map(k=>[k,++versions[k]]));
  const pending=fetchAll(id,epoch,stamp).finally(()=>{if(loadingAll===pending){loadingAll=null;loadingOwner=null;}});
  loadingAll=pending;return pending;
}
async function fetchAll(id,epoch,stamp){
  const [{settings:s,orders:o,messages:m,notifications:n,services:sv},mp]=await Promise.all([rpc('dtf_client_snapshot'),rpc('dtf_my_service_prices')]);
  if(uid()!==id||generation!==epoch)return;
  settings.set(s);services.set(sv||[]);if(mp!==null)myPrices.set(mp||{});
  displayCache.seed('settings',[s,sv||[]]);displayCache.seed('prices',mp||{});
  if(versions.orders===stamp.orders)saveOrders(id,o);
  if(versions.messages===stamp.messages)messages.set(m);
  if(versions.notifications===stamp.notifications)notifs.set(n);
}
export async function loadPricingOnly(force=false){const owner=syncScope(),id=uid();if(!owner||!id)return;if(force){displayCache.invalidate('prices');displayCache.invalidate('profile');}const [mp,p]=await Promise.all([displayCache.read('prices',()=>rpc('dtf_my_service_prices')),displayCache.read('profile',()=>q(sb.from('dtf_profiles').select('*').eq('id',id).maybeSingle()))]);if(scope()===owner){myPrices.set(mp||{});if(p)me.set(p);}}
export function profileChanged(p){if(syncScope())displayCache.seed('profile',p);}
export async function loadSettingsOnly(force=false){const owner=syncScope();if(!owner)return;if(force)displayCache.invalidate('settings');const [s,v]=await displayCache.read('settings',()=>Promise.all([q(sb.from('dtf_settings').select('*').limit(1).maybeSingle()),q(sb.from('dtf_services').select('*').order('sort'))]));if(scope()===owner){settings.set(s);services.set(v||[]);}}
// Same row filters, ordering and limits as the existing client snapshot. No TTL for live data.
export async function loadSections(sections,{event=false}={}){
  const id=uid(),owner=syncScope();if(!id||!owner)return;
  const reads={
    orders:[()=>q(sb.from('dtf_orders').select('*').eq('client_id',id).order('created_at',{ascending:false}).limit(1000)),v=>saveOrders(id,v)],
    messages:[()=>q(sb.from('dtf_messages').select('*').eq('client_id',id).order('created_at',{ascending:true}).limit(500)),v=>messages.set(v)],
    notifications:[()=>q(sb.from('dtf_notifications').select('*').eq('user_id',id).order('created_at',{ascending:false}).limit(100)),v=>notifs.set(v)]
  };
  await Promise.all([...new Set(sections)].map(async key=>{
    const [read,apply]=reads[key];if(event)liveReads.invalidate(key);
    const result=await liveReads.read(key,async()=>{const version=++versions[key];return {version,data:await read()};});
    if(scope()===owner&&versions[key]===result.version){apply(result.data||[]);if(key==='orders'){detailsChanged();liveTick.update(x=>x+1);if(event)rewardsChanged();}if(key==='notifications'&&event)rewardsChanged();}
  }));
}
export async function loadColors(force=false,{onlyUsed=false,strict=false}={}){
  if(onlyUsed&&!colorsUsed)return;
  const owner=syncScope();if(!owner)return;
  colorsUsed=true;if(force)displayCache.invalidate('colors');
  try{const data=await displayCache.read('colors',()=>q(sb.from('dtf_option_colors').select('*').eq('active',true).order('sort')));if(scope()===owner)optionColors.set(data||[]);}
  catch(e){if(strict)throw e;/* Keep last success. */}
}
export function cachedOrders() { try { return JSON.parse(localStorage.getItem('mydtf.orders.' + uid()) || '[]'); } catch (_) { return []; } }

let ch,liveHealthy=false,liveStarted=0,liveTimer,lastBump=0,catchup=true,gapVersion=0,liveAttempts=0;
function markGap(){catchup=true;gapVersion++;}
export const clientGapVersion=()=>gapVersion;
export function needsClientCatchup(){return catchup||!liveHealthy}
export function clientTransportHealthy(){return liveHealthy}
export function clientCaughtUp(version){if(version===gapVersion){catchup=!liveHealthy;if(liveHealthy){catalogLive(true,{preserve:true});flushClientEvents();}}}
export function clientOffline(){markGap();liveHealthy=false;catalogLive(false,{preserve:true})}
const pendingSections=new Set();
export let flushClientEvents=()=>{};
export function ensureLive(){if(!ch||(!liveHealthy&&Date.now()-liveStarted>channelRetryDelay(liveAttempts)))live();}
export function live(){
  stopLive(true);liveStarted=Date.now();liveAttempts++;
  const owner=uid();catalogScope(scope());const next=sb.channel('client-'+owner+'-'+liveStarted);ch=next;
  const bump=section=>{
    if(ch!==next||uid()!==owner)return;
    pendingSections.add(section);flushClientEvents();
  };
  function schedule(){
    if(document.hidden||catchup||liveTimer||!pendingSections.size)return;
    liveTimer=setTimeout(async()=>{
      liveTimer=null;if(ch!==next||uid()!==owner||document.hidden||catchup)return;
      const sections=new Set(pendingSections);pendingSections.clear();lastBump=Date.now();
      try{await applyClientChanges(sections);}catch(_){markGap();}
    },Math.max(500,5000-(Date.now()-lastBump)));
  }
  flushClientEvents=schedule;
  next.on('postgres_changes',{event:'INSERT',schema:'public',table:'dtf_client_sync_events',filter:'owner_id=in.('+owner+',00000000-0000-0000-0000-000000000000)'},e=>bump(e.new.section));
  next.on('postgres_changes',{event:'INSERT',schema:'public',table:'dtf_section_events',filter:'section=eq.catalog'},()=>bump('catalog'));
  next.on('postgres_changes',{event:'INSERT',schema:'public',table:'dtf_client_refresh_events',filter:'user_id=eq.'+owner},e=>bump(e.new.section));
  next.subscribe(status=>{if(ch===next&&uid()===owner){liveHealthy=status==='SUBSCRIBED';if(liveHealthy)liveAttempts=0;if(!liveHealthy){markGap();catalogLive(false,{preserve:true});}else if(typeof window!=='undefined')window.dispatchEvent(new Event('mydtfclientconnected'));}});
}
export function stopLive(preserveAttempts=false){if(!preserveAttempts)liveAttempts=0;markGap();flushClientEvents=()=>{};catalogLive(false,{preserve:true});clearTimeout(liveTimer);liveTimer=null;pendingSections.clear();const old=ch;ch=null;liveHealthy=false;if(old)void sb.removeChannel(old);}

// Call once before the first full read. A checkpoint is advanced only after
// all affected sections have been successfully refreshed.
export async function primeClientCheckpoint(){
  const owner=scope();if(!owner)return;
  try{const r=await rpc('dtf_client_sync_checkpoint',{p_cursor:null});if(scope()===owner)syncCursor=r.cursor;}catch(_){if(scope()===owner)syncCursor=null;}
}
async function applyClientChanges(values){
  const owner=scope(),sections=new Set(values),work=[];if(!owner)return;
  const data=['orders','messages','notifications'].filter(k=>sections.has(k));
  if(data.length)work.push(loadSections(data,{event:true}));
  if(sections.has('pricing')||sections.has('profile'))work.push(loadPricingOnly(true));
  if(sections.has('config'))work.push(loadSettingsOnly(true));
  if(sections.has('colors'))work.push(loadColors(true,{onlyUsed:true,strict:true}));
  await Promise.all(work);
  if(scope()!==owner)return;
  if(sections.has('catalog'))catalogChanged();
  if(sections.has('quotes'))quotesChanged();
  if(sections.has('details')&&!sections.has('orders'))detailsChanged();
}
export async function recoverClientChanges(){
  const owner=scope();if(!owner)return;
  const result=await rpc('dtf_client_sync_checkpoint',{p_cursor:syncCursor});
  if(scope()!==owner||!liveHealthy)return;
  if(result.reset||!syncCursor){
    await Promise.all([loadAll(),loadColors(true,{onlyUsed:true,strict:true})]);
    await loadPricingOnly(true);catalogChanged();quotesChanged();detailsChanged();rewardsChanged();
  }else await applyClientChanges(result.sections||[]);
  if(scope()===owner)syncCursor=result.cursor;
}

export const signedUrl = async (path, download = false) => !path?.trim()?undefined:(await sb.storage.from(BUCKET).createSignedUrl(path, 3600, download ? { download: true } : undefined)).data?.signedUrl;
export async function signedUrls(paths) {
  const list = [...new Set(paths.filter(p=>typeof p==='string'&&p.trim()))]; if (!list.length) return {};
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(list, 3600);
  return Object.fromEntries((data || []).map(d => [d.path, d.signedUrl]));
}

// Miniature 400 px (WebP) pour l'affichage rapide côté atelier.
export function makeThumb(file, max = 400) {
  return new Promise(res => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => res(b), 'image/webp', 0.78);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(null); };
    img.src = url;
  });
}

export async function createOrder({ lengthCm, mode, ship, note, images, kind = 'design', service = 'dtf', request, options = null, rewardCoupon = null, onStarted }, onProgress) {
  if(!images.length)throw Error(_t('أضف تصميماً واحداً على الأقل'));
  for(const im of images){const reason=validateFile(im.file,kind);if(reason)throw Error(reason);}
  const manifest=images.map(im=>({name:im.file.name,size:im.file.size,w:Number(im.w),h:Number(im.h),q:Number(im.q)}));
  const args={
    p_estimated_length_cm: lengthCm, p_delivery_mode: mode, p_delivery_fee: 0,
    p_ship_name: ship.name ?? null, p_ship_phone: ship.phone ?? null, p_ship_wilaya: ship.wilaya ?? null, p_ship_commune: ship.commune ?? null, p_ship_address: ship.address ?? null, p_note: note || null,
    p_kind: kind, p_service: service, p_files:manifest,
  };
  const key=request||crypto.randomUUID();
  const state=await rpc('dtf_create_order_v2',{...args,p_request:key});
  const o=state.order;
  onStarted?.(o.id);
  if(state.submitted)return o;
  if(!Array.isArray(state.slots)||state.slots.length!==images.length)throw Error(_t('تعذر مطابقة الملفات'));
  await uploadOrderImages(o,images,kind,onProgress,0,state.slots,new Set(state.uploaded||[]));
  // Options (matière, couleur, découpe) : enregistrées avant l'envoi, vérifiées et chiffrées par le serveur.
  if(options)await rpc('dtf_order_set_options',{p_order:o.id,p_material:options.material||null,p_color:options.color||null,p_cut:!!options.cut});
  if(rewardCoupon) return await rpc('dtf_rewards_submit_order',{p_order:o.id,p_request:key,p_coupon:rewardCoupon});
  await rpc('dtf_submit_order_v2',{p_order:o.id,p_request:key});
  return o;
}
// Upload Supabase Storage avec progression réelle (même endpoint que supabase-js).
async function uploadStorage(path, file, onBytes) {
  const { data: { session } } = await sb.auth.getSession();
  const url = CONFIG.supabaseUrl + '/storage/v1/object/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/');
  await sendWithProgress('POST', url, file, { Authorization: 'Bearer ' + (session?.access_token || CONFIG.supabaseAnonKey), apikey: CONFIG.supabaseAnonKey,
    'x-upsert': 'true', 'content-type': file.type || 'image/png', 'cache-control': 'max-age=3600' }, onBytes);
}
async function uploadOrderImages(o,images,kind,onProgress,start=0,slots=null,uploaded=new Set()){
  const id = uid();
  const total = images.reduce((s, im) => s + (im.file.size || 0), 0);
  let done = images.slice(0,start).reduce((sum,im)=>sum+(im.file.size||0),0);
  for (let i = start; i < images.length; i++) {
    const im = images[i];
    if(slots&&uploaded.has(slots[i])){done+=im.file.size||0;onProgress?.(i+1,images.length,total?done/total:1,done,total);continue;}
    if(uid()!==id)throw Error(_t('تغير الحساب أثناء رفع الملفات'));
    const safe = (im.file.name || 'image.png').replace(/[^A-Za-z0-9._-]/g, '_');
    let path, storage = 'supabase';
    const reason=validateFile(im.file,kind);if(reason)throw Error(reason);
    if (usesRelay(kind,im.file)) {
      // Original professional or large file, regardless of order workflow.
      path = await uploadReady(im.file, o.id, b => onProgress?.(i + 1, images.length, (done + b) / total,done+b,total));
      storage = 'r2';
    } else {
      path = `${id}/${o.id}/${i + 1}_${safe}`;
      await uploadStorage(path, im.file, b => onProgress?.(i + 1, images.length, total ? (done + b) / total : 1, done + b, total));
    }
    let thumb = null;
    if (isRaster(im.file.name)&&im.file.size<=RASTER_MAX) {
      const tb = await makeThumb(im.file, 1600);
      if (tb) { const tp = `${id}/${o.id}/thumb_${i + 1}.webp`; const r = await sb.storage.from(BUCKET).upload(tp, tb, { upsert: true, contentType: 'image/webp' }); if (!r.error) thumb = tp; }
    }
    if (!thumb && /\.(pdf|ai)$/i.test(im.file.name || '') && im.file.size <= 60 * 1024 * 1024) {
      // Aperçu seulement : une erreur ici ne bloque jamais la commande.
      try {
        const tb = await (await import('./pdfThumb.js')).pdfThumb(im.file, im.w, im.h);
        if (tb) { const tp = `${id}/${o.id}/thumb_${i + 1}.webp`; const r = await sb.storage.from(BUCKET).upload(tp, tb, { contentType: 'image/webp' }); if (!r.error) thumb = tp; }
      } catch (_) {}
    }
    if (!thumb && /\.tiff?$/i.test(im.file.name || '') && im.file.size <= 60 * 1024 * 1024) {
      try {
        const tb = await (await import('./tifThumb.js')).tifThumb(im.file);
        if (tb) { const tp = `${id}/${o.id}/thumb_${i + 1}.webp`; const r = await sb.storage.from(BUCKET).upload(tp, tb, { contentType: 'image/webp' }); if (!r.error) thumb = tp; }
      } catch (_) {}
    }
    if(uid()!==id)throw Error(_t('تغير الحساب أثناء رفع الملفات'));
    await q(sb.from('dtf_order_images').insert({ ...(slots?{id:slots[i]}:{}), order_id: o.id, storage_path: path, width_cm: im.w, height_cm: im.h, quantity: im.q, thumb_path: thumb,
      storage, file_name: im.file.name || safe, file_size: im.file.size || null }));
    done += im.file.size || 0;
    onProgress?.(i + 1, images.length, total ? done / total : 1,done,total);
  }
}
// Recover an existing single-order draft; never create a new order here.
export async function resumeOrderManifest(orderId){
  const owner=uid();
  if(!owner)throw Error(_t('أعد تسجيل الدخول'));
  const state=await rpc('dtf_resume_order_manifest',{p_order:orderId});
  if(uid()!==owner)throw Error(_t('تغير الحساب أثناء رفع الملفات'));
  return state;
}
export async function resumeSingleOrder(orderId,selected,onProgress){
  const owner=uid(),state=await resumeOrderManifest(orderId);
  if(!state||state.order_id!==orderId||!state.files?.length)throw Error(_t('هذه المسودة غير متاحة للاستكمال'));
  const slots=state.files.map(x=>x.slot);
  const uploaded=new Set(state.files.filter(x=>x.uploaded).map(x=>x.slot));
  const images=state.files.map(x=>{
    const file=x.uploaded?{name:x.name,size:Number(x.size)}:selected[x.slot];
    if(!file||file.name!==x.name||file.size!==Number(x.size))throw Error(_t('اختر الملف الأصلي المطابق: ')+x.name);
    if(!x.uploaded){const reason=validateFile(file,state.kind);if(reason)throw Error(reason);}
    return {file,w:Number(x.w),h:Number(x.h),q:Number(x.q)};
  });
  if(uid()!==owner)throw Error(_t('تغير الحساب أثناء رفع الملفات'));
  await uploadOrderImages({id:orderId},images,state.kind,onProgress,0,slots,uploaded);
  if(uid()!==owner)throw Error(_t('تغير الحساب أثناء رفع الملفات'));
  await rpc('dtf_submit_order_v2',{p_order:orderId,p_request:state.request_id});
}
// Reuse the same group request after an interrupted upload.
export async function createGroup({request,lines,name,phone,note,rewardCoupon=null},onProgress){
 const g=await rpc('dtf_group_create',{p_request:request,p_lines:lines.map(x=>({service:x.service,kind:x.kind,length_cm:x.lengthCm,files:x.images.length})),p_name:name||null,p_phone:phone||null,p_note:note||null});
 if(['submitted','delivered'].includes(g.state))return rewardCoupon?rpc('dtf_rewards_group_submit',{p_group:g.id,p_coupon:rewardCoupon}):g;
 if(g.state!=='draft')throw Error(_t('المجموعة غير متاحة'));
 const totalBytes=lines.reduce((s,l)=>s+l.images.reduce((n,im)=>n+(im.file.size||0),0),0);let priorBytes=0;
 for(let i=0;i<lines.length;i++){
  const l=lines[i],o=g.orders.find(x=>x.position===i+1);
  if(!o||o.uploaded_files>l.images.length)throw Error(_t('تعذر مطابقة ملفات الخدمة'));
  await uploadOrderImages(o,l.images,l.kind,(d,t,f,b)=>onProgress?.(i+1,lines.length,d,t,f,priorBytes+b,totalBytes),Number(o.uploaded_files));
  priorBytes+=l.images.reduce((s,im)=>s+(im.file.size||0),0);
 }
 return rewardCoupon?rpc('dtf_rewards_group_submit',{p_group:g.id,p_coupon:rewardCoupon}):rpc('dtf_group_submit',{p_group:g.id});
}
export async function sendMessage(body, orderId) { const id = uid(); await q(sb.from('dtf_messages').insert({ client_id: id, sender_id: id, from_staff: false, order_id: orderId || null, body })); }
export async function markChatRead() { try { await rpc('dtf_chat_mark_read'); } catch (_) {} }
export async function markNotifsRead() { await sb.from('dtf_notifications').update({ read: true }).eq('user_id', uid()).eq('read', false); }
