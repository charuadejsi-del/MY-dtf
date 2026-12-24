import test from 'node:test'; import assert from 'node:assert/strict';
import { parcels, group, needsAction, inFilter, matches, money, paySplit, timeline, reasonText, triesText, parcelsText, STEP } from '../src/lib/yalidineDesk.js';
const o = (code, track, status, codv, x = {}) => ({ id: 'o' + code, code, tracking_number: track, ship_status: status, ship_cod: codv, ship_name: 'زبون ' + track, ship_commune: 'بلدية', shipped_at: '2026-12-2' + (code % 9) + 'T10:00:00Z', ...x });
test('un colis par numéro de suivi, commandes triées', () => {
  const l = parcels([o(112, 'A', 'out', 1000), o(110, 'A', 'out', 500), o(96, 'B', 'paid', 9200, { ship_paid_at: '2026-12-24T14:51:00Z' }), o(1, null, 'out', 5)]);
  assert.equal(l.length, 2); const a = l.find(p => p.track === 'A'); assert.deepEqual(a.orders.map(x => x.code), [110, 112]); assert.equal(a.total, 1500); assert.equal(group(a), 'transit'); assert.equal(group(l.find(p => p.track === 'B')), 'paid');
});
test('état du colis = commande la moins avancée ; livré sans rien à encaisser', () => {
  const mix = parcels([o(1, 'A', 'paid', 300, { ship_paid_at: '2026-12-24T10:00:00Z' }), o(2, 'A', 'delivered', 700)])[0];
  assert.equal(mix.status, 'delivered'); assert.equal(mix.wait, 700); assert.equal(group(mix), 'ready');
  const debt = parcels([o(1, 'C', 'delivered', 0, { ship_credit: true }), o(2, 'C', 'delivered', 0, { ship_credit: true })])[0];
  assert.equal(group(debt), 'nocod'); assert.equal(debt.credit, true); assert.equal(inFilter(debt, 'ready'), false);
  const done = parcels([o(1, 'D', 'paid', 300, { ship_paid_at: 'x' }), o(2, 'D', 'delivered', 0)])[0]; assert.equal(group(done), 'paid');
  assert.equal(parcels([o(1, 'E', 'bizarre', 5)])[0].status, 'unknown');
});
test('filtres, intervention, recherche, argent', () => {
  const l = parcels([o(1, 'yal-AB', 'attempt', 100, { ship_attempts: 2, ship_reason: 'Client ne répond pas' }), o(2, 'yal-CD', 'delivered', 900), o(3, 'yal-EF', 'returned', 50), o(4, 'yal-GH', 'paid', 40)]);
  const a = l.find(p => p.track === 'yal-AB'); assert.ok(needsAction(a)); assert.equal(a.tries, 2); assert.ok(inFilter(a, 'act')); assert.ok(inFilter(a, 'transit')); assert.ok(inFilter(a, 'all'));
  assert.equal(money(l, 'transit'), 100); assert.equal(money(l, 'ready'), 900); assert.equal(money(l, 'paid'), 40);
  assert.ok(matches(a, 'yal-ab')); assert.ok(matches(a, 'MD1')); assert.ok(matches(a, '#1')); assert.ok(!matches(a, 'zzz')); assert.ok(matches(a, ''));
});
test('répartition du montant reçu', () => {
  const p = parcels([o(1, 'A', 'delivered', 3000), o(2, 'A', 'delivered', 2000), o(3, 'A', 'delivered', 0)])[0];
  assert.deepEqual(paySplit(p, 5000), [{ id: 'o1', code: 1, amount: 3000 }, { id: 'o2', code: 2, amount: 2000 }]);
  assert.deepEqual(paySplit(p, 5400).map(x => x.amount), [3000, 2400]); assert.deepEqual(paySplit(p, 4000).map(x => x.amount), [3000, 1000]);
  assert.deepEqual(paySplit(p, 500).map(x => x.amount), [499, 1]); assert.deepEqual(paySplit(p, 2).map(x => x.amount), [1, 1]);
  assert.equal(paySplit(p, 1), null); assert.equal(paySplit(p, 0), null); assert.equal(paySplit(p, 'x'), null); assert.equal(paySplit({ due: [] }, 5), null);
  for (const t of [2, 77, 4999, 5000, 9999]) assert.equal(paySplit(p, t).reduce((s, x) => s + x.amount, 0), t);
});
test('trajet : du plus récent au plus ancien, traduit', () => {
  const t = timeline([{ d: '2026-12-23 15:36:28', s: 'En préparation', w: null, r: null }, { d: '2026-12-24 11:25:02', s: 'Tentative échouée', w: 'Agence X', r: 'Client ne répond pas' }, { d: '2026-12-24 14:56:26', s: 'Livré', w: 'Agence X', r: null }, { d: 'x', s: 'Nouveau statut' }]);
  assert.equal(t[0].text, 'Nouveau statut'); assert.equal(t[0].last, true); assert.equal(t[0].at, '');
  assert.deepEqual(t[1], { text: 'سُلِّم للزبون', where: 'Agence X', at: '24/12 14:56', kind: 'ok', last: false });
  assert.equal(t[2].kind, 'bad'); assert.equal(t[2].where, 'الزبون لا يرد · Agence X'); assert.equal(t[3].text, 'قيد التحضير');
  assert.deepEqual(timeline(null), []); assert.equal(reasonText('Motif inconnu'), 'Motif inconnu'); assert.equal(reasonText(null), '');
});
test('textes', () => { assert.equal(triesText(2), 'محاولتان'); assert.equal(parcelsText(1), 'طرد واحد'); assert.equal(parcelsText(3), '3 طرود'); assert.equal(parcelsText(11), '11 طرداً'); assert.equal(STEP.paid, 5); });
