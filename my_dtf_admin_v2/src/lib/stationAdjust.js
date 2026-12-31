// Correction des copies et du métrage au poste : calculs purs (testés). Le prix vient toujours du serveur.
import { filmLayout, knownSize } from './orderView.js';
export const filmCfg = s => [+s?.film_width_cm || 58, +s?.gap_cm || .3, s?.allow_rotation !== false];
export const r3 = v => Math.round(v * 1000) / 1000;
/** Métrage après changement de copies. Garde l'écart déjà corrigé à la main (mesure PrintExp différente du calcul). */
export function lengthAfter(imgs, copies, billed, cfg) {
  const next = imgs.map(x => ({ ...x, quantity: copies[x.id] ?? x.quantity }));
  if (!imgs.length || !imgs.every(knownSize)) {
    const a = imgs.reduce((s, x) => s + +x.quantity, 0), b = next.reduce((s, x) => s + +x.quantity, 0);
    return imgs.length === 1 && billed > 0 && a > 0 ? r3(billed * b / a) : r3(+billed || 0);
  }
  const was = (filmLayout(imgs, ...cfg)?.length || 0) / 100, now = (filmLayout(next, ...cfg)?.length || 0) / 100;
  if (!(was > 0) || !(billed > 0) || Math.abs(was - billed) < .02) return r3(now);
  return r3(billed * now / was);
}
export const changedCopies = (imgs, copies) => imgs.filter(x => copies[x.id] != null && +copies[x.id] !== +x.quantity).map(x => ({ id: x.id, q: +copies[x.id] }));
