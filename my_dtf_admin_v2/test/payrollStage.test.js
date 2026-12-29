import test from 'node:test'; import assert from 'node:assert/strict';
import { money, whole, hm, breakdown, stackParts, sheetState, payable, settleArgs, batchItem, bundleUnit, weekStart, monthEnd, monthShift, spanName, dayCells, dayFraction, eventValue, balanceOf, waiting } from '../src/lib/payrollStage.js';
const line = (date, n, o, x = {}) => ({ date, minutes: n + o, review: false, smart_policy: true, normal_minutes: n, overtime_minutes: o, normal_amount: n * 500, meal_amount: Math.round(n * 2500 / 60), overtime_amount: o * 750, amount: n * 500 + Math.round(n * 2500 / 60) + o * 750, rate: 30000, ...x });
const sheet = (lines, x = {}) => { const att = lines.reduce((n, l) => n + (l.amount || 0), 0), gross = Math.max(0, att + (x.discipline?.amount || 0)), advance = x.advance || 0, paid = x.paid || 0; return { workerId: 'w', from: '2026-12-01', to: '2026-12-29', lines, advances: [], gross_attendance: att, gross, minutes: lines.reduce((n, l) => n + l.minutes, 0), paid, issues: false, locked: false, ...x, advance, remaining: Math.max(0, gross - advance - paid), carryOut: Math.max(0, advance - gross) }; };
test('montants sans séparateur de milliers', () => { assert.equal(money(6382166), '63821.66'); assert.equal(money(1150000), '11500'); assert.equal(money(5), '0.05'); assert.equal(money(-45000), '–450'); assert.equal(whole(44988708), '449887'); assert.equal(hm(10504), '175:04'); assert.equal(hm(-270), '–4:30'); });
test('les parts affichées redonnent le brut du serveur', () => {
  const p = sheet([line('2026-12-01', 480, 60), line('2026-12-02', 397, 0)], { discipline: { amount: -45000, net_minutes: -90 }, advance: 100000 }), b = breakdown(p);
  assert.equal(b.base + b.extra + b.meal + b.disc, p.gross); assert.equal(b.normalMin, 877); assert.equal(b.extraMin, 60); assert.equal(b.days, 2);
  const s = stackParts(b); assert.equal(s.reduce((n, x) => n + x[0], 0), p.gross); assert.equal(s.filter(x => !x[2]).reduce((n, x) => n + x[0], 0), p.remaining); assert.equal(s.at(-1)[2], true);
});
test('pile : faute plus grande que les heures normales, avance plus grande que la paie', () => {
  const p = sheet([line('2026-12-01', 60, 120)], { discipline: { amount: -60000, net_minutes: -120 } }), s = stackParts(breakdown(p)); assert.equal(s.reduce((n, x) => n + x[0], 0), p.gross); assert.ok(s.every(x => x[0] > 0));
  const q = sheet([line('2026-12-01', 60, 0)], { advance: 900000 }); assert.equal(stackParts(breakdown(q)).filter(x => !x[2]).length, 0); assert.equal(sheetState({ p: q }, 30000), 'carry'); assert.ok(payable(q));
});
test('situation de chaque employé', () => {
  const ok = sheet([line('2026-12-01', 480, 0)]);
  assert.equal(sheetState(null, 1), 'load'); assert.equal(sheetState({ p: ok }, 30000), 'due'); assert.equal(sheetState({ p: ok }, null), 'rate'); assert.equal(sheetState({ p: sheet([]) }, 30000), 'none');
  assert.equal(sheetState({ p: sheet([line('2026-12-01', 0, 0, { review: true, amount: null })], { issues: true }) }, 30000), 'rev'); assert.equal(sheetState({ p: { ...ok, issues: true } }, 30000), 'stop'); assert.equal(payable({ ...ok, issues: true }), false);
  assert.equal(sheetState({ p: { ...ok, locked: true, remaining: 0 } }, 30000), 'paid'); assert.equal(payable({ ...ok, locked: true, remaining: 0 }), false); assert.equal(sheetState({ p: { ...ok, locked: true, remaining: 500 } }, 30000), 'due');
  assert.equal(sheetState({ err: 'الفترة تتداخل مع كشف محفوظ؛ اختر نفس الفترة الأصلية' }, 1), 'over'); assert.equal(sheetState({ err: 'x' }, 1), 'err');
});
test('le paiement envoie les montants attendus au serveur', () => {
  const p = sheet([line('2026-12-01', 480, 0)], { advance: 1000, paid: 500 });
  assert.deepEqual(settleArgs(p, 700, 'cash', 'vault1'), { p_worker: 'w', p_from: '2026-12-01', p_to: '2026-12-29', p_amount: 700, p_method: 'cash', p_expected_gross: p.gross, p_expected_advance: 1000, p_expected_paid: 500, p_expected_minutes: 480, p_source: 'vault1' });
  assert.equal(batchItem(p).amount, p.remaining);
});
test('valeur d’une liasse', () => { assert.equal(bundleUnit(73000, 13, 400), 2500); assert.equal(bundleUnit(10, 13, 400), 100); assert.equal(bundleUnit(9e9, 13, 400), 100000); });
test('périodes', () => {
  assert.equal(weekStart('2026-12-29'), '2026-12-26'); assert.equal(weekStart('2026-12-26'), '2026-12-26'); assert.equal(monthEnd('2027-02-10'), '2027-02-28');
  assert.deepEqual(monthShift('2026-12-01', -1, '2026-12-29'), { from: '2026-11-01', to: '2026-11-30' }); assert.deepEqual(monthShift('2026-11-01', 1, '2026-12-29'), { from: '2026-12-01', to: '2026-12-29' }); assert.equal(monthShift('2026-12-01', 1, '2026-12-29'), null);
  assert.match(spanName('2026-12-01', '2026-12-29'), /^1 إلى 29 /); assert.match(spanName('2026-11-28', '2026-12-04'), /^28 .+ إلى 4 /);
  const c = dayCells(sheet([line('2026-12-02', 480, 30)]), '2026-12-01', '2026-12-29', '2026-12-29'); assert.equal(c.length, 31); assert.equal(c[1].extra, 30); assert.equal(c[3].friday, true); assert.equal(c[30].off, true); assert.equal(dayCells(null, '2026-11-28', '2026-12-04', '2026-12-29').length, 7);
  assert.equal(dayFraction('2026-12-01T11:00:00Z', '2026-12-01'), .5); assert.equal(dayFraction('2026-11-30T20:00:00Z', '2026-12-01'), 0); assert.equal(dayFraction(null, '2026-12-01'), null);
});
test('récompenses et fautes : en attente et validées comptent, au tarif du jour', () => {
  const rates = [{ effective: '2026-12-01', rate: 30000 }, { effective: '2026-12-20', rate: 40000 }], ev = [['penalty', 90, 'pending', '2026-12-26'], ['penalty', 180, 'approved', '2026-12-10'], ['penalty', 60, 'rejected', '2026-12-10'], ['reward', 15, 'pending', '2026-12-10'], ['reward', 30, 'cancelled', '2026-12-10'], ['reward', 30, 'approved', '2026-11-10']].map(([kind, minutes, status, day], id) => ({ id, worker_id: 'a', kind, minutes, status, day }));
  assert.equal(eventValue(ev[0], rates), -60000); assert.equal(eventValue(ev[0], []), null);
  const b = balanceOf(ev, 'a', '2026-12-01', '2026-12-29', rates); assert.equal(b.net, -255); assert.equal(b.value, -60000 - 90000 + 7500); assert.equal(b.penalty.length, 2);
  assert.equal(waiting({ events: ev, requests: [{ status: 'approved' }, { status: 'paid' }] }).length, 3);
});
