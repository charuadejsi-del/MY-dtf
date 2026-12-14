import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('station display reads are shared, expire and remain scoped to the local reader', async t => {
  let now = 0;
  let pairing = { key: 'printer-a', token: 'a'.repeat(64) };
  let reader = pairing.key;
  let refused = false;
  const calls = [];
  const { window: oldWindow, localStorage: oldStorage, fetch: oldFetch } = globalThis;
  globalThis.localStorage = { getItem: () => null, removeItem() {} };
  globalThis.window = {
    mydtfCollector: {
      stationLoad: async () => pairing,
      status: async () => ({ configured: true, printer: { key: reader } }),
    },
  };
  globalThis.fetch = async (_url, { body }) => {
    const { key, action } = JSON.parse(body);
    calls.push(action);
    if (refused && action === 'workers') return Response.json({ error: 'Denied' }, { status: 403 });
    return Response.json({ key, action, read: calls.length });
  };
  t.mock.method(Date, 'now', () => now);
  t.after(() => Object.assign(globalThis, { window: oldWindow, localStorage: oldStorage, fetch: oldFetch }));
  const location = new URL('../src/lib/nexusStation.js', import.meta.url);
  const dataModule = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const source = (await readFile(location, 'utf8')).replace(/from '([^']+)'/g, (_, specifier) => {
    if (specifier === './sb.js') return `from '${dataModule('export const sb = {}, rpc = () => {};')}'`;
    if (specifier === '../config.js') return `from '${dataModule("export const CONFIG = {supabaseUrl: 'https://example.test', supabaseAnonKey: 'test-only'};")}'`;
    return `from '${new URL(specifier, location).href}'`;
  });
  const { initStation, stationRoster, stationCall } = await import(dataModule(source));
  await initStation();

  const first = await Promise.all(Array.from({ length: 8 }, () => stationRoster()));
  assert.ok(first.every(roster => roster.read === 1));
  assert.deepEqual(calls, ['workers']);
  now = 59_999;
  assert.equal((await stationRoster()).read, 1);
  now = 60_000;
  assert.equal((await stationRoster()).read, 2);
  assert.equal((await stationRoster({ force: true })).read, 3);
  await Promise.all([stationCall('report'), stationCall('report')]);
  assert.deepEqual(calls, ['workers', 'workers', 'workers', 'report', 'report']);

  reader = 'printer-b';
  await assert.rejects(stationRoster(), /إعادة التوثيق|أعد التوثيق/);
  pairing = { key: reader, token: 'b'.repeat(64) };
  await initStation();
  assert.equal((await stationRoster()).key, 'printer-b');
  assert.equal(calls.length, 6);

  refused = true;
  await assert.rejects(stationRoster({ force: true }), /Denied/);
  await assert.rejects(stationRoster(), /Denied/);
  assert.equal(calls.length, 8);
});
