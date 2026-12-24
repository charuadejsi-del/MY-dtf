// Commande ouverte : règles d'affichage pures (testées). Aucune lecture réseau, aucune écriture.
import { nest } from './nest.js';

const EXT = name => (String(name || '').split('.').pop() || '').toLowerCase();
const PICTURE = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
/** Chemin d'une vraie image affichable (un PDF, un TIFF ou un PSD ne s'affichent pas tels quels). */
export const picturePath = im => im.thumb_path || (im.storage !== 'r2' && PICTURE.includes(EXT(im.file_name || im.storage_path)) ? im.storage_path : null);
/** Taille inconnue : les fichiers de production sans mesure sont enregistrés 1 × 1 cm. */
export const knownSize = im => +im.width_cm > 0 && +im.height_cm > 0 && !(+im.width_cm <= 1 && +im.height_cm <= 1 && !PICTURE.includes(EXT(im.file_name || im.storage_path)));
export const savedOnPc = im => !!im.r2_deleted_at || im.relay_state === 'done';
export const mega = b => (+b > 0 ? (b / 1048576 < 0.1 ? '0.1' : (b / 1048576).toFixed(1)) : '');

/** Rangées simples : utilisé pour les très grandes quantités (le calcul fin bloquerait la page). */
function rows(items, W, g) {
  const placements = []; let y = 0;
  for (const it of items) {
    const w = +it.width_cm, h = +it.height_cm, per = Math.max(1, Math.floor((W + g + 1e-9) / (w + g)));
    for (let i = 0; i < +it.quantity; i++) placements.push({ id: it.id, x: (i % per) * (w + g), y: y + Math.floor(i / per) * (h + g), w, h, rot: false });
    y += Math.ceil(it.quantity / per) * (h + g);
  }
  return { placements, length: Math.max(0, y - g), width: W, simple: true };
}
/** Toutes les copies de la commande, placées à l'échelle sur le film. */
export function filmLayout(imgs, width = 58, gap = 0.3, rotate = true) {
  const items = imgs.filter(i => knownSize(i) && +i.quantity > 0).map(i => ({ ...i, width_cm: +i.width_cm > width && +i.width_cm <= width + 1 ? width : +i.width_cm }));
  if (!items.length) return null;
  const n = items.reduce((a, i) => a + +i.quantity, 0);
  if (n <= 400) { const r = nest(items, width, gap, rotate); if (!r.error) return r; }
  const widest = Math.max(...items.map(i => i.width_cm));
  return { ...rows(items, Math.max(width, widest), gap), wide: widest > width };
}

// ——— Colis
export const ROAD = [['slip', 'في التحضير'], ['stock', 'أُرسل'], ['truck', 'في الطريق'], ['user', 'عند الموزّع'], ['check', 'سُلّم']];
const STEP = { created: 0, pending: 0, picked: 1, transit: 2, hub: 2, out: 3, attempt: 3, hold: 3, delivered: 4 };
/** Étape du colis (0 à 4). -1 : retourné ou annulé. */
export const roadStep = status => (status === 'returned' || status === 'cancelled' ? -1 : STEP[status] ?? 0);
const TITLE = { created: 'الطرد في التحضير', pending: 'الطرد جاهز للإرسال', picked: 'استلمته الشركة', transit: 'الطرد في الطريق', hub: 'الطرد في المركز', out: 'خرج للتوصيل', attempt: 'محاولة توصيل فاشلة', hold: 'الطرد معلّق', delivered: 'سُلّم الطرد', returned: 'الطرد مرتجع', cancelled: 'أُلغي الطرد' };
export const parcelTitle = status => TITLE[status] || 'لا توجد حالة بعد';
export const parcelBad = status => ['attempt', 'hold', 'returned', 'cancelled'].includes(status);
const RAW = { 'En préparation': 'في التحضير', 'Prêt à expédier': 'جاهز للإرسال', 'Ramassé': 'استلمته الشركة', 'Expédié': 'أُرسل', 'Transfert': 'ينتقل بين المراكز', 'Centre': 'وصل إلى المركز', 'Vers Wilaya': 'في الطريق إلى الولاية', 'Reçu à Wilaya': 'وصل إلى الولاية', 'Prêt pour livreur': 'جاهز للموزّع', 'Sorti en livraison': 'خرج للتوصيل', 'En attente du client': 'ينتظر الزبون', 'Tentative échouée': 'محاولة فاشلة', 'Livré': 'سُلّم للزبون' };
export const rawText = s => RAW[s] || s || '';

/** Journal unique : étapes de la commande et passages du colis, dans l'ordre du temps. */
export function timeline(events, ship) {
  const a = (events || []).map((e, i) => ({ k: 'o' + (e.id ?? i), at: Date.parse(e.created_at), iso: e.created_at, status: e.to_status, actor: e.actor_id, note: e.note && e.note !== 'création' ? e.note : '' }));
  const b = (Array.isArray(ship) ? ship : []).map((e, i) => { const iso = String(e.d || '').replace(' ', 'T'); return { k: 's' + i, at: Date.parse(iso), iso, ship: rawText(e.s), place: e.w || '', reason: e.r || '' }; });
  return [...a, ...b].filter(x => !Number.isNaN(x.at)).map((x, i) => ({ ...x, i })).sort((x, y) => x.at - y.at || x.i - y.i);
}
