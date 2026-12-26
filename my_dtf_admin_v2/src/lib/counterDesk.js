// Comptoir : un client = un reçu. Règles pures (testées), montants en centimes, aucune lecture ni écriture.
import { ltr, da } from './fmt.js';
import { normCode } from './scanCode.js';
import { normalizeNumericText } from './numericInput.js';
export const cents = v => Math.round((+v || 0) * 100);
export const cash = c => (c % 100 ? ltr((c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })) + ' دج' : da(c / 100));
export const plain = c => String(c / 100);
export const ordersText = n => (n === 1 ? 'طلبية واحدة' : n === 2 ? 'طلبيتان' : n <= 10 ? `${n} طلبيات` : `${n} طلبية`);
/** Complément d'objet : « أخذ طلبيتين ». */
export const ordersObj = n => (n === 2 ? 'طلبيتين' : ordersText(n));
export const rest = o => Math.max(0, cents(o.remaining));
export const isReady = o => o.status === 'ready_pickup';
export const isDebt = o => o.status === 'delivered' && rest(o) > 0;
export const goodsOut = o => (o.items || []).filter(i => i.origin === 'customer' && +i.customer_received > +i.customer_returned);
const dead = o => ['cancelled', 'rejected'].includes(o.status), byCode = (a, b) => +a.code - +b.code;

/** Clients du comptoir (commandes prêtes + anciennes dettes) et groupes MG. Une commande de groupe ne se remet qu'avec son groupe. */
export function desk(list = [], groups = []) {
  const cards = new Map(list.map(o => [o.id, o])), locked = new Set();
  const gs = groups.filter(g => ['submitted', 'delivered'].includes(g.state) && g.orders.some(o => !dead(o))).map(g => {
    if (g.state === 'submitted') g.orders.forEach(o => locked.add(o.id));
    const orders = g.orders.map(o => ({ id: o.id, code: o.code, service: o.service_name || o.service, status: o.status, total: o.total, paid: o.paid, remaining: Math.max(0, +o.total - +o.paid), billed_meters: o.meters, ...cards.get(o.id) }));
    return { key: 'g' + g.id, group: g, name: g.client_name || 'زبون', orders, debts: [], credit: orders.some(o => o.credit_allowed), phone: orders.find(o => o.client_phone)?.client_phone || '', client_id: orders.find(o => o.client_id)?.client_id, code: g.code };
  });
  const by = new Map();
  for (const o of list) {
    if (locked.has(o.id) || !(isReady(o) || isDebt(o))) continue;
    const key = o.client_id || o.client_code || o.id;
    if (!by.has(key)) by.set(key, { key, name: o.client_name || 'زبون', code: o.client_code || '', phone: o.client_phone || '', client_id: o.client_id, credit: !!o.credit_allowed, orders: [], debts: [] });
    by.get(key)[isReady(o) ? 'orders' : 'debts'].push(o);
  }
  const clients = [...by.values()]; clients.forEach(c => { c.orders.sort(byCode); c.debts.sort(byCode); });
  const open = gs.filter(g => g.group.state === 'submitted');
  return { ready: [...open.filter(g => g.group.ready), ...clients.filter(c => c.orders.length)], debts: clients.filter(c => c.debts.length).sort((a, b) => owed(b.debts) - owed(a.debts)), groups: [...open, ...gs.filter(g => g.group.state === 'delivered')], open: open.length, clients };
}
export const owed = l => l.reduce((a, o) => a + rest(o), 0);
export const lines = b => (b ? [...b.orders, ...b.debts] : []);
export const reserved = b => b?.group?.reward_status === 'reserved';
/** Une ligne se coche si elle est prête ou si elle doit encore de l'argent ; dans un groupe, seulement pour la payer. */
export const canPick = (o, b) => !reserved(b) && (b?.group ? ['ready_pickup', 'delivered'].includes(o.status) && rest(o) > 0 : isReady(o) || isDebt(o));

