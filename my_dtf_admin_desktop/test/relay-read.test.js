'use strict';
const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { Relay } = require('../relay');
test('relay.read : seulement un fichier intact du dossier clients', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-')), folder = path.join(root, 'MyDTF'); fs.mkdirSync(folder);
  const r = new Relay({ getPath: () => root }, null); r.cfg.folder = folder;
  const ok = path.join(folder, 'a.pdf'), out = path.join(root, 'secret.txt'); fs.writeFileSync(ok, 'hello'); fs.writeFileSync(out, 'hello');
  assert.equal(r.read(ok, 5).toString(), 'hello');
  assert.equal(r.read(ok, 6), null); assert.equal(r.read(out, 5), null); assert.equal(r.read(path.join(folder, '..', 'secret.txt'), 5), null);
  assert.equal(r.read(ok, 5, 4), null); assert.equal(r.read(path.join(folder, 'absent.pdf'), 5), null);
});
