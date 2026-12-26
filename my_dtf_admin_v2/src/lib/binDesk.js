// Page des boîtes : règles pures (testées), aucune lecture ni écriture.
export const letter = b => (b.color === 'red' ? 'R' : 'G');
export const code = b => letter(b) + b.number;
/** Jours entiers passés dans la boîte. */
export const ageDays = (at, now = Date.now()) => { const t = Date.parse(at); return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86400000)) : 0; };
/** Niveau du liquide d'une boîte occupée (%) : il monte avec les jours et atteint le bord au délai d'alerte. */
export const binLevel = (days, alert = 7) => Math.min(100, 30 + Math.round(70 * Math.max(0, days) / Math.max(1, alert)));
/** Part du délai d'alerte écoulée (%), pour la jauge et l'anneau. */
export const agePct = (days, alert = 7) => Math.min(100, Math.max(6, Math.round(100 * Math.max(0, days) / Math.max(1, alert))));
/** Première boîte libre d'une couleur (plus petit numéro). */
export const nextFree = (rows = [], color) => rows.filter(b => b.color === color && !b.assignment_id).sort((a, b) => a.number - b.number)[0] || null;
/** « R21 », « g:5 », « DGBOX:R:21 » : un code de boîte, pas une recherche. */
export const isBinCode = s => /^(dgbox:)?[rg]:?\d{1,4}$/i.test(String(s || '').trim());
/** Rangées d'étagère. */
export const shelves = (list = [], per = 20) => { const s = list.slice().sort((a, b) => a.number - b.number), out = []; for (let i = 0; i < s.length; i += per) out.push(s.slice(i, i + per)); return out; };
const d = n => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? n + ' أيام' : n + ' يوماً');
export const sinceText = n => (n <= 0 ? 'اليوم' : 'منذ ' + (n === 1 ? 'يوم' : d(n)));
/** Ce qu'il reste avant l'alerte (boîtes vertes seulement). */
export function leftText(b, days, alert = 7) {
  if (b.color === 'red') return 'في الاستقبال';
  const r = alert - days;
  return r > 0 ? 'باقي ' + d(r) + ' قبل التنبيه' : r === 0 ? 'بلغ مدة التنبيه اليوم' : 'تجاوز المدة بـ' + d(-r);
}
export const lateTitle = (n, alert = 7) => (n === 1 ? 'صندوق تجاوز ' : n === 2 ? 'صندوقان تجاوزا ' : n <= 10 ? n + ' صناديق تجاوزت ' : n + ' صندوقاً تجاوز ') + d(alert);
