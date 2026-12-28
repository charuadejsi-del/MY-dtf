// Fichiers d'une commande d'objet : originaux du client (R2) et fichier d'impression du studio (Supabase).
import { sb } from './sb.js';
import { CONFIG } from '../config.js';
const EXT = n => (/\.([a-z0-9]+)$/i.exec(String(n || ''))?.[1] || '').toLowerCase();
const COLORS = { pdf: '#C53434', ai: '#A65B12', psd: '#2A5FAA', png: '#2A5FAA', jpg: '#2A5FAA', jpeg: '#2A5FAA', webp: '#2A5FAA', tif: '#6B4BB0', tiff: '#6B4BB0', svg: '#A65B12' };
export const weight = n => (!(+n > 0) ? '' : n >= 1048576 ? `${Math.round(n / 1048576)} ميغا` : `${Math.max(1, Math.round(n / 1024))} كيلو`);
/** Lignes à afficher : les originaux d'abord, puis le fichier d'impression. */
export function rowsOf(originals, files, code) {
  const row = (name, note, size, o) => ({ name, ext: (EXT(name) || '؟').slice(0, 4).toUpperCase(), color: COLORS[EXT(name)] || '#3A4A41', note: [note, weight(size)].filter(Boolean).join('، '), size: +size || 0, ...o });
  return [...(originals || []).map(f => row(f.name, f.saved_at ? `محفوظ عند ${[f.saved_by, f.host].filter(Boolean).join('، ')}` : f.gone ? 'لم يعد في السحابة' : f.studio ? 'ملف الزبون الأصلي' : 'رفعه مع الطلبية', f.size, { id: f.key, r2: true, gone: !!f.gone, host: f.host || '', path: f.path || '' })),
    ...(files || []).map((f, i, a) => row(f.name, 'ملف الطباعة من الاستوديو' + (a.length > 1 ? '، ' + f.side : ''), f.size, { id: f.path, color: '#1F6B42' }))].map(r => ({ ...r, save: `MD${code} ${r.name}`.replace(/[\\/:*?"<>|]/g, ' ') }));
}
/** Un original déjà rangé se relit depuis ce poste. */
export const isHere = (r, host) => !!r.gone && !!r.path && !!host && r.host === host && r.size <= 140 * 1048576;
export const canView = (r, host = '') => (!r.gone || isHere(r, host)) && ['pdf', 'ai', 'png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'svg'].includes(EXT(r.name)) && r.size <= 250 * 1048576;
export async function fetchFile(r, onProgress = () => {}) {
  if (r.gone) { const b = await window.mydtfRelay?.read?.(r.path, r.size); if (!b) throw Error('لم نجد الملف في مجلد هذا الحاسوب'); return new Blob([b]); }
  const { data: { session } } = await sb.auth.getSession(); if (!session?.access_token) throw Error('أعد الدخول بحسابك');
  let res;
  if (r.r2) res = await fetch(CONFIG.filesUrl + '/preview?' + new URLSearchParams({ key: r.id }), { headers: { Authorization: 'Bearer ' + session.access_token } });
  else { const { data, error } = await sb.storage.from('dtf-images').createSignedUrl(r.id, 600); if (error) throw error; res = await fetch(data.signedUrl); }
  if (!res.ok) throw Error(res.status === 403 ? 'هذا الملف غير متاح لحسابك' : res.status === 404 ? 'الملف لم يعد في السحابة' : 'تعذر تنزيل الملف، أعد المحاولة');
  if (!res.body?.getReader || !r.size) return res.blob();
  const rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onProgress(Math.min(100, Math.round(n / r.size * 100))); }
  if (n !== r.size) throw Error('انقطع التنزيل، أعد المحاولة');
  return new Blob(parts);
}
export function saveBlob(blob, name) { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
export async function pictureOf(r, onProgress) {
  const blob = await fetchFile(r, onProgress), e = EXT(r.name); if (e === 'svg') return URL.createObjectURL(new Blob([blob], { type: 'image/svg+xml' }));
  const { fileToImage } = await import('./fileImage.js'); const out = await fileToImage(new Uint8Array(await blob.arrayBuffer()), { file_name: r.name }); return URL.createObjectURL(out.blob || out);
}
