import test from 'node:test'; import assert from 'node:assert/strict';
import { hm, shiftDay, personStatus, isLiveOpen, liveMinutes, daySummary, periodRows, anomalyLabel } from '../src/lib/chronosView.js';

test('duration and day helpers', () => {
  assert.equal(hm(398), '6:38'); assert.equal(hm(0), '0:00'); assert.equal(hm(-5), '0:00');
  assert.equal(shiftDay('2026-12-01', -1), '2026-11-30'); assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(anomalyLabel('missing_out'), 'خروج ناقص'); assert.equal(anomalyLabel('x'), 'x');
});

test('status never shows an anomaly-only day as worked, live counter adds open time locally', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  const present = { open_since: '2026-12-18T11:00:00Z', closed_minutes: 30, sessions: [{ state: 'open' }] };
  const out = { closed_minutes: 400, sessions: [{ state: 'closed' }] };
  const review = { closed_minutes: 0, sessions: [{ state: 'anomaly' }], anomalies: 1 };
  assert.equal(personStatus(present), 'present'); assert.equal(personStatus(out), 'out');
  assert.equal(personStatus(review), 'review'); assert.equal(personStatus({ sessions: [] }), 'absent');
  assert.equal(liveMinutes(present, now), 90); assert.equal(liveMinutes(out, now), 400);
  assert.deepEqual(daySummary([present, out, review, { sessions: [] }]), { total: 4, present: 1, out: 1, review: 1, absent: 1, anomalies: 1 });
});

test('period table sums closed minutes only and keeps anomaly days visible', () => {
  const r = periodRows([
    { day: '2026-12-17', roster: [{ serial: 'S', pin: '7', name: 'A', closed_minutes: 480, sessions: [{ state: 'closed' }] }] },
    { day: '2026-12-18', roster: [{ serial: 'S', pin: '7', name: 'A', closed_minutes: 0, anomalies: 1, sessions: [{ state: 'anomaly' }] },
                                  { serial: 'S', pin: '10', name: 'B', closed_minutes: 60, sessions: [{ state: 'closed' }] }] }]);
  assert.deepEqual(r.days, ['2026-12-17', '2026-12-18']);
  assert.equal(r.rows[0].pin, '7'); assert.equal(r.rows[0].total, 480); assert.equal(r.rows[0].days['2026-12-18'].review, true);
  assert.equal(r.rows[1].total, 60); assert.equal(r.rows[1].days['2026-12-17'], undefined);
});

test('an entry without exit older than 12 h is a review case, not live work', () => {
  const p = { open_since: '2026-12-18T08:41:00Z', closed_minutes: 0, sessions: [{ state: 'open' }] };
  const at = h => Date.parse('2026-12-18T08:41:00Z') + h * 3600000;
  assert.equal(personStatus(p, at(3)), 'present'); assert.equal(liveMinutes(p, at(3)), 180);
  assert.equal(personStatus(p, at(12.7)), 'review'); assert.equal(liveMinutes(p, at(12.7)), 0); assert.equal(isLiveOpen(p, at(12.7)), false);
});
