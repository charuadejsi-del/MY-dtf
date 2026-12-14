const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const filename = path.resolve(__dirname, '../main.js');
  const mainRequire = createRequire(filename);
  const fileSystem = mainRequire('fs');
  const bundledIndex = path.resolve(__dirname, '../site/index.html');
  const timers = [];
  const handlers = new Map();
  let installs = 0;
  const updater = {
    on() {},
    checkForUpdates: async () => null,
    quitAndInstall() { installs++; },
  };
  const context = vm.createContext({
    require(id) {
      if (id === 'electron') return {
        app: {
          isPackaged: true, getPath: () => '/mock', getVersion: () => '1.1.153',
          setPath() {}, requestSingleInstanceLock: () => true, setAppUserModelId() {},
          on: (event, handle) => handlers.set(event, handle), whenReady: () => ({ then() {} }),
        },
        dialog: { showMessageBox() {} },
        protocol: { registerSchemesAsPrivileged() {} },
      };
      if (id === 'electron-updater') return { autoUpdater: updater };
      if (id === 'fs') return {
        ...fileSystem,
        existsSync: file => file === bundledIndex || fileSystem.existsSync(file),
      };
      return mainRequire(id);
    },
    __dirname: path.dirname(filename), URL, console,
    setInterval() {},
    setTimeout: fn => timers.push(fn),
  });
  vm.runInContext(readFileSync(filename, 'utf8'), context);
  const run = code => vm.runInContext(code, context);
  run('setupUpdates(); updateReady = true; collector = { tracker: { state: () => ({runs: {}}) } };');
  return { run, updater, handlers, installs: () => installs, flush: () => timers.splice(0).forEach(fn => fn()) };
}

test('every update installation respects the active job and transfer guards', () => {
  const app = fixture();
  app.run('collector.store = { px: { cur: {} } };');
  assert.equal(app.run('installNow(true)').reason, 'printing');
  app.run('installUpdate()');
  app.flush();
  assert.equal(app.installs(), 0);

  app.run('collector.store.px.cur = null; transfers = 1;');
  app.run('installUpdate()');
  assert.equal(app.installs(), 0);
  assert.equal(app.updater.autoInstallOnAppQuit, false);

  app.run('transfers = 0;');
  assert.equal(app.run('installNow()').ok, true);
  app.flush();
  app.run('installUpdate()');
  assert.equal(app.installs(), 1);
});

test('a job sampled before installation also defers the update', () => {
  const app = fixture();
  app.run("collector.lastLive = [{ activity: 'paused' }];");
  assert.equal(app.run('installNow()').reason, 'printing');
  assert.equal(app.installs(), 0);
});

test('a job that starts after the install click still defers the restart', () => {
  const app = fixture();
  assert.equal(app.run('installNow().ok'), true);
  app.run("collector.lastLive = [{ activity: 'printing' }];");
  app.flush();
  assert.equal(app.installs(), 0);
});

test('a configured reader needs a recent and conclusive state before installation', () => {
  const app = fixture();
  app.run("collector.src = {}; collector.tracker.isStale = () => true; collector.lastLive = [{ connection: 'connected', activity: 'idle' }];");
  assert.equal(app.run('installUpdate().reason'), 'reader');
  app.run("collector.tracker.isStale = () => false; collector.lastLive[0].activity = 'unknown';");
  assert.equal(app.run('installUpdate().reason'), 'reader');
  assert.equal(app.installs(), 0);
  app.run("collector.lastLive[0].activity = 'idle';");
  assert.equal(app.run('installUpdate().ok'), true);
  assert.equal(app.installs(), 1);
});
