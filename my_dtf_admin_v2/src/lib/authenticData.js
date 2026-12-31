import { sb } from './sb.js';
export const BUCKET = 'authentic-product-images';
export const photoUrl = path => path ? sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : '';
const FR = [[/Failed to fetch|NetworkError|network/i,'Connexion indisponible. Vérifiez internet puis réessayez.'],[/duplicate key.*sku/i,'Cette référence existe déjà.'],[/JWT|session/i,'Session expirée. Reconnectez-vous.'],[/row-level security|permission denied/i,'Action réservée aux administrateurs.']];
export const frError = e => { const m = e?.message || String(e); return FR.find(x => x[0].test(m))?.[1] || m; };
export async function call(fn, args = {}) { const {data, error} = await sb.rpc(fn, args); if (error) throw error; return data; }
export async function loadAll() {
  const [p, board, services] = await Promise.all([sb.from('authentic_products').select('*').order('created_at', {ascending: false}).limit(500), call('authentic_admin_board'), call('authentic_admin_services')]);
  if (p.error) throw p.error;
  return {products: p.data || [], sales: board.sales || [], settings: board.settings || {}, services: services || []};
}
// Photo de téléphone (4 à 8 Mo) → WebP de 1600 px au plus : la boutique reste rapide en 3G/4G.
export async function shrinkPhoto(file, max = 1600) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error('Photo JPG, PNG ou WEBP uniquement.');
  if (file.size > 40 * 1024 * 1024) throw Error('Photo trop lourde (40 Mo maximum).');
  const img = await createImageBitmap(file, {imageOrientation: 'from-image'}).catch(() => { throw Error('Photo illisible.'); });
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close?.();
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', .82)) ;
  const out = blob?.type === 'image/webp' ? blob : await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  if (!out || out.size > 5 * 1024 * 1024) throw Error('Photo impossible à préparer.');
  return out;
}
export async function uploadPhoto(productId, blob) {
  const path = productId+'/'+crypto.randomUUID()+(blob.type === 'image/webp' ? '.webp' : '.jpg');
  const {error} = await sb.storage.from(BUCKET).upload(path, blob, {contentType: blob.type, cacheControl: '31536000', upsert: false});
  if (error) throw Error('Photo non envoyée : '+error.message);
  return path;
}
export async function saveProduct(id, payload) {
  const q = id ? sb.from('authentic_products').update(payload).eq('id', id) : sb.from('authentic_products').insert(payload);
  const {data, error} = await q.select('*').single(); if (error) throw error; return data;
}
