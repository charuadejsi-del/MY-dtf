import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const src=await readFile(new URL('../index.js',import.meta.url),'utf8');const worker=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
test('preview reads a file only when the database allows it',async()=>{
 const original=globalThis.fetch;let allowed=false,reads=0;const env={SUPABASE_URL:'https://t.example',SUPABASE_ANON:'x',FILES:{get:async()=>{reads++;return {body:'%PDF',size:4}}}};
 globalThis.fetch=async(url,init)=>{const p=new URL(url).pathname;if(p==='/auth/v1/user')return init.headers.Authorization==='Bearer good'?Response.json({id:'u'}):new Response('',{status:401});assert.ok(p.endsWith('/dtf_preview_allowed'));assert.equal(JSON.parse(init.body).p_key,'a/b.pdf');return Response.json(allowed);};
 const get=(t,q='')=>worker.fetch(new Request('https://w.example/preview?key=a%2Fb.pdf'+q,{headers:t?{Authorization:'Bearer '+t}:{}}),env);
 try{
  assert.equal((await get('')).status,401);assert.equal((await get('bad')).status,401);assert.equal((await get('good')).status,403);assert.equal(reads,0);
  assert.equal((await get('','&token=good')).status,401);assert.equal(reads,0);
  allowed=true;const r=await get('good');assert.equal(r.status,200);assert.equal(await r.text(),'%PDF');assert.equal(r.headers.get('cache-control'),'private, no-store');
 }finally{globalThis.fetch=original;}
});
