import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../index.js',import.meta.url),'utf8');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
const ticket='12345678-1234-4234-8234-123456789012';
const other='12345678-1234-4234-8234-123456789013';
test('R2 is readable only with a valid manual ticket, never after receipt; deletion waits for receipt',async()=>{
 const orig=globalThis.fetch;let owns=false,readCount=0,deleteCount=0,markOk=true;
 globalThis.fetch=async(url,init)=>{
  const p=new URL(url).pathname;
  if(p==='/auth/v1/user')return Response.json({id:'operator'});
  const b=JSON.parse(init.body);
  if(p.endsWith('/dtf_download_allowed'))return Response.json(!owns&&b.p_ticket===ticket&&b.p_key==='file/key');
  if(p.endsWith('/dtf_r2_can_delete'))return Response.json(owns);
  if(p.endsWith('/dtf_r2_mark_deleted'))return new Response(null,{status:markOk?204:500});
  throw Error('unexpected RPC '+p);
 };
 const env={SUPABASE_URL:'https://test.example',SUPABASE_ANON:'test',FILES:{get:async()=>{readCount++;return {body:'data',size:4,httpMetadata:{contentType:'application/octet-stream'}}},delete:async()=>{deleteCount++;}}};
 const call=(method='GET',t='')=>worker.fetch(new Request('https://worker.example/file?key=file%2Fkey'+(t?'&ticket='+t:''),{method,headers:{authorization:'Bearer test'}}),env);
 try{
  assert.equal((await call()).status,403);assert.equal((await call('GET',other)).status,403);assert.equal(readCount,0);
  assert.equal((await call('DELETE')).status,403);assert.equal(deleteCount,0);
  const ok=await call('GET',ticket);assert.equal(ok.status,200);assert.equal(await ok.text(),'data');assert.equal(ok.headers.get('cache-control'),'private, no-store');assert.equal(readCount,1);
  owns=true;assert.equal((await call('GET',ticket)).status,403);assert.equal(readCount,1);
  markOk=false;assert.equal((await call('DELETE')).status,502);assert.equal(deleteCount,1);
  markOk=true;assert.equal((await call('DELETE')).status,200);assert.equal(deleteCount,2);
 }finally{globalThis.fetch=orig;}
});
