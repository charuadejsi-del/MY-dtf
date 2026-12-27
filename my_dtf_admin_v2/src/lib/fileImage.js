// Aperçu WebP de n'importe quel fichier client : PDF / AI compatible PDF, TIF, image ordinaire.
const SIDE = 2000;
export const extOf = im => (/\.([a-z0-9]+)$/i.exec(im?.file_name || im?.storage_path || im?.pc_path || '')?.[1] || '').toLowerCase();
const webp = c => new Promise((ok, no) => c.toBlob(b => { c.width = c.height = 0; b ? ok(b) : no(Error('تعذر رسم الملف')); }, 'image/webp', .86));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/** Réduit des pixels RGBA par moyenne de blocs (jamais de canvas géant). */
export function shrink(src, w, h, side = SIDE) {
  const k = Math.max(1, Math.max(w, h) / side), nw = Math.max(1, Math.round(w / k)), nh = Math.max(1, Math.round(h / k)), out = new Uint8ClampedArray(nw * nh * 4);
  const step = Math.max(1, Math.floor(k / 3));
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const x0 = Math.floor(x * w / nw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / nw)), y0 = Math.floor(y * h / nh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / nh));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let j = y0; j < y1; j += step) for (let i = x0; i < x1; i += step) { const p = (j * w + i) * 4, al = src[p + 3]; r += src[p] * al; g += src[p + 1] * al; b += src[p + 2] * al; a += al; n++; }
    const q = (y * nw + x) * 4; if (a) { out[q] = r / a; out[q + 1] = g / a; out[q + 2] = b / a; out[q + 3] = a / n; }
  }
  return { data: out, w: nw, h: nh };
}
async function tiff(data) {
  const U = (await import('utif2')).default, ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), pages = U.decode(ab);
  // La plus grande image du fichier (les autres sont des vignettes) ; au-delà de 90 Mpx la mémoire d'un poste ne suffit pas.
  const size = i => (i.t256?.[0] || 0) * (i.t257?.[0] || 0), p = pages.reduce((a, b) => (size(b) > size(a) ? b : a), pages[0]);
  if (!p || !size(p) || size(p) > 90e6) throw Error('ملف TIF كبير جداً للمعاينة');
  U.decodeImage(ab, p); const s = shrink(U.toRGBA8(p), p.width, p.height), c = canvas(s.w, s.h);
  c.getContext('2d').putImageData(new ImageData(s.data, s.w, s.h), 0, 0); return webp(c);
}
async function raster(data) {
  const bmp = await createImageBitmap(new Blob([data])), k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height)), c = canvas(bmp.width * k, bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); return webp(c);
}
export async function fileToImage(data, im) {
  const ext = extOf(im);
  if (ext === 'pdf' || ext === 'ai') return (await (await import('./pdfImage.js')).pdfToImage(data, im)).blob;
  if (ext === 'tif' || ext === 'tiff') return tiff(data);
  return raster(data);
}
