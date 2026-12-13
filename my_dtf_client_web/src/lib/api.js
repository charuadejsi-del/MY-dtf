import { CONFIG } from '../config.js';
// Accès aux données du client connecté.
import { sb, q, rpc, BUCKET } from './sb.js';
import { me, settings, orders, messages, notifs, liveTick, services, myPrices } from './store.js';
import { get } from 'svelte/store';
import { uploadReady } from './files.js';
import {usesRelay,validateFile,isRaster,RASTER_MAX} from './fileFormats.js';

export const uid = () => get(me)?.id;
export const STAFF_ONLY = 'هذا الحساب خاص بفريق الورشة، ادخل من موقع الإدارة ' + CONFIG.adminUrl;

export async function myProfile(knownUser) {
  let user=knownUser;
  if(!user){const {data,error}=await sb.auth.getUser();if(error)throw error;user=data.user;}
  if (!user) throw new Error('انتهت الجلسة — أعد تسجيل الدخول');
  let p = await q(sb.from('dtf_profiles').select('*').eq('id', user.id).maybeSingle());
  if (!p && user.user_metadata?.dtf) {
    const d = user.user_metadata.dtf;
    await q(sb.from('dtf_profiles').insert({ id: user.id, role: 'client', full_name: d.full_name || '', phone: d.phone || '', wilaya: d.wilaya, commune: d.commune, address: d.address }));
    p = await q(sb.from('dtf_profiles').select('*').eq('id', user.id).maybeSingle());
  }
  return p;
}
export async function createProfile(f) {
  const {data:{user},error}=await sb.auth.getUser();if(error)throw error;if(!user)throw Error('انتهت الجلسة');
  await q(sb.from('dtf_profiles').insert({ id: user.id, role: 'client', ...f }));
}
let loadingAll = null, loadingOwner = null, generation=0;
export function resetClientData(){generation++;loadingAll=null;loadingOwner=null;settings.set(null);orders.set([]);messages.set([]);notifs.set([]);services.set([]);myPrices.set({});}
export function loadAll() {
  const id = uid(); if (!id) return Promise.resolve();
  if (loadingAll && loadingOwner === id) return loadingAll;
  loadingOwner = id;
  const pending = fetchAll(id,generation).finally(() => { if (loadingAll === pending) { loadingAll = null; loadingOwner = null; } });
  loadingAll = pending;
  return pending;
}
async function fetchAll(id,epoch) {
  const [{settings:s,orders:o,messages:m,notifications:n,services:sv},mp]=await Promise.all([rpc('dtf_client_snapshot'),rpc('dtf_my_service_prices').catch(()=>({}))]);
  if (uid() !== id||generation!==epoch) return;
  settings.set(s); orders.set(o); messages.set(m); notifs.set(n); services.set(sv || []); myPrices.set(mp || {});
  try { localStorage.setItem('mydtf.orders.' + id, JSON.stringify(o)); } catch (_) {}
}
export function cachedOrders() { try { return JSON.parse(localStorage.getItem('mydtf.orders.' + uid()) || '[]'); } catch (_) { return []; } }

let ch, liveHealthy = false, liveStarted = 0, liveTimer,lastBump=0;
export function ensureLive() {
  if (!ch || (!liveHealthy && Date.now() - liveStarted > 30000)) live();
}
export function live() {
  stopLive();
  liveStarted = Date.now();
  const owner = uid();
  const next = sb.channel('client-' + owner + '-' + liveStarted);
  ch = next;
  const bump = () => { if(liveTimer||document.hidden)return; liveTimer = setTimeout(async () => {
    liveTimer=null;
    if (ch !== next || uid() !== owner||document.hidden) return;
    lastBump=Date.now();
    try { await loadAll(); if(ch===next&&uid()===owner)liveTick.update(x => x + 1); } catch (_) {}
  }, Math.max(500,5000-(Date.now()-lastBump))); };
  for(const [table,column] of [['dtf_orders','client_id'],['dtf_notifications','user_id'],['dtf_messages','client_id']])next.on('postgres_changes',{event:'*',schema:'public',table,filter:column+'=eq.'+owner},bump);
  for(const table of ['dtf_settings','dtf_services'])next.on('postgres_changes',{event:'*',schema:'public',table},bump);
  next.subscribe(status => { if (ch === next) liveHealthy = status === 'SUBSCRIBED'; });
}
export function stopLive() { clearTimeout(liveTimer);liveTimer=null; const old = ch; ch = null; liveHealthy = false; if (old) void sb.removeChannel(old); }

