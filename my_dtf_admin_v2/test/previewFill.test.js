import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { shrink, extOf } from '../src/lib/fileImage.js';
const src = fs.readFileSync(new URL('../src/lib/previewFill.js', import.meta.url), 'utf8');
const pure = new Function(src.match(/export const PC_MAX[^\n]+/)[0].replace('export ', '') + src.match(/const KEY[^\n]+/)[0] + src.match(/export const fillable[^\n]+/)[0].replace('export ', '') + 'return {fillable}')();
test('aperçus : taille, source et essais', () => {
  const M = 1048576, rows = [{ id: 1, pc_path: 'a', file_size: 100 * M }, { id: 2, pc_path: 'b', file_size: 200 * M }, { id: 3, key: 'k', file_size: 50 * M }, { id: 4, key: 'k', file_size: 90 * M }, { id: 5, pc_path: 'c', file_size: M }];
  assert.deepEqual(pure.fillable(rows, { 5: 2 }).map(x => x.id), [1, 3]);
});
test('réduction : couleurs gardées, transparence non mélangée', () => {
  const px = new Uint8ClampedArray(8 * 8 * 4); for (let i = 0; i < 64; i++) if (i % 8 < 4) { px[i * 4] = 200; px[i * 4 + 3] = 255; }
  const s = shrink(px, 8, 8, 2); assert.deepEqual([s.w, s.h], [2, 2]); assert.deepEqual([...s.data.slice(0, 8)], [200, 0, 0, 255, 0, 0, 0, 0]);
  assert.equal(extOf({ file_name: 'A.TIF' }), 'tif');
});
