import test from 'node:test';
import assert from 'node:assert/strict';
import {authFetch,withStartupDeadline} from '../src/lib/startup.js';
test('password auth timeout aborts only password request',async()=>{let sig;const f=authFetch('https://example.test',(_url,init)=>{sig=init.signal;return new Promise(()=>{});},10);await assert.rejects(f('https://example.test/auth/v1/token?grant_type=password',{}),/timeout/);assert.equal(sig.aborted,true);});
test('PrintExp, files, payments and refresh requests unchanged',async()=>{const init={method:'POST',body:'original'};const f=authFetch('https://example.test',(url,x)=>{assert.equal(x,init);return Promise.resolve(url)},1);for(const path of ['/rest/v1/rpc/dtf_printexp_report','/rest/v1/rpc/dtf_supplier_pay','/storage/v1/object','/auth/v1/token?grant_type=refresh_token'])assert.equal(await f('https://example.test'+path,init),'https://example.test'+path);});
test('successful startup result retained',async()=>{assert.equal(await withStartupDeadline(async()=>42,50),42);});
test('startup read cannot block forever',async()=>{let sig;await assert.rejects(withStartupDeadline(s=>{sig=s;return new Promise(()=>{});},10),/timeout/);assert.equal(sig.aborted,true);});
test('existing request abort signal preserved for login',async()=>{const c=new AbortController();const f=authFetch('https://example.test',(_url,init)=>{assert.equal(init.signal.aborted,true);return Promise.reject(new Error('aborted'));},50);c.abort();await assert.rejects(f('https://example.test/auth/v1/token?grant_type=password',{signal:c.signal}),/aborted/);});
