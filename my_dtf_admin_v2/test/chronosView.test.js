import test from 'node:test'; import assert from 'node:assert/strict';
import { hm, shiftDay, personStatus, isLiveOpen, liveMinutes, daySummary, periodRows, anomalyLabel, NO_ACCOUNT, pinKey, linkDraft, activeLinkStaff, linkPayload, linkError, activeChronosRoster, currentLinkName, auditPeriod, auditBreakMinutes, chronosTime } from '../src/lib/chronosView.js';
import { timelineHour, timelineSpan, timelineTicks, timelinePosition, timelineBars } from '../src/lib/chronosView.js';

test('timeline extends to the actual live end and keeps exact RTL coordinates', () => {
  const day = '2026-12-20';
  const start = `${day}T09:15:00+01:00`;
  const person = { sessions: [{ state: 'open', in_at: start }] };
  const now = Date.parse(`${day}T22:30:00+01:00`);
  const span = timelineSpan([person], day, now);
  assert.deepEqual(span, { lo: 7, hi: 23 });
  const [bar] = timelineBars(person, day, now, span);
  assert.equal(bar.kind, 'live');
  assert.equal(bar.right, 14.0625);
  assert.equal(bar.width, 82.8125);
  assert.equal(bar.right + bar.width, timelinePosition(timelineHour(now, day), span));
  assert.deepEqual(timelineSpan([person], day, Date.parse(`${day}T18:00:00+01:00`)), { lo: 7, hi: 19 });
  assert.equal(timelineBars(person, day, null, timelineSpan([person], day, null))[0].kind, 'bad');
});

test('timeline clips midnight-crossing intervals, rejects invalid ranges and includes both axis endpoints', () => {
  const day = '2026-12-20';
  const session = (in_at, out_at) => ({ state: 'closed', in_at, out_at });
  const person = { sessions: [
    session('2026-12-19T23:00:00+01:00', `${day}T06:00:00+01:00`),
    session(`${day}T21:00:00+01:00`, '2026-12-21T02:00:00+01:00'),
    session(`${day}T23:59:00+01:00`, '2026-12-21T00:00:00+01:00'),
    session('invalid', `${day}T12:00:00+01:00`),
    session(`${day}T12:00:00+01:00`, `${day}T11:00:00+01:00`),
    session('2026-12-19T03:00:00+01:00', '2026-12-19T06:00:00+01:00'),
  ] };
  const span = timelineSpan([person], day, null);
  assert.deepEqual(span, { lo: 0, hi: 24 });
  const bars = timelineBars(person, day, null, span);
  assert.equal(bars.length, 3);
  assert.deepEqual(bars.slice(0, 2).map(({ right, width }) => ({ right, width })), [{ right: 0, width: 25 }, { right: 87.5, width: 12.5 }]);
  for (const { right, width } of bars) assert.ok(right >= 0 && width > 0 && right + width <= 100);
  assert.equal(timelineTicks(span).at(-1), 24);
  assert.deepEqual(timelineTicks({ lo: 7, hi: 20 }), [7, 9, 11, 13, 15, 17, 19, 20]);
  assert.deepEqual(timelineSpan([{ sessions: [session('invalid', null)] }], day, null), { lo: 7, hi: 19 });
});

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
  assert.equal(personStatus(present, now), 'present'); assert.equal(personStatus(out), 'out');
  assert.equal(personStatus(review), 'review'); assert.equal(personStatus({ sessions: [] }), 'absent');
  assert.equal(liveMinutes(present, now), 90); assert.equal(liveMinutes(out, now), 400);
  assert.deepEqual(daySummary([present, out, review, { sessions: [] }], now), { total: 4, present: 1, out: 1, review: 1, absent: 1, anomalies: 1 });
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

test('13 h remains live; an unpaired entry older than 16 h needs review', () => {
  const p = { open_since: '2026-12-18T08:41:00Z', closed_minutes: 0, sessions: [{ state: 'open' }] };
  const at = h => Date.parse('2026-12-18T08:41:00Z') + h * 3600000;
  assert.equal(personStatus(p, at(3)), 'present'); assert.equal(liveMinutes(p, at(3)), 180);
  assert.equal(personStatus(p, at(13)), 'present'); assert.equal(liveMinutes(p, at(13)), 780);
  assert.equal(personStatus(p, at(16)), 'present'); assert.equal(personStatus(p, at(16.1)), 'review'); assert.equal(liveMinutes(p, at(16.1)), 0); assert.equal(isLiveOpen(p, at(16.1)), false);
});

test('link drafts, active staff and strict payloads', () => {
  const pin = { serial:'TEST123', pin:'42', link:null };
  const team = [{id:'a',active:true,role:'printer'},{id:'b',active:false,role:'printer'},{id:'c',active:true,role:'client'}];
  assert.deepEqual(linkDraft(pin), {worker:'',label:''});
  assert.notEqual(pinKey(pin), pinKey({...pin,serial:'TEST456'}));
  assert.deepEqual(activeLinkStaff(team).map(s=>s.id), ['a']);
  assert.throws(()=>linkPayload(pin,linkDraft(pin),team), /worker_required/);
  assert.throws(()=>linkPayload(pin,{worker:'b'},team), /worker_invalid/);
  assert.throws(()=>linkPayload(pin,{worker:'c'},team), /worker_invalid/);
  assert.throws(()=>linkPayload(pin,{worker:NO_ACCOUNT,label:' '},team), /label_required/);
  assert.throws(()=>linkPayload(pin,{worker:NO_ACCOUNT,label:'x'.repeat(81)},team), /invalid_label/);
  assert.deepEqual(linkPayload(pin,{worker:NO_ACCOUNT,label:' TEST '},team), {p_serial:'TEST123',p_pin:'42',p_worker:null,p_label:'TEST'});
  assert.deepEqual(linkPayload(pin,{worker:'a',label:'stale'},team), {p_serial:'TEST123',p_pin:'42',p_worker:'a',p_label:null});
  assert.deepEqual(linkDraft({...pin,link:{worker_id:null,label:'TEST'}}),{worker:NO_ACCOUNT,label:'TEST'});
  assert.match(linkError(Error('worker_already_linked')), /مرتبط/);
  assert.equal(linkError(Error('admin_only')), 'هذه العملية متاحة للمدير فقط.');
  assert.doesNotMatch(linkError(Error('private server info')), /private/);
});

