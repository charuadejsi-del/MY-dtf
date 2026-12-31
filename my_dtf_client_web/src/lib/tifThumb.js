// Miniature d'un TIF sur l'appareil du client (la plus grande image du fichier).
/** Réduit des pixels RGBA par moyenne de blocs (jamais de canvas géant). */
export function shrink(src, w, h, side = 1600) {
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
export async function tifThumb(file) {
  const U = (await import('utif2')).default, ab = await file.arrayBuffer(), pages = U.decode(ab);
  const size = i => (i.t256?.[0] || 0) * (i.t257?.[0] || 0), p = pages.reduce((a, b) => (size(b) > size(a) ? b : a), pages[0]);
  if (!p || !size(p) || size(p) > 40e6) return null; // mémoire d'un téléphone
  U.decodeImage(ab, p); const s = shrink(U.toRGBA8(p), p.width, p.height), c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
  c.getContext('2d').putImageData(new ImageData(s.data, s.w, s.h), 0, 0);
  return new Promise(r => c.toBlob(r, 'image/webp', .84));
}
