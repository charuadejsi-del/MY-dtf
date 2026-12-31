import test from 'node:test';
import assert from 'node:assert/strict';
import { daySessions, parts, worked, goldOf, stateAt, hasBad, normalReached, dayPay, policyOn, personOf, lastPunch, exitChoices, clampExit, parseClock, periodRows, hhmm, dur, initials } from '../src/lib/attendanceDay.js';
import { auditPeriod } from '../src/lib/chronosView.js';

const D = '2026-12-29', T = (h, d = D) => new Date(Date.parse(d + 'T00:00:00+01:00') + h * 3600e3).toISOString(), at = h => Date.parse(T(h));
const S = (a, b, state = 'closed', x = {}) => ({ in_at: T(a), out_at: b == null ? null : T(b), state, ...x });
const policy = { id: 1, effective_day: '2026-12-01', normal_minutes: 480, meal_cents_per_hour: 2500, overtime_percent: 150 }, R = 30000;
const ses = (list, now = 14, today = D, day = D) => daySessions({ sessions: list }, day, at(now), today);

test('séances : fermée, en cours, entrée de minuit, sortie manquante', () => {
  assert.deepEqual(ses([S(8, 12), S(13, null, 'open')]).map(s => [s.a, s.b, s.k]), [[8, 12, ''], [13, null, '']]);
  assert.deepEqual(ses([S(0, null, 'open', { auto_in: true })], 2.4).map(s => [s.a, s.b, s.k]), [[0, null, 'auto']]);
  const bad = ses([S(0, null, 'anomaly', { auto_in: true, issue: 'missing_out' }), S(9, null, 'open')]);
  assert.deepEqual(bad.map(s => [s.a, s.k, s.end]), [[0, 'bad', 8], [9, '', undefined]]); assert.equal(stateAt(bad, 14), 'in'); assert.ok(hasBad(bad, 14));
  assert.equal(ses([S(10, null, 'open')], 14, '2026-12-30')[0].k, 'bad');   // jour passé : une séance ouverte n'est jamais « en cours »
});
test('un ouvrier présent ne demande pas de correction', () => { const s = ses([S(0, null, 'open', { auto_in: true })], 2.4); assert.equal(stateAt(s, 2.4), 'in'); assert.equal(hasBad(s, 2.4), false); });
test('couleurs : nuit et au-delà de 8 h de jour en doré, la nuit n’entame pas les 8 h', () => {
  const p = parts(ses([S(4, 18)], 18), 18); assert.deepEqual(p.map(x => [x.a, x.b, x.k]), [[4, 8, 'gold'], [8, 16, 'green'], [16, 18, 'gold']]); assert.equal(worked(p), 14); assert.equal(goldOf(p), 6);
  assert.ok(parts(ses([S(9, 12)]), 14, { friday: true }).every(x => x.k === 'gold')); assert.equal(worked(parts(ses([S(8, null, 'anomaly')]), 14)), 0);
});
test('états dans le temps et moment des 8 heures', () => {
  const s = ses([S(8, 12), S(13, null, 'open')]); assert.deepEqual([7, 9, 12.5, 14].map(t => stateAt(s, t)), ['none', 'in', 'out', 'in']);
  assert.equal(normalReached(s, 14), 17); assert.equal(normalReached(s, 12.5), null); assert.equal(normalReached(ses([S(0, null, 'open')], 2), 2), 16);
});
test('paie : mêmes montants que le serveur', () => {
  const pay = (list, now = 24, day = D) => dayPay(list.map(([a, b, k = '']) => ({ a, b, k })), now, R, policy, day);
  assert.equal(pay([[8, 16]]), 260000); assert.equal(pay([[8, 18]]), 350000); assert.equal(pay([[0, 4]]), 180000); assert.equal(pay([[4, 16]]), 440000);
  assert.equal(pay([[8, 16]], 24, '2026-12-25'), 380000); assert.equal(dayPay([{ a: 8, b: 10, k: '' }], 24, R, null, '2026-11-20'), 60000);
  assert.equal(pay([[0, null, 'bad']]), 0); assert.equal(dayPay([], 24, null, policy, D), null); assert.equal(pay([[8, null]], 9.5), 48750);
});
test('règle de paie et fiche reliée au numéro', () => {
  const info = { active: policy, scheduled: [{ ...policy, id: 3, effective_day: '2027-01-10' }], history: [{ ...policy, id: 2, effective_day: '2026-12-05', superseded_at: 'x' }] };
  assert.equal(policyOn(info, D).id, 1); assert.equal(policyOn(info, '2026-11-30'), null); assert.equal(policyOn(null, D), null);
  const dir = [{ id: 'a', links: [{ serial: 'S', pin: '4' }] }, { id: 'b', links: [] }]; assert.equal(personOf(dir, { serial: 'S', pin: '4' }).id, 'a'); assert.equal(personOf(dir, { serial: 'S', pin: '9', worker_id: 'b' }).id, 'b'); assert.equal(personOf(dir, { serial: 'S', pin: '9' }), null);
});
test('écran de la pointeuse, choix de sortie, saisie de l’heure', () => {
  const people = [{ name: 'A', ses: ses([S(8, 12), S(13, null, 'open')]) }, { name: 'B', ses: ses([S(9, null, 'open')]) }];
  assert.deepEqual(lastPunch(people, 12.5), { h: 12, name: 'A', what: 'خروج' }); assert.equal(lastPunch(people, 7), null);
  assert.deepEqual(exitChoices({ a: 0 }, 5), [2, 3, 4, 5]); assert.deepEqual(exitChoices({ a: 13 }, 24), [16.5, 17, 18, 19]); assert.equal(clampExit(9, { a: 0 }, 5), 5);
  assert.equal(parseClock('4:30'), 4.5); assert.equal(parseClock('0430'), 4.5); assert.equal(parseClock('24:00'), null); assert.equal(parseClock('abc'), null); assert.equal(hhmm(4.5), '04:30'); assert.equal(dur(5.999), '5:59'); assert.equal(initials('MOHAMED BENALI'), 'MB'); assert.equal(initials('نبيل صغير'), 'ن ص');
});
test('tableau 7 jours : présent aujourd’hui n’est pas « à corriger »', () => {
  const p = (sessions, x = {}) => ({ serial: 'S', pin: '1', worker_id: 'w', name: 'A', has_account: true, sessions, closed_minutes: 0, anomalies: 0, ...x }), d0 = '2026-12-28';
  const a = auditPeriod([{ day: d0, roster: [p([{ in_at: T(8, d0), out_at: T(18, d0), state: 'closed' }])], anomalies: [] }, { day: D, roster: [p([S(8, null, 'open')])], anomalies: [] }]);
  const [r] = periodRows(a, D, at(14)); assert.deepEqual(r.cells.map(c => [Math.round(c.v), Math.round(c.gold), c.rev]), [[10, 2, false], [6, 0, false]]); assert.equal(r.review, 0); assert.equal(Math.round(r.total), 16);
});