/** Remise : le nouveau total ou le pourcentage, l'un calcule l'autre. Résultat en centimes, au dinar près quand le total est rond. NaN si impossible. */
export function discountOf(due, { total = null, pct = null } = {}) {
  if (total === null && pct === null) return 0;
  let off = NaN;
  if (total !== null) off = Number.isSafeInteger(total) ? due - total : NaN;
  else if (Number.isFinite(pct) && pct >= 0) { const unit = due % 100 ? 1 : 100; off = Math.round(due * pct / 100 / unit) * unit; }
  return Number.isSafeInteger(off) && off >= 0 && (off === 0 || off < due) ? off : NaN;
}
/** Répartit la remise entre les commandes, en proportion de leur reste. Aucune ne tombe à zéro ; la somme est exacte. */
export function splitDiscount(list, off) {
  const due = owed(list), rows = list.filter(o => rest(o) > 0);
  if (!(off > 0) || !(off < due)) return {};
  for (const unit of rows.every(o => rest(o) % 100 === 0) && off % 100 === 0 ? [100, 1] : [1]) {
    const cut = rows.map(o => Math.min(rest(o) - unit, Math.floor(rest(o) * off / due / unit) * unit)); let left = off - cut.reduce((a, x) => a + x, 0);
    for (let i = 0; i < rows.length && left > 0; i++) { const add = Math.min(left, rest(rows[i]) - unit - cut[i]); if (add > 0) { cut[i] += add; left -= add; } }
    if (!left && cut.every(x => x >= 0)) return Object.fromEntries(rows.map((o, i) => [o.id, cut[i]]).filter(x => x[1] > 0));
  }
  return {};
}
/** Ce que fera le grand bouton. amount et off (remise) en centimes. */
export function plan(b, on = {}, amount = null, take = true, off = 0) {
  const all = lines(b), picked = all.filter(o => on[o.id] && canPick(o, b)), full = owed(picked), cut = splitDiscount(picked, off), due = full - (off > 0 && Object.keys(cut).length ? off : 0), need = o => rest(o) - (cut[o.id] || 0), pay = amount === null ? due : amount, left = {}; let money = pay;
  const parts = [];
  for (const o of picked) { const p = Math.min(need(o), Math.max(0, money || 0)); left[o.id] = need(o) - p; if (p > 0) parts.push({ id: o.id, code: o.code, cents: p }); money -= p; }
  const after = o => (o.id in left ? left[o.id] : rest(o)), badOff = Number.isNaN(off), bad = badOff || !Number.isSafeInteger(pay) || pay < 0 || pay > due;
  let give = [], held = [], group = null;
  if (b?.group) { if (take && !bad && b.group.ready && (b.credit || all.every(o => !after(o)))) { group = b.group.id; give = all.filter(o => !dead(o)); } }
  else { const r = picked.filter(isReady); held = r.filter(o => after(o) > 0 && !b?.credit); if (take && !bad) give = r.filter(o => !held.includes(o)); }
  return { picked, full, off: full - due, cut, badOff, due, pay, parts, bad, give, held, group, debt: give.reduce((a, o) => a + after(o), 0), goods: give.flatMap(goodsOut), left: Math.max(0, due - pay) };
}
/** Texte du grand bouton, et s'il est utilisable. */
export function action(p, { method = 'cash', received = null, drawer = true } = {}) {
  const orders = p.give.length === 1 ? 'الطلبية' : p.give.length === 2 ? 'الطلبيتين' : 'الطلبيات';
  if (p.badOff) return { ok: false, t: 'صحّح التخفيض' };
  if (p.bad) return { ok: false, t: Number.isSafeInteger(p.pay) && p.pay > p.due ? 'المبلغ أكبر من المطلوب' : 'اكتب مبلغاً صحيحاً' };
  if (!p.picked.length && !p.group) return { ok: false, t: 'اختر طلبية واحدة على الأقل' };
  if (!p.parts.length) return p.give.length ? { ok: true, t: p.debt ? `سلّم ${orders} بدون دفع، ويبقى دَين` : `سلّم ${orders}` } : { ok: false, t: p.held.length ? 'اكتب المبلغ الذي دفعه' : 'لا يوجد شيء لتسجيله' };
  if (method === 'cash' && !drawer) return { ok: false, t: 'افتح الصندوق أولاً' };
  if (method === 'cash' && received !== null && !(received >= p.pay)) return { ok: false, t: 'المبلغ المستلم غير كافٍ' };
  return { ok: true, t: !p.give.length ? `سجّل ${cash(p.pay)}` : p.debt ? `سجّل ${cash(p.pay)} وسلّم، والباقي دَين` : `سجّل الدفع وسلّم ${orders}` };
}
export const NOTES = [2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
/** Quels billets rendre : « 200 + 2×20 ». */
export function giveBack(c) { let v = Math.floor(c / 100); const r = []; for (const n of NOTES) { const k = Math.floor(v / n); if (k) { r.push(k > 1 ? `${k}×${n}` : String(n)); v -= k * n; } } return r.join(' + '); }

/** Ce que veut dire la saisie : boîte, groupe, commande, ou simple recherche. */
export function intent(raw) {
  const s = normalizeNumericText(raw).trim(), up = s.toUpperCase();
  if (!s) return { kind: 'none' };
  if (/^(DGBOX:|[RG]:?[0-9]+$)/.test(up)) return { kind: 'box' };
  if (/^MG[0-9]{1,18}$/.test(up)) return { kind: 'group', code: up };
  const code = normCode(s), words = /[a-z\u0600-\u06ff]{2,}/i.test(s.replace(/^md/i, ''));
  return code && (code.length >= 8 || !words) ? { kind: 'order', code } : { kind: 'search' };
}
export function matches(b, text) {
  const s = normalizeNumericText(text).trim().toLowerCase(); if (!s) return true;
  return [b.name, b.code, b.phone, ...lines(b).flatMap(o => ['MD' + o.code, o.pickup_code])].some(x => String(x || '').toLowerCase().includes(s));
}
