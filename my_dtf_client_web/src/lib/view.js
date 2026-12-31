// Taille de l'écran → échelle de toute l'interface. « wide » : ordinateur (banc d'impression à plat) ; sinon : téléphone.
import { readable } from 'svelte/store';
const clamp = (a, v, b) => Math.max(a, Math.min(b, v));

export function measure(w, h) {
  const wide = w >= 900 && w / h >= 1.2;
  return wide ? { w, h, wide, s: clamp(.78, Math.min(w / 1760, h / 900), 1.6), c: h / 900 }
    : { w, h, wide, s: clamp(.86, Math.min(w / 390, h / 700), 1.45), c: Math.max(w / 390, h / 844) };
}

let last = null;
function read() {
  const w = innerWidth; let h = innerHeight;
  // Le clavier du téléphone réduit la hauteur : la page ne doit pas changer d'échelle pendant la saisie.
  if (last && last.w === w && h < last.h && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) h = last.h;
  last = measure(w, h);
  const root = document.documentElement;
  root.style.fontSize = 16 * last.s + 'px'; root.dataset.view = last.wide ? 'wide' : 'tall';
  return last;
}
export const view = readable(typeof window === 'undefined' ? measure(1760, 900) : read(), set => {
  const f = () => set(read()); addEventListener('resize', f); return () => removeEventListener('resize', f);
});

/** Matrice CSS qui pose un rectangle w × h sur quatre coins (film vu en perspective). */
export function quad(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, d = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / d, k = (dx1 * sy - sx * dy1) / d;
  const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map(v => +v.toFixed(8)).join(',')})`;
}
