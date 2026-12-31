// Impression en direct : ce que l'écran a le droit de montrer. Fonctions pures (testées), aucune lecture réseau.
// La position vient toujours d'un relevé de la machine ; sans relevé, le film s'arrête à la dernière position connue.
import { jobCode } from './stationStage.js';
import { filmLayout } from './orderView.js';

export const DONE_PCT = 95; // même seuil que le lecteur de la machine
export const KEEP_MIN = 30; // un relevé plus ancien n'est plus « en direct »
export const LIVE_LABEL = { printing: 'تطبع الآن', paused: 'متوقفة مؤقتاً', preparing: 'في التحضير', lost: 'لا توجد قراءة', stopped: 'توقفت', done: 'اكتملت' };
const n = v => v == null || v === '' || !Number.isFinite(+v) ? null : +v;
const share = (p, done, all) => p != null ? Math.min(100, Math.max(0, p)) : done != null && all > 0 ? Math.min(100, Math.max(0, 100 * done / all)) : null;

/** state : printing, paused, preparing, lost (plus de relevé), stopped (arrêtée avant la fin), done. null : rien à montrer. */
export function liveJob({ stage, live, orders = [], now = Date.now() }) {
  if (['printing', 'paused', 'preparing'].includes(stage?.mode)) {
    const printed = n(stage.printed), planned = n(stage.planned);
    const speed = n(live?.speed_m_h), remaining = n(stage.remaining) ?? (speed > 0 && planned != null && printed != null ? Math.max(0, planned - printed) / speed * 3600 : null);
    return { state: stage.mode, order: stage.order, code: stage.code, job: stage.job, lost: !!stage.lost, pct: share(n(stage.pct), printed, planned), printed, planned, remaining, speed, at: live?.read_at || null };
  }
  if (!live?.last_job_name) return null;
  const age = (now - Date.parse(live.last_job_read_at)) / 60000;
  if (!(age <= KEEP_MIN)) return null;
  // Travail interrompu : seulement si son nom désigne une commande encore en cours d'impression.
  const code = jobCode(live.last_job_name), order = code == null ? null : orders.find(o => +o.code === code && o.status === 'printing') || null;
  if (!order) return null;
  const printed = n(live.last_job_printed_m), planned = n(live.last_job_planned_m), pct = share(n(live.last_job_progress), printed, planned);
  const state = pct != null && pct >= DONE_PCT ? 'done' : live.state === 'idle' ? 'stopped' : 'lost';
  return { state, order, code, job: live.last_job_name, lost: false, pct: state === 'done' ? 100 : pct, printed, planned, remaining: null, speed: null, at: live.last_job_read_at };
}

const plain = s => String(s || '').normalize('NFC').toLowerCase().replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** Fichiers de la commande que ce travail imprime : le fichier nommé, ou toute la commande quand la longueur le prouve. */
export function jobFiles(job, imgs = [], planned = null, cfg = []) {
  if (!imgs.length) return { imgs: [], film: null, near: false };
  const name = plain(job), hits = imgs.filter(i => { const k = plain(i.file_name || i.storage_path?.split('/').pop()); return k.length > 1 && name.includes(k); });
  const long = Math.max(0, ...hits.map(i => plain(i.file_name).length)), named = hits.filter(i => plain(i.file_name).length === long);
  const one = imgs.length === 1 ? imgs : named.length === 1 ? named : null;
  const gap = f => (f && planned > 0 ? Math.abs(f.length / 100 / planned - 1) : null);
  const list = [one, imgs.length > 1 ? imgs : null].filter(Boolean).map(l => { const film = filmLayout(l, ...cfg); return { imgs: l, film, gap: gap(film) }; });
  if (planned > 0) list.sort((a, b) => (a.gap ?? 9) - (b.gap ?? 9)); // tri stable : le fichier nommé d'abord à égalité
  const best = list[0], near = best.gap != null && best.gap <= .15;
  // Plusieurs fichiers, aucun reconnu ni par le nom ni par la longueur : pas d'image.
  if (!one && !near) return { imgs: [], film: null, near: false };
  if (one && !near) { const film = filmLayout(one, ...cfg); return { imgs: one, film, near: planned > 0 && film ? false : !!film }; }
  return { imgs: best.imgs, film: best.film, near };
}

/** Pièces entièrement sorties de la tête : le bas de l'image s'imprime en premier. */
export function piecesOut(film, pct) {
  if (!film?.placements?.length || pct == null) return null;
  const edge = film.length * (1 - pct / 100) - .05;
  return { out: film.placements.filter(p => p.y >= edge).length, all: film.placements.length };
}
