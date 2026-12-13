import test from 'node:test';import assert from 'node:assert/strict';import {mergeLiveReading} from '../src/lib/fastSync.js';
import { get } from 'svelte/store';
import { chatTick, liveTick, ordersTick, productionTick, refreshSections, workshopTick } from '../src/lib/store.js';
const a={id:'a',printexp_id:'px',roll_remaining:15,live:{read_at:'2026-01-01T00:00:00Z',progress:10}};
test('new reading only updates matching machine, preserves stock and old snapshot',()=>{const b={id:'b',printexp_id:'py'},input=[a,b],next=mergeLiveReading(input,{machine_id:'a',printer_key:'px',read_at:'2026-01-01T00:00:01Z',progress:20});assert.equal(next[0].live.progress,20);assert.equal(next[0].roll_remaining,15);assert.equal(next[1],b);assert.equal(a.live.progress,10)});
test('wrong reader, older reading or missing timestamp cannot overwrite current machine',()=>{for(const l of [{machine_id:'a',printer_key:'other',read_at:'2026-01-01T00:00:01Z'},{machine_id:'a',printer_key:'px',read_at:'2025-01-01T00:00:01Z'},{machine_id:'a',printer_key:'px'}])assert.equal(mergeLiveReading([a],l)[0],a)});
test('live event cannot introduce an unassigned machine',()=>assert.deepEqual(mergeLiveReading([],{machine_id:'a',printer_key:'px',read_at:'2026-01-01T00:00:01Z'}),[]));

test('chat, orders and production invalidate only their consumers until a full refresh', () => {
  const ticks = () => [liveTick, ordersTick, chatTick, productionTick, workshopTick].map(get);
  assert.deepEqual(ticks(), [0, 0, 0, 0, 0]);
  refreshSections(new Set(['chat']));
  assert.deepEqual(ticks(), [0, 0, 1, 0, 0]);
  refreshSections(new Set(['orders', 'orders', 'production']));
  assert.deepEqual(ticks(), [0, 1, 1, 1, 2]);
  refreshSections(new Set(['all', 'chat']));
  assert.deepEqual(ticks(), [1, 2, 2, 2, 3]);
  liveTick.update(n => n + 1);
  assert.deepEqual(ticks(), [2, 3, 3, 3, 4]);
});
