// Les vrais designs des commandes, en miniatures (listes et film de la commande).
import { writable, get } from 'svelte/store';
import { sb, q } from './sb.js';
import { signedUrls } from './api.js';
export const pics = writable({});
const asked = new Map();
const small = i => (i.thumb_path || (i.storage !== 'r2' && (+i.file_size || 0) < 6e6 ? i.storage_path : null));
export async function wantPics(orders) {
  const list = orders.filter(o => { const k = o.status, was = asked.get(o.id); return !was || was.k !== k || Date.now() - was.at > 2700000; }).slice(0, 40);
  if (!list.length) return; list.forEach(o => asked.set(o.id, { k: o.status, at: Date.now() }));
  try {
    const rows = await q(sb.from('dtf_order_images').select('id,order_id,thumb_path,storage_path,storage,file_size,width_cm,height_cm,quantity').in('order_id', list.map(o => o.id)));
    const urls = await signedUrls(rows.map(small)), next = {};
    for (const r of rows) { const u = urls[small(r)]; if (u) (next[r.order_id] ||= []).push({ id: r.id, url: u, w: +r.width_cm, h: +r.height_cm, q: +r.quantity || 1 }); }
    pics.set({ ...get(pics), ...next });
  } catch (_) { list.forEach(o => asked.delete(o.id)); }
}
export function resetPics() { asked.clear(); pics.set({}); }
