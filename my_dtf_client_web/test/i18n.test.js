import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { FR } from '../src/lib/fr.js';

const root = new URL('../src/', import.meta.url);
const files = dir => readdirSync(dir).flatMap(name => {
  const url = new URL(name, dir);
  return statSync(url).isDirectory() ? files(new URL(name + '/', dir)) : /\.(svelte|js)$/.test(name) ? [url] : [];
});

test('every translated text of the client site has a French entry with the same placeholders', () => {
  const missing = [];
  for (const url of files(root)) {
    const source = readFileSync(url, 'utf8');
    for (const [, quoted, template] of source.matchAll(/\b_t(?:\('((?:[^'\\]|\\.)*)'\)|`((?:[^`\\$]|\\.|\$(?!\{))*)`)/g)) {
      const key = quoted ?? template;
      if (/[\u0600-\u06FF]/.test(key) && FR[key] === undefined) missing.push(`${url.pathname.split('/src/')[1]}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
  const holes = text => (text.match(/\{\d+\}/g) || []).sort().join();
  for (const [ar, fr] of Object.entries(FR)) assert.equal(holes(fr), holes(ar), ar);
});
