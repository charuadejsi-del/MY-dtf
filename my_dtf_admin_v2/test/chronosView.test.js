import test from 'node:test'; import assert from 'node:assert/strict';
import { hm, shiftDay, personStatus, isLiveOpen, liveMinutes, daySummary, periodRows, anomalyLabel, NO_ACCOUNT, pinKey, linkDraft, activeLinkStaff, linkPayload, linkError, activeChronosRoster, currentLinkName, auditPeriod, auditBreakMinutes, chronosTime } from '../src/lib/chronosView.js';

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
