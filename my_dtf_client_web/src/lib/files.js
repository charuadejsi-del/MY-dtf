import { t as _t } from './i18n.js';
// Fichiers prêts à imprimer : lecture des dimensions d'impression et envoi vers Cloudflare R2.
import { CONFIG } from '../config.js';
import { sb } from './sb.js';

import { extOf, isRaster, RASTER_MAX } from './fileFormats.js';
export { READY_EXT, READY_ACCEPT, READY_MAX, extOf } from './fileFormats.js';
// Formats dont la taille est imposée par le fichier (non modifiable par le client).
export const LOCKED_EXT = ['psd', 'tif', 'tiff'];

const r2 = n => Math.round(n * 100) / 100;
const pxToCm = (px, dpi) => r2((px / dpi) * 2.54);
const ptToCm = pt => r2((pt * 2.54) / 72);
const at = async (file, off, len) => new DataView(await file.slice(off, off + len).arrayBuffer());

// PNG : largeur/hauteur dans IHDR, résolution dans pHYs (pixels par mètre).
function png(d) {
  const w = d.getUint32(16), h = d.getUint32(20);
  let off = 8, dpi = 0;
  while (off + 12 <= d.byteLength) {
    const len = d.getUint32(off), type = String.fromCharCode(d.getUint8(off + 4), d.getUint8(off + 5), d.getUint8(off + 6), d.getUint8(off + 7));
    if (type === 'pHYs' && off + 17 <= d.byteLength && d.getUint8(off + 16) === 1) { dpi = d.getUint32(off + 8) * 0.0254; break; }
    if (type === 'IDAT' || type === 'IEND') break;
    off += 12 + len;
  }
  return dpi >= 100 ? { w: pxToCm(w, dpi), h: pxToCm(h, dpi), dpi: Math.round(dpi) } : { px: [w, h] };
}

// TIFF : balises 256/257 (pixels), 282/283 (résolution), 296 (unité : 2 = pouce, 3 = cm).
async function tiff(file) {
  const h = await at(file, 0, 8);
  const le = h.getUint8(0) === 0x49;
  if (h.getUint16(2, le) !== 42) return null;
  const ifd = h.getUint32(4, le);
  const n = (await at(file, ifd, 2)).getUint16(0, le);
  const e = await at(file, ifd + 2, n * 12);
  const tags = {};
  for (let i = 0; i < n; i++) {
    const tag = e.getUint16(i * 12, le), type = e.getUint16(i * 12 + 2, le);
    const v = type === 3 ? e.getUint16(i * 12 + 8, le) : e.getUint32(i * 12 + 8, le);
    tags[tag] = { type, v };
  }
  const rat = async t => { if (!t) return 0; if (t.type !== 5) return t.v; const r = await at(file, t.v, 8); const den = r.getUint32(4, le); return den ? r.getUint32(0, le) / den : 0; };
  const w = tags[256]?.v, ht = tags[257]?.v;
  let xr = await rat(tags[282]), yr = await rat(tags[283]) || xr;
  const unit = tags[296]?.v || 2;
  if (unit === 3) { xr *= 2.54; yr *= 2.54; }
  if (!w || !ht) return null;
  return xr > 0 ? { w: pxToCm(w, xr), h: pxToCm(ht, yr), dpi: Math.round(xr) } : { px: [w, ht] };
}

// PSD : hauteur/largeur dans l'en-tête, résolution dans la ressource 0x03ED (ResolutionInfo).
async function psd(file) {
  const d = await at(file, 0, 30);
  if (d.getUint32(0) !== 0x38425053) return null;
  const ht = d.getUint32(14), w = d.getUint32(18);
  let off = 26 + 4 + d.getUint32(26);
  const resLen = (await at(file, off, 4)).getUint32(0);
  const r = await at(file, off + 4, Math.min(resLen, 4 * 1024 * 1024));
  let p = 0, xr = 0, yr = 0;
  while (p + 12 <= r.byteLength) {
    if (r.getUint32(p) !== 0x3842494d) break;
    const id = r.getUint16(p + 4);
    let nl = r.getUint8(p + 6) + 1; if (nl % 2) nl++;
    const size = r.getUint32(p + 6 + nl), data = p + 10 + nl;
    if (id === 0x03ed && data + 16 <= r.byteLength) {
      xr = r.getUint32(data) / 65536; const xu = r.getUint16(data + 4);
      yr = r.getUint32(data + 8) / 65536; const yu = r.getUint16(data + 12);
      if (xu === 2) xr *= 2.54; if (yu === 2) yr *= 2.54;
      break;
    }
    p = data + size + (size % 2);
  }
  return xr > 0 ? { w: pxToCm(w, xr), h: pxToCm(ht, yr || xr), dpi: Math.round(xr) } : { px: [w, ht] };
}

