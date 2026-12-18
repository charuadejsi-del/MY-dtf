'use strict';
// Synthetic data only. Run: node --test chronos-sync.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createSync, createSecretStore, enroll, backoff } = require('./chronos-sync.cjs');

const SERIAL = 'TESTSN000001';
const TOKEN = 'f'.repeat(64);
const recordKey = (serial, r) => createHash('sha256').update(JSON.stringify([serial, r.pin, r.at, r.status, r.verify])).digest('hex');
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from('ENC:' + Buffer.from(s, 'utf8').toString('base64')),
  decryptString: b => { const t = b.toString(); if (!t.startsWith('ENC:')) throw Error('bad'); return Buffer.from(t.slice(4), 'base64').toString('utf8'); },
};

async function fixture({ events = [], enrolledAt = '2026-12-01T00:00:00.000Z' } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chronos-'));
  const journalDir = path.join(root, 'journal');
  await fs.mkdir(journalDir);
  const keys = [];
  for (const e of events) {
    const r = { serial: SERIAL, pin: e.pin, localTime: 'x', at: e.at, status: 0, verify: 1 };
    const key = recordKey(SERIAL, r); keys.push(key);
    await fs.writeFile(path.join(journalDir, key + '.dpapi'), safeStorage.encryptString(JSON.stringify(r)));
  }
  const secrets = createSecretStore(path.join(root, 'station-v1.dpapi'), safeStorage);
  await secrets.write({ url: 'https://abcdefghijklmnopqrst.supabase.co', anonKey: 'anon', token: TOKEN, serial: SERIAL, enrolledAt });
  return { root, journalDir, keys, secrets, statePath: path.join(root, 'sync-state-v1.dpapi') };
}

// Minimal fake of chronos_ingest / chronos_station_health semantics.
function fakeServer() {
  const stored = new Set(); const calls = []; let mode = 'ok';
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body); calls.push({ url, body, headers: init.headers });
    if (mode === 'down') throw Error('ECONNRESET');
    if (url.endsWith('/rpc/chronos_station_health')) return json(200, { mode: 'LEGACY', server_time: new Date().toISOString() });
    if (body.p_token !== TOKEN || mode === 'denied') return json(403, { message: 'station_denied' });
    const results = body.p_events.map(e => {
      if (e.pin === 'BAD') return { key: e.key, state: 'rejected', reason: 'bad_pin' };
      if (stored.has(e.key)) return { key: e.key, state: 'duplicate' };
      stored.add(e.key); return { key: e.key, state: 'stored' };
    });
    if (mode === 'lose_ack') { mode = 'ok'; throw Error('socket hang up'); }
    if (mode === 'partial') { mode = 'ok'; results.pop(); }
    return json(200, { results, server_time: new Date().toISOString() });
  };
  return { stored, calls, fetchImpl, set: m => { mode = m; } };
}
const json = (status, data) => ({ ok: status < 400, status, json: async () => data });
const ev = (pin, at) => ({ pin, at });

test('B01/A05: journal events are sent once, confirmed, and never deleted locally', async () => {
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z'), ev('901', '2026-12-10T15:00:00.000Z')] });
  const srv = fakeServer();
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl });
  const r = await sync.syncOnce();
  assert.equal(r.confirmed, 2); assert.equal(srv.stored.size, 2);
  assert.equal((await fs.readdir(f.journalDir)).length, 2, 'journal untouched');
  const again = await sync.syncOnce();
  assert.equal(again.sent, 0, 'confirmed events are not resent');
});

test('B02/B03/B04: outage keeps events queued with backoff, then delivers', async () => {
  let clock = Date.parse('2026-12-10T08:00:00Z');
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z')] });
  const srv = fakeServer(); srv.set('down');
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl, now: () => clock, random: () => 0 });
  let r = await sync.syncOnce();
  assert.equal(r.retry, 1); assert.equal(sync.status().lastError, 'network');
  r = await sync.syncOnce();
  assert.equal(r.sent, 0, 'respects backoff window');
  srv.set('ok'); clock += 10 * 60000;
  r = await sync.syncOnce();
  assert.equal(r.confirmed, 1); assert.equal(srv.stored.size, 1);
});

test('B08: lost acknowledgement is resent and confirmed as duplicate, no double effect', async () => {
  let clock = Date.parse('2026-12-10T08:00:00Z');
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z')] });
  const srv = fakeServer(); srv.set('lose_ack');
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl, now: () => clock, random: () => 0 });
  assert.equal((await sync.syncOnce()).retry, 1);
  clock += 10 * 60000;
  assert.equal((await sync.syncOnce()).confirmed, 1);
  assert.equal(srv.stored.size, 1);
});

test('B09/A08: crash during transmission resumes from persisted state', async () => {
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z')] });
  const key = f.keys[0];
  await fs.writeFile(f.statePath, safeStorage.encryptString(JSON.stringify({ [key]: { s: 'sending', a: 0, n: 0 } })));
  const srv = fakeServer();
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl });
  assert.equal((await sync.syncOnce()).confirmed, 1);
});

