import test from 'node:test';
import assert from 'node:assert/strict';
import {springStep,settled,splitGeometry,waterPath,dockFrames} from '../src/lib/liquidPhysics.js';
test('spring converges, retains velocity on retarget and stays finite',()=>{
 let s={x:0,v:0};for(let i=0;i<8;i++)s=springStep(s,3,1/60);
 assert.ok(s.x>0&&s.x<3&&s.v>0);const old=s.x;s=springStep(s,0,1/60);assert.ok(Number.isFinite(s.x)&&Math.abs(s.x-old)<1);
 for(let i=0;i<150;i++)s=springStep(s,0,1/60);assert.ok(settled(s,0));
});
test('joined liquid neck contracts then separates; both lobes are valid paths',()=>{
 const a=splitGeometry(0),b=splitGeometry(.5),c=splitGeometry(1);
 assert.equal(a.bridge,'');assert.ok(b.bridge);assert.equal(a.right,'');assert.equal(c.bridge,'');assert.equal(c.red,1);assert.match(c.left,/^M/);assert.match(c.right,/^M/);
});
test('surface respects endpoints and time changes its shape',()=>{
 assert.equal(waterPath(0,3),'M0 110 H110 V110 H0 Z');assert.equal(waterPath(1,3),'M0 0 H110 V110 H0 Z');assert.notEqual(waterPath(.4,0),waterPath(.4,1));assert.ok(!waterPath(.4,1).includes('NaN'));
});

test('compositor keyframes preserve visible stretch and settle at exact target',()=>{const f=dockFrames(0,1);assert.equal(f[0].x,0);assert.ok(f.some(v=>v.stretch>.05&&v.x>0));assert.deepEqual(f.at(-1),{x:1,stretch:0});assert.ok(f.length<122);});
