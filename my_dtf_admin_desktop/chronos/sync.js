'use strict';
// NEXUS CHRONOS — durable cloud synchronisation for the local ADMS journal.
// The journal stays the source of truth: nothing is ever deleted after sync.
// Queue states: pending → sending → confirmed | retry | rejected | quarantine.
// Secrets (station token) are stored with Windows DPAPI/safeStorage and never logged.
const fs = require('node:fs/promises');
const path = require('node:path');

const BATCH = 200;
const BASE_DELAY = 2000, MAX_DELAY = 300000;
const KEY_FILE = /^[a-f0-9]{64}\.dpapi$/;

function backoff(attempts, random = Math.random) {
  const ceiling = Math.min(MAX_DELAY, BASE_DELAY * 2 ** Math.min(attempts, 20));
  return Math.round(ceiling * (0.5 + random() / 2)); // jitter in [50 %, 100 %]
}

async function atomicWrite(file, buffer) {
  const temp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  const f = await fs.open(temp, 'wx', 0o600);
  try { await f.writeFile(buffer); await f.sync(); } finally { await f.close(); }
  await fs.rename(temp, file);
}

function createSecretStore(file, safeStorage) {
  return {
    async read() {
      try { return JSON.parse(safeStorage.decryptString(await fs.readFile(file))); }
      catch (e) { if (e.code === 'ENOENT') return null; throw Error('Station credentials unreadable'); }
    },
    async write(value) {
      if (!safeStorage.isEncryptionAvailable()) throw Error('Windows encryption unavailable');
      await atomicWrite(file, safeStorage.encryptString(JSON.stringify(value)));
    },
    async clear() { await fs.rm(file, { force: true }); },
  };
}

async function rpc(fetchImpl, cred, name, body, bearer) {
  const res = await fetchImpl(cred.url + '/rest/v1/rpc/' + name, {
    method: 'POST',
    // Publishable keys are not JWTs: send Authorization only with a real user session.
    headers: { apikey: cred.anonKey, 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const message = data && typeof data.message === 'string' ? data.message : 'http_' + res.status;
    const err = Error(message); err.status = res.status; err.permanent = message === 'station_denied' || message === 'invalid_batch';
    throw err;
  }
  return data;
}

// One-time enrolment: the administrator signs in inside the collector; the session
// is used only to mint the station token, then signed out. Password is never stored.
async function enroll({ fetchImpl = fetch, url, anonKey, email, password, serial, label, secrets, now = Date.now }) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) throw Error('Invalid project URL');
  if (!/^[A-Za-z0-9]{6,32}$/.test(serial)) throw Error('Invalid serial');
  const auth = await fetchImpl(url + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(15000),
  });
  const session = await auth.json().catch(() => null);
  if (!auth.ok || !session || typeof session.access_token !== 'string') throw Error('Connexion administrateur refusée');
  try {
    const token = await rpc(fetchImpl, { url, anonKey }, 'chronos_station_enroll', { p_serial: serial, p_label: label }, session.access_token);
    if (typeof token !== 'string' || token.length < 40) throw Error('Inscription de la station refusée');
    await secrets.write({ url, anonKey, token, serial, enrolledAt: new Date(now()).toISOString() });
    return { serial, enrolledAt: new Date(now()).toISOString() };
  } finally {
    await fetchImpl(url + '/auth/v1/logout', { method: 'POST', headers: { apikey: anonKey, Authorization: 'Bearer ' + session.access_token }, signal: AbortSignal.timeout(10000) }).catch(() => {});
  }
}

async function enrollWithSession({ fetchImpl = fetch, url, anonKey, accessToken, serial, label, secrets, now = Date.now }) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) throw Error('Invalid project URL');
  if (!/^[A-Za-z0-9]{6,32}$/.test(serial)) throw Error('Invalid serial');
  if (typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 8000) throw Error('Session administrateur requise');
  const token = await rpc(fetchImpl, { url, anonKey }, 'chronos_station_enroll', { p_serial: serial, p_label: String(label || 'Atelier').slice(0, 60) }, accessToken);
  if (typeof token !== 'string' || token.length < 40) throw Error('Inscription de la station refusée');
  const enrolledAt = new Date(now()).toISOString();
  await secrets.write({ url, anonKey, token, serial, enrolledAt });
  return { serial, enrolledAt };
}

