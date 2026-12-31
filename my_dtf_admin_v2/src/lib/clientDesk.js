// Page clients : règles pures (testées), aucune lecture ni écriture. Montants en centimes.
import { cents } from './counterDesk.js';
const owing = o => ['delivered', 'cancelled'].includes(o.status) && cents(o.due) > 0;
/** Aperçu d'un règlement de dette : le serveur paie les commandes les plus anciennes d'abord. null si l'aperçu ne peut pas être exact. */
export function debtSplit(orders = [], debt, pay) {
  const l = orders.filter(owing).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  if (!l.length || l.reduce((a, o) => a + cents(o.due), 0) !== debt) return null;
  let left = Number.isSafeInteger(pay) ? Math.max(0, pay) : 0;
  return l.map(o => { const d = cents(o.due), p = Math.min(d, left); left -= p; return { id: o.id, code: o.code, due: d, pay: p, rest: d - p }; });
}
/** Six derniers mois de paiements. */
export function months(payments = [], now = new Date()) {
  const out = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); out.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: d.toLocaleDateString('ar-DZ', { month: 'short' }), amount: 0 }); }
  for (const p of payments) { const b = out.find(x => x.key === String(p.at).slice(0, 7)); if (b) b.amount += Number(p.amount) || 0; }
  return out;
}
export function ago(t, now = Date.now()) { if (!t) return 'لم يظهر بعد'; const m = Math.floor((now - new Date(t)) / 60000); if (m < 1) return 'الآن'; if (m < 60) return 'منذ ' + m + ' د'; const h = Math.floor(m / 60); if (h < 24) return 'منذ ' + h + ' سا'; const d = Math.floor(h / 24); return d === 1 ? 'أمس' : 'منذ ' + d + ' أيام'; }
export const PF = { online: s => !!s?.online, gmail_on: s => !!(s?.gmail && s.activated), gmail_off: s => !!(s?.gmail && !s.activated) };
export const SORTS = [['debt', 'الدَّين'], ['spent', 'المشتريات'], ['orders', 'الطلبيات'], ['name', 'الاسم']];
export function pickClients(clients = [], { filter = 'all', sort = 'debt', trusted = [], status = {} } = {}) {
  const ok = c => filter === 'all' || (filter === 'debt' ? +c.debt > 0 : filter === 'star' ? trusted.includes(c.id) : PF[filter](status[c.id]));
  return clients.filter(ok).sort((a, b) => (sort === 'spent' ? b.spent - a.spent : sort === 'orders' ? b.orders - a.orders : sort === 'name' ? String(a.name).localeCompare(b.name) : b.debt - a.debt));
}
/** Niveau d'un réservoir, en %. */
export const level = (part, whole, min = 4, max = 86) => (part > 0 && whole > 0 ? Math.min(max, 14 + (max - 14) * Math.min(1, part / whole)) : min);
/** Boîte de retrait : ce que fera la confirmation (le serveur ne compte jamais plus que le montant déclaré). */
export function boxCheck(declared, typed) {
  const d = cents(declared), raw = parseFloat(String(typed ?? '').replace(',', '.').replace(/\s/g, '')), g = Math.min(d, Math.max(0, cents(Number.isFinite(raw) ? raw : 0)));
  return { got: g, miss: d - g, ok: d - g <= 0, pct: d ? 100 * g / d : 0 };
}