// PDF / Illustrator : /TrimBox, /ArtBox ou /MediaBox (points), sinon %%BoundingBox des anciens AI.
async function pdfBox(file) {
  const read = async (off, len) => new TextDecoder('latin1').decode(await file.slice(off, off + len).arrayBuffer());
  const N = 4 * 1024 * 1024;
  const txt = (await read(0, N)) + (file.size > N ? await read(Math.max(N, file.size - N), N) : '');
  const box = name => { const m = txt.match(new RegExp('/' + name + '\\s*\\[\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s*\\]')); return m && m.slice(1).map(Number); };
  let b = box('TrimBox') || box('ArtBox') || box('MediaBox');
  if (!b) { const m = txt.match(/%%(?:HiRes)?BoundingBox:\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/); b = m && m.slice(1).map(Number); }
  if (!b) return null;
  const w = Math.abs(b[2] - b[0]), h = Math.abs(b[3] - b[1]);
  return w > 0 && h > 0 ? { w: ptToCm(w), h: ptToCm(h) } : null;
}

// Renvoie { w, h } en cm si le fichier les contient, { px: [w, h] } si seule la proportion est connue, sinon null.
export async function readDims(file) {
  const ext = extOf(file.name);
  try {
    if (ext === 'png') return png(await at(file, 0, Math.min(file.size, 1024 * 1024)));
    if (ext === 'tif' || ext === 'tiff') return await tiff(file);
    if (ext === 'psd') return await psd(file);
    if (ext === 'pdf' || ext === 'ai') return await pdfBox(file);
    if (isRaster(file.name)&&file.size<=RASTER_MAX&&typeof createImageBitmap==='function') { const b=await createImageBitmap(file);try{return {px:[b.width,b.height]};}finally{b.close();} }
  } catch (_) { /* fichier illisible : le client saisit la taille */ }
  return null;
}

// Envoi par morceaux de 10 Mo vers le Worker R2 (onBytes reçoit le nombre d'octets envoyés).
const PART = 10 * 1024 * 1024;
async function call(path, init) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(CONFIG.filesUrl + path, { ...init, headers: { Authorization: 'Bearer ' + session?.access_token, ...(init.headers || {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || _t('تعذّر رفع الملف (') + r.status + ')');
  return b;
}
// Envoi avec suivi réel des octets (XHR) ; fetch ne donne aucune progression d'upload.
export function sendWithProgress(method, url, body, headers, onBytes) {
  if (typeof XMLHttpRequest === 'undefined') return fetch(url, { method, body, headers }).then(async r => { const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error || b.message || _t('تعذّر رفع الملف (') + r.status + ')'); onBytes?.(body?.size || 0); return b; });
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    let watchdog;
    const arm = () => { clearTimeout(watchdog); watchdog = setTimeout(() => x.abort(), 180000); };
    x.onloadend = () => clearTimeout(watchdog);
    for (const [k, v] of Object.entries(headers || {})) x.setRequestHeader(k, v);
    x.upload.onprogress = e => { arm(); if (e.lengthComputable) onBytes?.(e.loaded); };
    x.onload = () => { let b = {}; try { b = JSON.parse(x.responseText || '{}'); } catch (_) {}
      if (x.status >= 200 && x.status < 300) { onBytes?.(body?.size || 0); resolve(b); }
      else reject(new Error(b.error || b.message || _t('تعذّر رفع الملف (') + x.status + ')')); };
    x.onerror = () => reject(new Error(_t('انقطع الاتصال أثناء رفع الملف')));
    x.onabort = () => reject(new Error(_t('تم إيقاف رفع الملف')));
    x.ontimeout = () => reject(new Error(_t('انتهت مهلة رفع الملف')));
    arm(); x.send(body);
  });
}
async function putPart(path, blob, onBytes) {
  const { data: { session } } = await sb.auth.getSession();
  return sendWithProgress('PUT', CONFIG.filesUrl + path, blob, { Authorization: 'Bearer ' + session?.access_token }, onBytes);
}
export async function uploadReady(file, orderId, onBytes, extra = {}) {
  const { key, uploadId } = await call('/upload/create', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ order_id: orderId, name: file.name, size: file.size, type: file.type || 'application/octet-stream', ...extra }) });
  const parts = [];
  try {
  for (let n = 1, off = 0; off < file.size; n++, off += PART) {
    const q = new URLSearchParams({ key, uploadId, part: String(n) });
    let tries = 0, p;
    while (true) {
      try { p = await putPart('/upload/part?' + q, file.slice(off, off + PART), b => onBytes?.(Math.min(file.size, off + b))); break; }
      catch (e) { if (++tries >= 3) throw e; await new Promise(r => setTimeout(r, 1500 * tries)); }
    }
    parts.push(p); onBytes?.(Math.min(file.size, off + PART));
  }
  const completed = await call('/upload/complete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, uploadId, parts, ...extra }) });
  if(completed.key !== key || completed.size !== file.size) throw new Error(_t('حجم الملف على الخادم غير مطابق'));
  return key;
  }catch(e){await call('/upload/abort',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({key,uploadId})}).catch(()=>{});throw e;}
}

// Lien de téléchargement d'un fichier R2 (valable pendant la session).
export async function readyFileUrl(key) {
  const { data: { session } } = await sb.auth.getSession();
  return CONFIG.filesUrl + '/file?' + new URLSearchParams({ key, t: session?.access_token || '' });
}