export const signedUrl = async (path, download = false) => (await sb.storage.from(BUCKET).createSignedUrl(path, 3600, download ? { download: true } : undefined)).data?.signedUrl;
export async function signedUrls(paths) {
  const list = paths.filter(Boolean); if (!list.length) return {};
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

export async function createOrder({ lengthCm, mode, ship, note, images, kind = 'design', service = 'dtf', request, options = null, rewardCoupon = null }, onProgress) {
  if(!images.length)throw Error('أضف تصميماً واحداً على الأقل');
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
  if(state.submitted)return o;
  if(!Array.isArray(state.slots)||state.slots.length!==images.length)throw Error('تعذر مطابقة الملفات');
  await uploadOrderImages(o,images,kind,onProgress,0,state.slots,new Set(state.uploaded||[]));
  // Options (matière, couleur, découpe) : enregistrées avant l'envoi, vérifiées et chiffrées par le serveur.
  if(options)await rpc('dtf_order_set_options',{p_order:o.id,p_material:options.material||null,p_color:options.color||null,p_cut:!!options.cut});
  if(rewardCoupon) return await rpc('dtf_rewards_submit_order',{p_order:o.id,p_request:key,p_coupon:rewardCoupon});
  await rpc('dtf_submit_order_v2',{p_order:o.id,p_request:key});
  return o;
}
async function uploadOrderImages(o,images,kind,onProgress,start=0,slots=null,uploaded=new Set()){
  const id = uid();
  const total = images.reduce((s, im) => s + (im.file.size || 0), 0);
  let done = images.slice(0,start).reduce((sum,im)=>sum+(im.file.size||0),0);
  for (let i = start; i < images.length; i++) {
    const im = images[i];
    if(slots&&uploaded.has(slots[i])){done+=im.file.size||0;onProgress?.(i+1,images.length,total?done/total:1);continue;}
    if(uid()!==id)throw Error('تغير الحساب أثناء رفع الملفات');
    const safe = (im.file.name || 'image.png').replace(/[^A-Za-z0-9._-]/g, '_');
    let path, storage = 'supabase';
    const reason=validateFile(im.file,kind);if(reason)throw Error(reason);
    if (usesRelay(kind,im.file)) {
      // Original professional or large file, regardless of order workflow.
      path = await uploadReady(im.file, o.id, b => onProgress?.(i + 1, images.length, (done + b) / total));
      storage = 'r2';
    } else {
      path = `${id}/${o.id}/${i + 1}_${safe}`;
      const up = await sb.storage.from(BUCKET).upload(path, im.file, { upsert: true, contentType: im.file.type || 'image/png' });
      if (up.error) throw up.error;
    }
    let thumb = null;
    if (isRaster(im.file.name)&&im.file.size<=RASTER_MAX) {
      const tb = await makeThumb(im.file);
      if (tb) { const tp = `${id}/${o.id}/thumb_${i + 1}.webp`; const r = await sb.storage.from(BUCKET).upload(tp, tb, { upsert: true, contentType: 'image/webp' }); if (!r.error) thumb = tp; }
    }
    if(uid()!==id)throw Error('تغير الحساب أثناء رفع الملفات');
    await q(sb.from('dtf_order_images').insert({ ...(slots?{id:slots[i]}:{}), order_id: o.id, storage_path: path, width_cm: im.w, height_cm: im.h, quantity: im.q, thumb_path: thumb,
      storage, file_name: im.file.name || safe, file_size: im.file.size || null }));
    done += im.file.size || 0;
    onProgress?.(i + 1, images.length, total ? done / total : 1);
  }
}
// Reuse the same group request after an interrupted upload.
export async function createGroup({request,lines,name,phone,note,rewardCoupon=null},onProgress){
 const g=await rpc('dtf_group_create',{p_request:request,p_lines:lines.map(x=>({service:x.service,kind:x.kind,length_cm:x.lengthCm,files:x.images.length})),p_name:name||null,p_phone:phone||null,p_note:note||null});
 if(['submitted','delivered'].includes(g.state))return rewardCoupon?rpc('dtf_rewards_group_submit',{p_group:g.id,p_coupon:rewardCoupon}):g;
 if(g.state!=='draft')throw Error('المجموعة غير متاحة');
 for(let i=0;i<lines.length;i++){
  const l=lines[i],o=g.orders.find(x=>x.position===i+1);
  if(!o||o.uploaded_files>l.images.length)throw Error('تعذر مطابقة ملفات الخدمة');
  await uploadOrderImages(o,l.images,l.kind,(d,t,f)=>onProgress?.(i+1,lines.length,d,t,f),Number(o.uploaded_files));
 }
 return rewardCoupon?rpc('dtf_rewards_group_submit',{p_group:g.id,p_coupon:rewardCoupon}):rpc('dtf_group_submit',{p_group:g.id});
}
export async function sendMessage(body, orderId) { const id = uid(); await q(sb.from('dtf_messages').insert({ client_id: id, sender_id: id, from_staff: false, order_id: orderId || null, body })); }
export async function markChatRead() { try { await rpc('dtf_chat_mark_read'); } catch (_) {} }
export async function markNotifsRead() { await sb.from('dtf_notifications').update({ read: true }).eq('user_id', uid()).eq('read', false); }
