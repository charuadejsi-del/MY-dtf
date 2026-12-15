import {test} from 'node:test';
import assert from 'node:assert/strict';
import {manualR2Mode,downloadManualR2} from '../src/lib/manualR2.js';
const token='synthetic.header.signature';
const url='https://mydtf-files.mydtf.workers.dev/file?key=x&ticket=12345678-1234-4234-8234-123456789012';
test('v3 uses only Authorization transport, with no legacy retry on failure',async()=>{
 let calls=0;const bridge={verify(){},manualVersion:()=>3,downloadOrder(){throw Error('legacy must not be called')},downloadOrderAuthorized(u,n,c,s,t){calls++;assert.equal(u,url);assert.equal(t,token);assert.equal(s,3);return {ok:false,error:'incomplete'}}};
 const mode=await manualR2Mode(bridge);assert.equal(mode,'header');assert.equal((await downloadManualR2(bridge,mode,url,'MD1.pdf','test',3,token)).ok,false);assert.equal(calls,1);
 assert.throws(()=>downloadManualR2(bridge,mode,url.replace('mydtf-files.mydtf.workers.dev','evil.example'),'x','test',3,token));
 assert.throws(()=>downloadManualR2(bridge,mode,url+'&t=legacy','x','test',3,token));
 assert.equal(calls,1);await assert.rejects(manualR2Mode({...bridge,downloadOrderAuthorized:undefined}));
});
test('v2 remains compatible for ordinary and workflow files',async()=>{
 let calls=0;const bridge={verify(){},manualVersion:()=>2,downloadOrder(u,n,c,s){calls++;const p=new URL(u);assert.equal(p.searchParams.get('t'),token);assert.equal(p.searchParams.get('ticket'),'12345678-1234-4234-8234-123456789012');assert.equal(s,3);return {ok:true}}};
 const mode=await manualR2Mode(bridge);assert.equal(mode,'legacy');
 for(const route of ['/file','/workflow/file'])assert.equal((await downloadManualR2(bridge,mode,url.replace('/file',route),'MD1.pdf','test',3,token)).ok,true);
 assert.equal(calls,2);await assert.rejects(manualR2Mode({...bridge,manualVersion:()=>1}));
});
