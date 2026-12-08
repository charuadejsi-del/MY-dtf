// Relais des fichiers prêts (programme Windows uniquement : window.mydtfRelay).
// Toutes les minutes : réserve jusqu'à 5 fichiers en attente dans R2, les fait télécharger dans le dossier
// « Commandes » de ce PC sous le nom « MD125 … », marque le fichier comme arrivé, puis le supprime de R2.
// Une fois par heure : efface du PC les fichiers des commandes livrées depuis plus de N jours (réglable).
import { sb } from './sb.js';
import { CONFIG } from '../config.js';
import { readyFileUrl, printName } from './files.js';
let started = false, busy = false, lastClean = 0;

async function tick(r) {
  if (busy) return; busy = true;
  try {
    const st = await r.status();
    if (!st?.enabled) return;
    const { data: list, error } = await sb.rpc('dtf_relay_claim', { p_host: st.host });
    if (error) return;
    const { data: { session } } = await sb.auth.getSession();
    for (const f of list || []) {
      const name = printName({ code: f.code, client_name: f.client }, { file_name: f.file_name, storage_path: f.key });
      const res = await r.download(await readyFileUrl(f.key), name, f.client, f.size||0);
      if (!res?.ok || (f.size && res.size !== f.size)) continue;
      const { error: e2 } = await sb.rpc('dtf_relay_done', { p_image: f.id, p_path: res.path, p_host: st.host });
      if (e2) continue;
      await fetch(CONFIG.filesUrl + '/file?' + new URLSearchParams({ key: f.key }), { method: 'DELETE', headers: { Authorization: 'Bearer ' + (session?.access_token || '') } }).catch(() => {});
    }
    if (st.keepDays > 0 && Date.now() - lastClean > 3600e3) {
      lastClean = Date.now();
      const { data: old } = await sb.rpc('dtf_relay_expired', { p_host: st.host, p_days: st.keepDays });
      const ids = [];
      for (const x of old || []) if (await r.remove(x.path)) ids.push(x.id);
      if (ids.length) await sb.rpc('dtf_relay_local_deleted', { p_ids: ids });
    }
  } catch (_) { /* réseau coupé : on réessaie à la minute suivante */ }
  finally { busy = false; }
}

export function startFileRelay() {
  const r = typeof window !== 'undefined' && window.mydtfRelay;
  if (!r || started) return;
  started = true;
  setTimeout(() => tick(r), 5000);
  setInterval(() => tick(r), 60000);
}
