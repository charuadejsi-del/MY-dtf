// Station de presse : règles d'affichage pures (testées). Aucune lecture ni écriture.
export const STEPS = [
  { id: 'design', t: 'عند المصمّم', icon: 'design', c0: '#8D74E8', c1: '#5E47B0', c2: '#372A70' },
  { id: 'print', t: 'في الطباعة', icon: 'machine', c0: '#E07A2C', c1: '#9C4A11', c2: '#5E2C07' },
  { id: 'collect', t: 'استلم من الطابع', icon: 'download', c0: '#C08A1C', c1: '#85590B', c2: '#523706' },
  { id: 'press', t: 'تحت الضغط', icon: 'heat', c0: '#35A86B', c1: '#1B6E44', c2: '#0F422B' },
  { id: 'finished', t: 'مكتملة اليوم', icon: 'check', c0: '#25A797', c1: '#136B61', c2: '#0A413C' },
];
export const need = o => +o.press_qty_total || 0;
export const got = o => +o.press_qty_done || 0;
export const rest = o => Math.max(0, need(o) - got(o));
export function step(o) {
  if (got(o) === need(o)) return 'finished';
  if (['new', 'in_design'].includes(o.status)) return 'design';
  if (!o.print_ready) return 'print';
  return o.received ? 'press' : 'collect';
}
export const isLate = (o, now = Date.now()) => !!o.promised_at && Date.parse(o.promised_at) < now && step(o) !== 'finished';
export const isSoon = (o, now = Date.now()) => { if (!o.promised_at || step(o) === 'finished') return false; const h = (Date.parse(o.promised_at) - now) / 36e5; return h >= 0 && h <= 24; };
/** Dessin de l'article posé sous la presse. */
export function shape(name) {
  const s = String(name || '').toLowerCase();
  if (/mug|tasse|cup|verre|كوب|ماغ|مق/.test(s)) return 'mug';
  if (/shirt|polo|hood|sweat|maillot|veste|jersey|قميص|تيشرت|تريكو|هودي|سترة/.test(s)) return 'shirt';
  if (/cap|casquet|bob|hat|قبعة|كاسكيط/.test(s)) return 'cap';
  if (/bag|sac|tote|totbag|حقيبة|كيس/.test(s)) return 'bag';
  if (/agenda|book|carnet|cahier|note|دفتر|مفكرة|أجندة/.test(s)) return 'book';
  return 'flat';
}
export const itemRest = i => Math.max(0, (+i.quantity || 0) - (+i.press_done || 0));
/** Quantité préparée pour un article, toujours entre 0 et le reste. */
export const clamp = (i, n) => Math.max(0, Math.min(itemRest(i), Math.floor(+n || 0)));
export const prepared = (o, add) => (o.items || []).reduce((a, i) => a + clamp(i, add[i.id]), 0);
/** Charge utile envoyée au serveur. Ancienne quantité non répartie : seul « tout le reste » est accepté. */
export function payload(o, add, request) {
  if (+o.legacy_unallocated > 0) return { p_order: o.id, p_request: request, p_items: null, p_all: true, p_expected: got(o) };
  const items = (o.items || []).map(i => ({ id: i.id, qty: clamp(i, add[i.id]), expected: i.press_done })).filter(i => i.qty > 0);
  return items.length ? { p_order: o.id, p_request: request, p_items: items, p_all: false, p_expected: null } : null;
}
/** Commande à montrer d'office : à presser, puis à récupérer, puis la suite, par rendez-vous. */
export function firstJob(list) {
  const rank = { press: 0, collect: 1, print: 2, design: 3, finished: 4 }, at = o => Date.parse(o.promised_at) || Infinity;
  return [...list].sort((a, b) => rank[step(a)] - rank[step(b)] || at(a) - at(b) || +a.code - +b.code)[0] || null;
}
export const pieces = n => (n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتان' : n >= 3 && n <= 10 ? `${n} قطع` : `${n} قطعة`);