function createSync({ journalDir, statePath, secrets, safeStorage, recordKey, fetchImpl = fetch, now = Date.now, random = Math.random, version = 'unknown', receiverState = () => null, onConfirmed = () => {} }) {
  let state = null; // key -> {s, a, n, r, c}
  let running = false, timer = null, stopped = false, authBlocked = false;
  const stats = { lastSyncOk: null, lastError: null, lastHealthOk: null, serverMode: null, clockSkewMs: null };

  async function load() {
    if (state) return state;
    try { state = new Map(Object.entries(JSON.parse(safeStorage.decryptString(await fs.readFile(statePath))))); }
    catch (e) { if (e.code === 'ENOENT') state = new Map(); else throw Error('Sync state unreadable'); }
    // A crash during transmission leaves "sending": the server is idempotent, so retry.
    for (const v of state.values()) if (v.s === 'sending') { v.s = 'retry'; v.n = 0; }
    return state;
  }
  async function save() {
    await atomicWrite(statePath, safeStorage.encryptString(JSON.stringify(Object.fromEntries(state))));
  }

  async function discover() {
    let names;
    try { names = await fs.readdir(journalDir); } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
    let added = 0;
    for (const name of names) {
      if (!KEY_FILE.test(name)) continue;
      const key = name.slice(0, 64);
      if (!state.has(key)) { state.set(key, { s: 'pending', a: 0, n: 0 }); added++; }
    }
    return added;
  }

  async function readRecord(key, cred) {
    const file = path.join(journalDir, key + '.dpapi');
    const st = await fs.lstat(file);
    if (!st.isFile() || st.size < 1 || st.size > 16384) throw Error('invalid_entry');
    const r = JSON.parse(safeStorage.decryptString(await fs.readFile(file)));
    if (recordKey(r.serial, r) !== key) throw Error('integrity');
    // Events older than the station enrolment are history: stored, never presented as live.
    const source = Date.parse(r.at) < Date.parse(cred.enrolledAt) ? 'historical' : 'adms';
    return { key, serial: r.serial, pin: r.pin, at: r.at, status: r.status, verify: r.verify, source };
  }

  function counts() {
    const c = { pending: 0, sending: 0, confirmed: 0, retry: 0, rejected: 0, quarantine: 0 };
    if (state) for (const v of state.values()) c[v.s] = (c[v.s] || 0) + 1;
    return c;
  }

  async function syncOnce() {
    if (running || stopped) return { skipped: true };
    running = true;
    try {
      const cred = await secrets.read();
      if (!cred) return { skipped: true, reason: 'not_enrolled' };
      await load();
      const changed = await discover();
      const due = [...state.entries()]
        .filter(([, v]) => (v.s === 'pending' || v.s === 'retry') && (v.n || 0) <= now())
        .slice(0, BATCH);
      if (!due.length) { if (changed) await save(); return { sent: 0, ...counts() }; }
      const batch = [];
      for (const [key, v] of due) {
        try {
          const rec = await readRecord(key, cred);
          if (rec.serial !== cred.serial) { v.s = 'quarantine'; v.r = 'foreign_serial'; continue; }
          batch.push(rec); v.s = 'sending';
        } catch (e) { v.s = 'quarantine'; v.r = e.message === 'integrity' ? 'integrity' : 'unreadable'; }
      }
      await save();
      if (!batch.length) return { sent: 0, ...counts() };
      try {
        const res = await rpc(fetchImpl, cred, 'chronos_ingest', { p_token: cred.token, p_events: batch });
        const byKey = new Map((res?.results || []).map(x => [x.key, x]));
        for (const rec of batch) {
          const v = state.get(rec.key), out = byKey.get(rec.key);
          if (out && (out.state === 'stored' || out.state === 'duplicate')) { v.s = 'confirmed'; v.c = new Date(now()).toISOString(); delete v.r; }
          else if (out && out.state === 'rejected') { v.s = 'rejected'; v.r = String(out.reason || 'rejected').slice(0, 40); }
          else { v.a = (v.a || 0) + 1; v.s = 'retry'; v.n = now() + backoff(v.a, random); v.r = 'missing_ack'; }
        }
        try { onConfirmed(batch.filter(r => state.get(r.key).s === 'confirmed').map(r => r.key)); } catch {}
        if (res?.server_time) stats.clockSkewMs = Date.parse(res.server_time) - now();
        stats.lastSyncOk = new Date(now()).toISOString(); stats.lastError = null; authBlocked = false;
      } catch (e) {
        // Lost acknowledgement, network or server outage: everything goes back to retry.
        authBlocked = e.message === 'station_denied';
        for (const rec of batch) {
          const v = state.get(rec.key);
          if (!authBlocked) v.a = (v.a || 0) + 1;
          v.s = 'retry'; v.n = now() + (authBlocked ? MAX_DELAY : backoff(v.a || 1, random)); v.r = authBlocked ? 'station_denied' : 'transport';
        }
        stats.lastError = authBlocked ? 'station_denied' : (e.status ? 'http_' + e.status : 'network');
      }
      await save();
      return { sent: batch.length, ...counts() };
    } finally { running = false; }
  }

  async function heartbeat() {
    const cred = await secrets.read();
    if (!cred) return null;
    await load();
    const recv = receiverState() || {};
    const health = {
      version, ...counts(), local_total: state.size,
      listening: !!recv.listening, last_contact: recv.lastContact || null, last_attendance: recv.lastAttendance || null,
      last_sync_ok: stats.lastSyncOk, last_error: stats.lastError,
      // Aggregate protocol diagnostics only; no payloads, PINs or credentials.
      protocol: { polls: recv.polls||0, options_sent:recv.optionsSent||0, biometric_refusals:recv.biometricRefusals||0, discarded:recv.discarded||{}, discarded_records:recv.discardedRecords||0, requests:recv.requests||{}, failures:recv.failures||{}, last_reject:recv.lastReject||null },
      recovery: recv.recovery ? { state:recv.recovery.state, sent:recv.recovery.sent, completed:recv.recovery.completed, rows:recv.recovery.rows, daily:recv.recovery.daily } : null,
    };
    try {
      const res = await rpc(fetchImpl, cred, 'chronos_station_health', { p_token: cred.token, p_health: health });
      stats.lastHealthOk = new Date(now()).toISOString(); stats.serverMode = res?.mode || null;
      if (res?.server_time) stats.clockSkewMs = Date.parse(res.server_time) - now();
      return res;
    } catch (e) { stats.lastError = e.message === 'station_denied' ? 'station_denied' : 'network'; authBlocked = e.message === 'station_denied'; return null; }
  }

  function nextDelay() {
    if (!state) return 5000;
    let soonest = Infinity;
    for (const v of state.values()) if (v.s === 'pending') return 1000; else if (v.s === 'retry') soonest = Math.min(soonest, v.n || 0);
    return Math.max(1000, Math.min(60000, soonest === Infinity ? 60000 : soonest - now()));
  }

  let lastBeat = 0;
  async function loop() {
    if (stopped) return;
    try {
      await syncOnce();
      if (now() - lastBeat >= 60000) { lastBeat = now(); await heartbeat(); }
    } catch (e) { stats.lastError = 'local_' + (e.code || 'error'); }
    if (!stopped) timer = setTimeout(loop, nextDelay());
  }

  return {
    start() { stopped = false; if (!timer) timer = setTimeout(loop, 500); },
    stop() { stopped = true; if (timer) clearTimeout(timer); timer = null; },
    kick() { if (stopped) return; if (timer) clearTimeout(timer); timer = setTimeout(loop, 200); },
    syncOnce, heartbeat,
    stateOf(key) { return state?.get(key)?.s || null; },
    status() { return { ...counts(), ...stats, authBlocked, total: state ? state.size : 0 }; },
  };
}

module.exports = { createSync, createSecretStore, enroll, enrollWithSession, rpc, backoff, atomicWrite };