test('partial acknowledgement retries only the missing event', async () => {
  let clock = Date.parse('2026-12-10T08:00:00Z');
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z'), ev('902', '2026-12-10T07:05:00.000Z')] });
  const srv = fakeServer(); srv.set('partial');
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl, now: () => clock, random: () => 0 });
  const r = await sync.syncOnce();
  assert.equal(r.confirmed, 1); assert.equal(r.retry, 1);
  clock += 10 * 60000;
  assert.equal((await sync.syncOnce()).confirmed, 2);
});

test('server rejection is final; corrupt journal entry goes to quarantine', async () => {
  const f = await fixture({ events: [ev('BAD', '2026-12-10T07:00:00.000Z'), ev('901', '2026-12-10T07:00:00.000Z')] });
  await fs.writeFile(path.join(f.journalDir, f.keys[1] + '.dpapi'), safeStorage.encryptString(JSON.stringify({ serial: SERIAL, pin: '901', at: '2026-12-10T09:00:00.000Z', status: 0, verify: 1 })));
  const srv = fakeServer();
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl });
  const r = await sync.syncOnce();
  assert.equal(r.rejected, 1); assert.equal(r.quarantine, 1);
  assert.equal((await sync.syncOnce()).sent, 0);
});

test('F02/F04: revoked or invalid station token blocks without burning attempts', async () => {
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z')] });
  const srv = fakeServer(); srv.set('denied');
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl });
  const r = await sync.syncOnce();
  assert.equal(r.retry, 1); assert.equal(sync.status().authBlocked, true); assert.equal(sync.status().lastError, 'station_denied');
  const st = JSON.parse(safeStorage.decryptString(await fs.readFile(f.statePath)));
  assert.equal(st[f.keys[0]].a, 0);
});

test('events older than enrolment are flagged historical', async () => {
  const f = await fixture({ events: [ev('901', '2026-11-20T07:00:00.000Z'), ev('901', '2026-12-10T07:00:00.000Z')] });
  const srv = fakeServer();
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl });
  await sync.syncOnce();
  const sources = srv.calls[0].body.p_events.map(e => e.source).sort();
  assert.deepEqual(sources, ['adms', 'historical']);
});

test('F12: token never written to sync state or health payload', async () => {
  const f = await fixture({ events: [ev('901', '2026-12-10T07:00:00.000Z')] });
  const srv = fakeServer();
  const sync = createSync({ ...f, safeStorage, recordKey, fetchImpl: srv.fetchImpl, receiverState: () => ({ listening: true }) });
  await sync.syncOnce(); await sync.heartbeat();
  const raw = safeStorage.decryptString(await fs.readFile(f.statePath));
  assert.ok(!raw.includes(TOKEN));
  const beat = srv.calls.find(c => c.url.endsWith('chronos_station_health')).body.p_health;
  assert.ok(!JSON.stringify(beat).includes(TOKEN));
  assert.equal(beat.confirmed, 1); assert.equal(beat.listening, true);
});

test('backoff grows exponentially with jitter and stays bounded', () => {
  assert.equal(backoff(1, () => 1), 4000);
  assert.equal(backoff(1, () => 0), 2000);
  assert.ok(backoff(50, () => 1) <= 300000);
});

test('enrolment stores the token encrypted and always signs out', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chronos-enroll-'));
  const secrets = createSecretStore(path.join(root, 'station-v1.dpapi'), safeStorage);
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push(url);
    if (url.includes('/auth/v1/token')) return json(200, { access_token: 'session-jwt' });
    if (url.endsWith('/rpc/chronos_station_enroll')) { assert.equal(init.headers.Authorization, 'Bearer session-jwt'); return json(200, TOKEN); }
    return json(204, null);
  };
  await enroll({ fetchImpl, url: 'https://abcdefghijklmnopqrst.supabase.co', anonKey: 'anon', email: 'a@b.c', password: 'synthetic', serial: SERIAL, label: 'Atelier', secrets });
  const stored = await secrets.read();
  assert.equal(stored.token, TOKEN); assert.ok(!('password' in stored));
  assert.ok(!(await fs.readFile(path.join(root, 'station-v1.dpapi'))).toString().includes(TOKEN), 'encrypted at rest');
  assert.ok(seen.some(u => u.endsWith('/auth/v1/logout')));

  const seen2 = [];
  const failing = async (url) => { seen2.push(url); if (url.includes('/auth/v1/token')) return json(200, { access_token: 'x' }); if (url.includes('enroll')) return json(403, { message: 'admin_only' }); return json(204, null); };
  await assert.rejects(enroll({ fetchImpl: failing, url: 'https://abcdefghijklmnopqrst.supabase.co', anonKey: 'anon', email: 'a', password: 'b', serial: SERIAL, label: 'x', secrets: createSecretStore(path.join(root, 'other.dpapi'), safeStorage) }));
  assert.ok(seen2.some(u => u.endsWith('/auth/v1/logout')), 'signs out on failure');
});
