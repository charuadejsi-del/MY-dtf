// « تنزيل الطلبية » : toute la commande d'objet dans un dossier du poste (date / client / fichiers), puis effacement immédiat dans R2.
// Programme Windows : dossier MyDTF habituel. Navigateur d'ordinateur : dossier choisi une seule fois. Rien n'est effacé avant vérification.
import { sb, rpc } from './sb.js';
import { svcName } from './store.js';
import { CONFIG } from '../config.js';
import { winName, dayFolder, planOf, writeWeb, sheetRows } from './orderPlan.js';

const bridge = () => (typeof window !== 'undefined' && window.mydtfRelay?.saveOrder ? window.mydtfRelay : null);
export const canFolder = () => !!bridge() || (typeof window !== 'undefined' && !window.mydtfRelay && typeof window.showDirectoryPicker === 'function' && !/Android|iPhone|iPad/i.test(navigator.userAgent));
export const thisHost = async () => { try { return (await bridge()?.status())?.host || ''; } catch (_) { return ''; } };

// ——— Navigateur : dossier choisi une fois, retenu sur ce poste.
const idb = (mode, run) => new Promise((ok, no) => { const q = indexedDB.open('dg-folder', 1); q.onupgradeneeded = () => q.result.createObjectStore('d'); q.onerror = () => no(q.error); q.onsuccess = () => { const t = q.result.transaction('d', mode), r = run(t.objectStore('d')); t.oncomplete = () => { ok(r.result); q.result.close(); }; t.onerror = () => { no(t.error); q.result.close(); }; }; });
async function pickRoot() {
  let h = null; try { h = await idb('readonly', s => s.get('root')); } catch (_) { /* premier passage */ }
  if (h) try { if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted' || (await h.requestPermission({ mode: 'readwrite' })) === 'granted') { await h.getDirectoryHandle(dayFolder(), { create: true }); return h; } } catch (_) { /* dossier déplacé : on le redemande */ }
  try { h = await window.showDirectoryPicker({ id: 'mydtf', mode: 'readwrite', startIn: 'documents' }); } catch (e) { throw Error(e?.name === 'AbortError' ? 'اختر مجلد MyDTF في هذا الحاسوب أولاً' : 'تعذر فتح المجلد، اختر مجلداً آخر'); }
  if (h.name.toLowerCase() !== 'mydtf') h = await h.getDirectoryHandle('MyDTF', { create: true });
  try { await idb('readwrite', s => s.put(h, 'root')); } catch (_) { /* redemandé la prochaine fois */ } return h;
}
/** Écrit tout le dossier, vérifie chaque fichier, le déclare, puis efface les originaux dans R2. */
export async function saveOrder(o, onStep = () => {}) {
  const r = bridge(), client = String(o.client_name || o.ship_name || 'client').trim() || 'client';
  // Le choix du dossier doit suivre directement le clic.
  const root = r ? null : await pickRoot(), host = r ? (await r.status())?.host : 'المتصفح'; if (!host) throw Error('تعذر قراءة اسم الحاسوب');
  const session = async () => { const { data: { session: s } } = await sb.auth.getSession(); if (!s?.access_token) throw Error('أعد الدخول بحسابك'); return s.access_token; }; await session();
  const plan = planOf(o), total = plan.length + 1, saved = []; let step = 0, last = '';
  const paths = plan.filter(f => f.path).map(f => f.path), links = {};
  if (paths.length) { const { data, error } = await sb.storage.from('dtf-images').createSignedUrls(paths, 3600); if (error) throw error; data.forEach(x => { links[x.path] = x.signedUrl; }); }
  let dir = null; if (root) dir = await (await root.getDirectoryHandle(dayFolder(), { create: true })).getDirectoryHandle(winName(client, 100), { create: true });
  const put = async f => {
    onStep(++step, total); const token = f.key ? await session() : '';
    let x; try { x = r ? await r.saveOrder({ client, name: f.name, url: f.url, data: f.data, size: f.size, token, replace: f.replace }) : await writeWeb(dir, f, token); } catch (e) { x = { ok: false, error: e?.message }; }
    if (!x?.ok || (r && !(await r.verify(x.path, x.size)))) throw Error(`لم يكتمل تنزيل ${f.name}، أعد المحاولة. لم يُحذف شيء من السحابة`);
    return x.path || `MyDTF/${dayFolder()}/${winName(client, 100)}/${x.name}`;
  };
  const { orderSheet } = await import('./orderSheet.js');
  last = await put({ name: `MD${o.code} تفاصيل الطلبية.jpg`, data: await orderSheet(o, sheetRows(o, svcName(o.service_id)), (o.mockups || []).map(p => links[p]).filter(Boolean)), replace: true });
  for (const f of plan) { const url = f.key ? CONFIG.filesUrl + '/preview?' + new URLSearchParams({ key: f.key }) : links[f.path]; if (!url) throw Error(`تعذر فتح ${f.name}، أعد المحاولة`); last = await put({ ...f, url }); if (f.key) saved.push({ key: f.key, path: last, size: f.size }); }
  let left = 0;
  if (saved.length) {
    await rpc('dtf_object_files_saved', { p_id: o.id, p_host: host, p_files: saved });
    const token = await session();
    for (const f of saved) { let ok = false; for (let n = 0; n < 3 && !ok; n++) { if (n) await new Promise(z => setTimeout(z, 800)); ok = !!(await fetch(CONFIG.filesUrl + '/file?' + new URLSearchParams({ key: f.key }), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } }).catch(() => null))?.ok; } if (!ok) left++; }
  }
  if (r) r.open(last).catch(() => {});
  return { path: last, count: total, erased: saved.length - left, left };
}
