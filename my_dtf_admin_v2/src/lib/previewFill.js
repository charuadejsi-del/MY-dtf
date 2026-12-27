// Aperçus manquants des commandes, faits par le PC de l'atelier qui garde les fichiers (ou depuis le nuage).
// Un seul fichier à la fois, seulement quand la machine de ce PC n'imprime pas.
import { sb, rpc } from './sb.js';
import { CONFIG } from '../config.js';
import { sessionWork, sameSessionWork } from './sessionWork.js';
import { fileToImage } from './fileImage.js';
export const PC_MAX = 140 * 1024 * 1024, CLOUD_MAX = 60 * 1024 * 1024;
const KEY = 'mydtf.preview.tries.v1', TRIES = 2;
/** Fichiers à faire maintenant : lisibles, pas trop gros, pas déjà essayés deux fois. */
export const fillable = (rows, tries = {}) => (rows || []).filter(x => (tries[x.id] || 0) < TRIES && ((x.pc_path && +x.file_size <= PC_MAX) || (x.key && +x.file_size <= CLOUD_MAX)));
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; } };
const mark = (id, n) => { try { const t = read(); if (n) t[id] = n; else delete t[id]; localStorage.setItem(KEY, JSON.stringify(t)); } catch (_) {} };
const wait = ms => new Promise(r => setTimeout(r, ms));
let busy = false;

async function bytes(r, x, token) {
  if (x.pc_path && +x.file_size <= PC_MAX) { const b = await r.read(x.pc_path, +x.file_size); if (b) return new Uint8Array(b); }
  if (!x.key || +x.file_size > CLOUD_MAX) return null;
  const res = await fetch(CONFIG.filesUrl + '/preview?' + new URLSearchParams({ key: x.key }), { headers: { Authorization: 'Bearer ' + token } });
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
}
export async function fillOnce(r) {
  const owner = sessionWork(['admin', 'manager', 'printer']); if (!owner || busy) return 0; busy = true; let done = 0;
  try {
    const host = (await r.status())?.host; if (!host) return 0;
    for (let n = 0; n < 200; n++) {
      // Liste relue à chaque fichier : le serveur la rend vide dès que la machine de ce PC imprime.
      const x = fillable(await rpc('dtf_preview_missing', { p_host: host }), read())[0];
      if (!x || !sameSessionWork(owner)) break;
      const { data: { session } } = await sb.auth.getSession(); if (!session?.access_token) break;
      // Compté avant l'essai : un fichier qui ferait tomber la page n'est pas repris sans fin.
      mark(x.id, (read()[x.id] || 0) + 1);
      try {
        const data = await bytes(r, x, session.access_token); if (!data) continue;
        const blob = await fileToImage(data, x), path = `${session.user.id}/pdf-preview/${x.id}-${Date.now()}.webp`;
        const { error } = await sb.storage.from('dtf-images').upload(path, blob, { contentType: 'image/webp' }); if (error) throw error;
        await rpc('dtf_preview_save', { p_image: x.id, p_path: path }); mark(x.id, 0); done++;
      } catch (_) {}
      await wait(4000);
    }
  } catch (_) {} finally { busy = false; }
  return done;
}
export function startPreviewFill(r) {
  if (!r?.read) return;
  setTimeout(() => fillOnce(r), 60000); setInterval(() => fillOnce(r), 5 * 60000);
}
