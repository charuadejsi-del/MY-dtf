import test from 'node:test'; import assert from 'node:assert/strict';
import { chronosColor, chronosError, ageText } from '../src/lib/chronosLive.js';
test('chronos live display helpers', () => {
  assert.equal(chronosColor('green').hex, '#2fa463'); assert.equal(chronosColor('nope').label, 'المُجمِّع معطّل');
  assert.equal(chronosError('port_busy'), 'المنفذ مشغول ببرنامج آخر'); assert.equal(chronosError('http_503'), 'خطأ من الخادم (503)');
  const now = Date.parse('2026-12-19T08:00:00Z');
  assert.equal(ageText(null, now), '—'); assert.equal(ageText('2026-12-19T07:59:30Z', now), 'منذ 30 ث'); assert.equal(ageText('2026-12-19T06:00:00Z', now), 'منذ 2 سا');
});
