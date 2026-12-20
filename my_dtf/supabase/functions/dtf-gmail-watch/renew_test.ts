import {renewDue,sameKey,RENEW_WINDOW_MS} from "./renew.ts";
import {MAILBOX,WATCH_TOPIC,seal,unseal} from "./connection.ts";

const assert=(c:unknown,m:string)=>{if(!c)throw Error(m);};
const SECRET="test-secret",OWNER="00000000-0000-0000-0000-000000000001",NOW=1_800_000_000_000;

// Minimal Supabase query-builder double recording every call.
function fakeDb(row:any){
 const log:any[]=[];
 const db={log,row,from(table:string){
  const q:any={table,op:"select",filters:[] as any[],values:null};
  const chain:any={
   select(){return chain;},
   update(v:any){q.op="update";q.values=v;return chain;},
   eq(c:string,v:unknown){q.filters.push(["eq",c,v]);return chain;},
   not(c:string,o:string,v:unknown){q.filters.push(["not",c,o,v]);return chain;},
   lt(c:string,v:unknown){q.filters.push(["lt",c,v]);return chain;},
   maybeSingle(){return run(true);},
   then(res:any,rej:any){return run(false).then(res,rej);},
  };
  const run=async(single:boolean)=>{
   log.push(q);
   if(q.op==="select")return {data:[db.row],error:null};
   const rev=q.filters.find((f:any)=>f[1]==="revision")?.[2];
   if(rev!==db.row.revision)return {data:null,error:null};
   Object.assign(db.row,q.values);return {data:single?{owner_id:OWNER}:[{owner_id:OWNER}],error:null};
  };
  return chain;
 }};
 return db;
}
const res=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status});

Deno.test("valid token: renews watch, keeps existing cursor, no token refresh",async()=>{
 const token={access_token:"at",refresh_token:"rt",expires_at:NOW+3600_000};
 const db=fakeDb({owner_id:OWNER,mailbox:MAILBOX,encrypted_token:await seal(token,SECRET,OWNER),revision:"r1",watch_history_id:"500"});
 const calls:any[]=[];
 const fetchFn=(async(url:string,init:any)=>{calls.push([url,init]);return res(200,{historyId:"900",expiration:String(NOW+7*86400000)});}) as any;
 const out=await renewDue({db,clientId:"c",secret:SECRET,fetchFn,now:()=>NOW});
 assert(out.due===1&&out.renewed===1&&out.failed.length===0,"renewed");
 assert(calls.length===1&&calls[0][0].endsWith("/users/me/watch"),"only watch called");
 assert(JSON.parse(calls[0][1].body).topicName===WATCH_TOPIC,"topic");
 assert(db.row.watch_history_id==="500","cursor kept");
 assert(db.row.watch_expires_at===new Date(NOW+7*86400000).toISOString(),"expiry saved");
 const sel=db.log[0];
 assert(sel.filters.some((f:any)=>f[0]==="eq"&&f[1]==="mailbox"&&f[2]===MAILBOX),"filters mailbox");
 assert(sel.filters.some((f:any)=>f[0]==="lt"&&f[2]===new Date(NOW+RENEW_WINDOW_MS).toISOString()),"window");
});

Deno.test("expired access token: refreshes, re-encrypts, uses new revision, sets cursor from Google when absent",async()=>{
 const token={access_token:"old",refresh_token:"rt",expires_at:NOW-1};
 const db=fakeDb({owner_id:OWNER,mailbox:MAILBOX,encrypted_token:await seal(token,SECRET,OWNER),revision:"r1",watch_history_id:null});
 const urls:string[]=[];
 const fetchFn=(async(url:string,init:any)=>{urls.push(url);
  if(url.includes("oauth2"))return res(200,{access_token:"new",expires_in:3599});
  assert(init.headers.Authorization==="Bearer new","new access token used");
  return res(200,{historyId:"77",expiration:String(NOW+7*86400000)});}) as any;
 const out=await renewDue({db,clientId:"c",secret:SECRET,fetchFn,now:()=>NOW});
 assert(out.renewed===1,"renewed");
 assert(urls.length===2,"refresh then watch");
 assert(db.row.revision!=="r1","revision rotated");
 const t=await unseal(db.row.encrypted_token,SECRET,OWNER);
 assert(t.access_token==="new"&&t.refresh_token==="rt","token re-sealed, refresh token preserved");
 assert(db.row.watch_history_id==="77","cursor from Google historyId");
});

Deno.test("invalid_grant: reported, nothing written",async()=>{
 const token={access_token:"old",refresh_token:"rt",expires_at:NOW-1};
 const enc=await seal(token,SECRET,OWNER);
 const db=fakeDb({owner_id:OWNER,mailbox:MAILBOX,encrypted_token:enc,revision:"r1",watch_history_id:"5"});
 const fetchFn=(async()=>res(400,{error:"invalid_grant"})) as any;
 const out=await renewDue({db,clientId:"c",secret:SECRET,fetchFn,now:()=>NOW});
 assert(out.renewed===0&&out.failed[0].stage==="refresh expired","failure stage");
 assert(db.row.encrypted_token===enc&&db.row.revision==="r1","no write");
});

Deno.test("watch refused or token sealed for another mailbox/owner: no write",async()=>{
 const token={access_token:"at",refresh_token:"rt",expires_at:NOW+3600_000};
 const db=fakeDb({owner_id:OWNER,mailbox:MAILBOX,encrypted_token:await seal(token,SECRET,"someone-else"),revision:"r1",watch_history_id:"5"});
 let called=false;
 const out=await renewDue({db,clientId:"c",secret:SECRET,fetchFn:(async()=>{called=true;return res(200,{});}) as any,now:()=>NOW});
 assert(out.failed.length===1&&!called,"AAD mismatch blocks before any Google call");
 const db2=fakeDb({owner_id:OWNER,mailbox:MAILBOX,encrypted_token:await seal(token,SECRET,OWNER),revision:"r1",watch_history_id:"5"});
 const out2=await renewDue({db:db2,clientId:"c",secret:SECRET,fetchFn:(async()=>res(403,{})) as any,now:()=>NOW});
 assert(out2.failed[0].stage==="watch HTTP 403"&&db2.row.watch_expires_at===undefined,"refused watch not saved");
});

Deno.test("constant-time key comparison",()=>{
 assert(sameKey("a".repeat(40),"a".repeat(40)),"equal");
 assert(!sameKey("a".repeat(40),"a".repeat(39)+"b"),"diff");
 assert(!sameKey("a".repeat(40),"a".repeat(41)),"length");
});
