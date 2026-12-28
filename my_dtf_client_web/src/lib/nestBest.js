// Meilleur rangement entre les deux sens de départ ; à longueur égale, celui qui montre les images droites à l'écran.
import { nest } from './nest.js';
/** rot : l'image est tournée par rapport à la largeur du film. */
export function nestBest(items, W, g, rotation, flat) {
  const a = nest(items, W, g, rotation);
  if (a.error || !rotation) return a;
  const n = nest(items.map(x => ({ ...x, width_cm: x.height_cm, height_cm: x.width_cm })), W, g, true), b = { ...n, placements: n.placements.map(p => ({ ...p, rot: !p.rot })) };
  const length = Math.min(a.length, b.length), same = Math.abs(a.length - b.length) < .05;
  return { ...(same ? (flat ? b : a) : a.length < b.length ? a : b), length };
}
