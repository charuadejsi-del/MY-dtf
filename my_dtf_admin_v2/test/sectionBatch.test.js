import test from 'node:test';import assert from 'node:assert/strict';
import {createSectionBatch,orderAffectsProduction} from '../src/lib/sectionBatch.js';
test('duplicate transaction notifications yield one signal per affected section',()=>{
 const b=createSectionBatch();for(let i=0;i<20;i++)b.add('orders','confirmations');b.add('counter');
 assert.deepEqual(b.drain(),['orders','confirmations','counter']);assert.equal(b.size,0);
});
test('new orders do not reload the production board; printing transitions do',()=>{
 assert.equal(orderAffectsProduction({new:{id:'a',status:'new'}},[{job_id:'b'}]),false);
 assert.equal(orderAffectsProduction({new:{id:'a',status:'printing'}},[]),true);
 assert.equal(orderAffectsProduction({new:{id:'a',status:'printed'}},[{job_id:'a'}]),true);
 assert.equal(orderAffectsProduction({old:{id:'a',status:'printing'}},[]),true);
 assert.equal(orderAffectsProduction({new:{status:'new'}},[{}]),false);
});