test('stopped accounts excluded from current and period attendance; old pin remains correctable without revealing name',()=>{const team=[{id:'a',active:true,role:'printer'},{id:'b',active:false,role:'designer'},{id:'c',active:true,role:'client'}];const roster=[{serial:'TEST001',pin:'1',worker_id:'a',closed_minutes:60},{serial:'TEST001',pin:'2',worker_id:'b',closed_minutes:500},{serial:'TEST001',pin:'3',worker_id:null,closed_minutes:90},{serial:'TEST001',pin:'4',worker_id:'unknown'},{serial:'TEST001',pin:'5',worker_id:'c'}];assert.deepEqual(activeChronosRoster(roster,team).map(x=>x.pin),['1','3']);assert.equal(periodRows([{day:'2026-12-18',roster:activeChronosRoster(roster,team)}]).rows.reduce((n,x)=>n+x.total,0),150);const p={link:{worker_id:'b',name:'TEST OLD'}};assert.ok(!currentLinkName(p,team).includes('TEST OLD'));assert.equal(currentLinkName({link:{worker_id:null,name:'TEST LOCAL'}},team),'TEST LOCAL');assert.equal(roster.length,5);});

test('audit periods separate reused PINs, mark missing exits, and preserve exact dates',()=>{const x={serial:'TEST001',pin:'1',worker_id:'a',name:'A',closed_minutes:120,sessions:[{state:'closed',in_at:'2026-12-17T08:00:00Z',out_at:'2026-12-17T10:00:00Z'}]};const r=auditPeriod([{day:'2026-12-17',roster:[x]},{day:'2026-12-18',roster:[{...x,worker_id:'b',name:'B',closed_minutes:0,sessions:[{state:'open'}]}]}]);assert.equal(r.rows.length,2);assert.equal(r.totals.confirmed,120);assert.equal(r.totals.review,1);assert.equal(r.rows.find(x=>x.name==='A').days['2026-12-18'],undefined);assert.equal(chronosTime('2026-12-17T08:00:00Z'),'09:00:00');assert.equal(auditBreakMinutes([{state:'closed',in_at:'2026-12-17T08:00:00Z',out_at:'2026-12-17T10:00:00Z'},{state:'closed',in_at:'2026-12-17T10:30:00Z',out_at:'2026-12-17T11:00:00Z'}]),30);});

test('daily timeline: status order, 24 h range and 8 h split (display only)', async () => {
  const { timelineSort, timelineRange, timelineSegments, timelinePosition } = await import('../src/lib/chronosView.js');
  const day = '2026-12-21', at = h => `${day}T${String(h).padStart(2, '0')}:00:00+01:00`;
  const now = Date.parse(`${day}T15:00:00+01:00`);
  const present = { name: 'P', open_since: at(6), sessions: [{ state: 'open', in_at: at(6) }] };
  const out = { name: 'O', sessions: [{ state: 'closed', in_at: at(8), out_at: at(12) }] };
  const absent = { name: 'A', sessions: [] };
  assert.deepEqual(timelineSort([absent, out, present], now).map(p => p.name), ['P', 'O', 'A']);
  assert.deepEqual(timelineRange({ lo: 7, hi: 19 }, true), { lo: 0, hi: 24 });
  assert.deepEqual(timelineRange({ lo: 7, hi: 19 }, false), { lo: 7, hi: 19 });
  const span = { lo: 0, hi: 24 };
  const segs = timelineSegments(present, day, now, span);
  assert.equal(segs.length, 2, 'split at 8 h');
  assert.equal(segs[0].over, false); assert.equal(segs[1].over, true);
  assert.ok(Math.abs(segs[1].right - timelinePosition(14, span)) < 1e-9, '8 h reached at 14:00');
  assert.ok(segs[1].tail && !segs[0].tail);
  const twoShifts = { sessions: [{ state: 'closed', in_at: at(8), out_at: at(16) }, { state: 'closed', in_at: at(21), out_at: at(23) }] };
  const s2 = timelineSegments(twoShifts, day, now, span);
  assert.deepEqual(s2.map(s => s.over), [false, true], 'evening session after 8 h is beyond the day');
  assert.equal(timelineSegments(out, day, now, span).length, 1);
});

test('server-cut night: old day closed at 24:00, new day live since 00:00', () => {
  const now = Date.parse('2026-12-29T00:27:00+01:00');
  const old = { sessions: [{ state: 'closed', in_at: '2026-12-28T19:30:00+01:00', out_at: '2026-12-29T00:00:00+01:00', minutes: 270, auto_out: true }], open_since: null, closed_minutes: 270 };
  assert.equal(personStatus(old, now), 'out');
  const [bar] = timelineBars(old, '2026-12-28', null, { lo: 0, hi: 24 });
  assert.equal(bar.kind, 'done');
  const cur = { sessions: [{ state: 'open', in_at: '2026-12-29T00:00:00+01:00', out_at: null, auto_in: true }], open_since: '2026-12-29T00:00:00+01:00', closed_minutes: 0 };
  assert.equal(personStatus(cur, now), 'present');
  assert.equal(Math.round(liveMinutes(cur, now)), 27);
});
