// Économie de requêtes : un écran caché ou sans interaction depuis IDLE_MS est « au repos ».
// Au repos, les rafraîchissements périodiques s'arrêtent (le temps réel continue) ;
// à la première interaction ou au retour de l'écran, l'événement « mydtfresume » relance une lecture.
import { get } from 'svelte/store';
import { board, machineLive } from './store.js';

export const IDLE_MS = 5 * 60 * 1000;
let last = Date.now(), resting = false;

export function quiet(now = Date.now()) {
  return (typeof document !== 'undefined' && document.hidden) || now - last > IDLE_MS;
}

function touch() {
  last = Date.now();
  if (resting) { resting = false; window.dispatchEvent(new Event('mydtfresume')); }
}

if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, touch, { passive: true, capture: true });
  setInterval(() => { if (!resting && quiet()) resting = true; }, 30000);
}

// Une machine est « en ligne » quand sa dernière lecture PrintExp est fraîche et connectée.
// Sans machine en ligne, les lectures propres aux machines (travaux non liés, etc.) sont inutiles.
const ONLINE = new Set(['printing', 'paused', 'idle', 'error', 'unknown']);
export function machinesOnline(list = get(board)) {
  return (list || []).some(x => x?.active !== false && ONLINE.has(machineLive(x).state));
}

// setInterval qui saute les tours au repos (et, si demandé, quand aucune machine n'est en ligne).
export function every(ms, fn, { machines = false } = {}) {
  const t = setInterval(() => { if (!quiet() && (!machines || machinesOnline())) fn(); }, ms);
  return () => clearInterval(t);
}
