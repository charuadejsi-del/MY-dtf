// État partagé par les pages : service choisi, fichiers déposés n'importe où, impression en cours.
import { writable } from 'svelte/store';
export const service = writable('dtf');
export const incoming = writable(null); // { files, kind }
export const printing = writable(null); // { id, pct }
/** Le navigateur dessine le verre bombé (filtre SVG derrière l'élément) : Chromium seulement. */
export const lens = typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent) && !/Mobile|Android/.test(navigator.userAgent);
export const go = h => { location.hash = h; };
