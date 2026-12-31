import test from 'node:test';
import assert from 'node:assert/strict';
import { hasAutoEntry, algiersInstant, algiersClock, pairPunches, previewDay, addTimes, validReason, correctionError, stillWorking } from '../src/lib/chronosCorrect.js';

const ev = (id, at, ignored = false) => ({ id, at, ignored });

test('algiers time conversion', () => {
  assert.equal(algiersInstant('2026-12-18', '17:00'), '2026-12-18T16:00:00.000Z');
  assert.equal(algiersInstant('2026-12-18', '25:00'), null);
  assert.equal(algiersInstant('bad', '10:00'), null);
  assert.equal(algiersClock('2026-12-18T16:00:00Z'), '17:00');
});

test('pairing follows the server rules', () => {
  const s = pairPunches(['2026-12-18T07:00:00Z', '2026-12-18T07:00:30Z', '2026-12-18T16:00:00Z']);
  assert.equal(s.length, 1); assert.equal(s[0].minutes, 540); assert.ok(s[0].ok);
  const open = pairPunches(['2026-12-18T07:00:00Z']);
  assert.equal(open[0].out_at, null); assert.equal(open[0].ok, false);
  const long = pairPunches(['2026-12-18T05:00:00Z', '2026-12-18T18:00:00Z']);
  assert.equal(long[0].ok, false); // 13 h > 12 h
  const gap = pairPunches(['2026-12-17T07:00:00Z', '2026-12-18T07:00:00Z']);
  assert.equal(gap.length, 2); assert.equal(gap[0].out_at, null);
});

test('preview: add missing exit gives hours and wage', () => {
  const p = previewDay([ev(1, '2026-12-18T08:41:00Z')], { kind: 'add', times: ['2026-12-18T16:00:00Z'] }, 30000);
  assert.equal(p.minutes, 439); assert.equal(p.review, false); assert.equal(p.amount, Math.round(30000 * 439 / 60));
});

test('preview: ignore wrong punch', () => {
  const evs = [ev(1, '2026-12-18T07:00:00Z'), ev(2, '2026-12-18T07:10:00Z'), ev(3, '2026-12-18T16:00:00Z')];
  assert.equal(previewDay(evs, null, 30000).review, true);
  const p = previewDay(evs, { kind: 'ignore', ids: [2] }, 30000);
  assert.equal(p.minutes, 540); assert.equal(p.review, false);
});

test('preview: close without hours drops the open session', () => {
  const p = previewDay([ev(1, '2026-12-18T07:00:00Z')], { kind: 'close' }, 30000);
  assert.equal(p.minutes, 0); assert.equal(p.review, false); assert.equal(p.amount, 0);
});

test('preview: no rate keeps amount null', () => {
  assert.equal(previewDay([ev(1, '2026-12-18T07:00:00Z'), ev(2, '2026-12-18T15:00:00Z')], null, null).amount, null);
});

test('add times validation', () => {
  assert.deepEqual(addTimes('2026-12-18', '08:00', '17:00').times, ['2026-12-18T07:00:00.000Z', '2026-12-18T16:00:00.000Z']);
  assert.ok(addTimes('2026-12-18', '17:00', '08:00').error);
  assert.ok(addTimes('2026-12-18', '', '').error);
  assert.ok(addTimes('2999-01-01', '08:00', '').error);
});

test('reason and errors', () => {
  assert.equal(validReason('  ab '), false); assert.equal(validReason('نسي البصمة'), true);
  assert.match(correctionError(new Error('closed_period')), /كشف أجر محفوظ/);
  assert.equal(correctionError(new Error('x')), 'x');
});

test('automatic midnight entry pairs with an exit before 08:00 only', () => {
  const auto = { id: -20, at: '2026-12-28T23:00:00Z', source: 'auto', ignored: false };
  const ev = (id, at) => ({ id, at, source: 'adms', ignored: false });
  const done = previewDay([auto], { kind: 'add', times: ['2026-12-29T02:00:00Z'] }, 30000);
  assert.equal(done.minutes, 180); assert.equal(done.review, false);
  const day = previewDay([auto, ev(1, '2026-12-29T08:00:00Z'), ev(2, '2026-12-29T16:00:00Z')], null, 30000);
  assert.equal(day.minutes, 480); assert.equal(day.review, true);
});

test('midnight is always written 00:00, never 24:00', () => assert.equal(algiersClock('2026-12-28T23:00:00Z'), '00:00'));

test('a worker still at work is not a day to review', () => {
  const at = t => `2026-12-29T${t}:00+01:00`, now = Date.parse(at('02:20')), ev = (id, t, source = 'live') => ({ id, at: at(t), source, ignored: false });
  assert.equal(stillWorking(previewDay([ev(-2, '00:00', 'auto')]), '2026-12-29', '2026-12-29', now), true);
  assert.equal(stillWorking(previewDay([ev(-2, '00:00', 'auto')]), '2026-12-28', '2026-12-29', now), false);
  assert.equal(stillWorking(previewDay([ev(1, '00:10'), ev(2, '01:00')]), '2026-12-29', '2026-12-29', now), false);
  assert.equal(stillWorking(previewDay([]), '2026-12-29', '2026-12-29', now), false);
});

test('typing 00:00 again for a night worker sends only the exit', () => {
  const autoIn = [{ id: -20, at: '2026-12-28T23:00:00Z', source: 'auto' }];
  assert.deepEqual(addTimes('2026-12-29', '00:00', '03:30', hasAutoEntry(autoIn)).times, ['2026-12-29T02:30:00.000Z']);
  assert.ok(addTimes('2026-12-29', '00:00', '', true).error);
  assert.equal(addTimes('2026-12-29', '00:00', '03:30', false).times.length, 2);
});
