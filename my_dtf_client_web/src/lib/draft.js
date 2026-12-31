// Commande en préparation, gardée dans ce navigateur : le client quitte la page et la retrouve au même endroit.
import { writable } from 'svelte/store';
export const draftInfo = writable(null);
const BIG = 400 * 1024 * 1024; // au-delà, le fichier est redemandé au retour
const open = () => new Promise((ok, no) => { const r = indexedDB.open('dg-draft', 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta'); r.result.createObjectStore('files'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function run(mode, work) {
  const db = await open();
  try { return await new Promise((ok, no) => { const t = db.transaction(['meta', 'files'], mode); let out; work(t.objectStore('meta'), t.objectStore('files'), v => (out = v)); t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error); }); }
  finally { db.close(); }
}
const range = uid => IDBKeyRange.bound(uid + ':', uid + ':\uffff');
const infoOf = m => m && { count: m.count, total: m.total, kind: m.kind, sent: !!m.request };
let chain = Promise.resolve();
const queue = f => (chain = chain.then(f, f));

/** files : [{ id, file }] ; chaque fichier n'est écrit qu'une fois. */
export const saveDraft = (uid, meta, files) => queue(async () => {
  const keep = new Set(files.map(x => uid + ':' + x.id));
  await run('readwrite', (m, f) => {
    m.put(meta, uid);
    f.getAllKeys(range(uid)).onsuccess = e => {
      const had = new Set(e.target.result); for (const k of had) if (!keep.has(k)) f.delete(k);
    };
  });
  const had = new Set(await run('readonly', (m, f, out) => { f.getAllKeys(range(uid)).onsuccess = e => out(e.target.result); }));
  for (const x of files) {
    const k = uid + ':' + x.id; if (had.has(k) || !x.file || x.file.size > BIG) continue;
    try { await run('readwrite', (m, f) => { f.put(x.file, k); }); } catch (_) { /* plus de place : ce fichier sera redemandé */ }
  }
  draftInfo.set(infoOf(meta));
}).catch(() => {});
export async function readDraft(uid) {
  try {
    await chain.catch(() => {});
    return await run('readonly', (m, f, out) => {
      const r = { meta: null, files: new Map() }; out(r);
      m.get(uid).onsuccess = e => (r.meta = e.target.result || null);
      f.openCursor(range(uid)).onsuccess = e => { const c = e.target.result; if (c) { r.files.set(String(c.key).slice(uid.length + 1), c.value); c.continue(); } };
    });
  } catch (_) { return { meta: null, files: new Map() }; }
}
export const dropDraft = uid => queue(async () => { draftInfo.set(null); await run('readwrite', (m, f) => { m.delete(uid); f.delete(range(uid)); }); }).catch(() => {});
export async function loadDraftInfo(uid) { try { const m = uid && await run('readonly', (m, f, out) => { m.get(uid).onsuccess = e => out(e.target.result); }); draftInfo.set(infoOf(m) || null); } catch (_) { draftInfo.set(null); } }
