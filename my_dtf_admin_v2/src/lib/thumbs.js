// Miniatures des commandes (une requête + une signature groupée).
import { sb, q, signedUrls } from './sb.js';
import {me} from './store.js';
const cache = new Map();let owner=null,epoch=0;
me.subscribe(p=>{const next=p?.id?JSON.stringify([p.id,p.role]):null;if(next!==owner){owner=next;epoch++;cache.clear()}});
export async function orderThumbs(ids) {
  const version=epoch;const need = ids.filter(id => !cache.has(id)||Date.now()-cache.get(id).at>=300000);
  if (need.length) {
    const imgs = await q(sb.from('dtf_order_images').select('order_id,storage_path,thumb_path,width_cm,height_cm,quantity,storage,file_name').in('order_id', need));
    const urls = await signedUrls(imgs.map(i => i.thumb_path || (i.storage === 'r2' ? null : i.storage_path)));
    if(version!==epoch)return {};
    need.forEach(id => cache.set(id,{at:Date.now(),rows:imgs.filter(i => i.order_id === id).map(i => ({ ...i, url: urls[i.thumb_path || i.storage_path] }))}));
  }
  return Object.fromEntries(ids.map(id => [id, cache.get(id)?.rows || []]));
}
