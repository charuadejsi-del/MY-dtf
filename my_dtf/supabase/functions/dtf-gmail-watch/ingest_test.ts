import {ingestNew,LEASE_MS} from "./ingest.ts";
import {MAILBOX,seal} from "./connection.ts";
const assert=(c:unknown,m:string)=>{if(!c)throw Error(m);};
const SECRET="s",OWNER="00000000-0000-0000-0000-000000000001",NOW=1_800_000_000_000;
const b64=(s:string)=>btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g,"-").replace(/\//g,"_");
// Synthetic senders on reserved .test domains.
const A="buyer-a@shop.test",B="friend-b@home.test",C="studio-c@shop.test";

// In-memory double for the few Supabase calls the worker makes.
function fakeDb(conn:any){
 const inbox:any[]=[],events=[{mailbox:MAILBOX,history_id:"95",processed_at:null},{mailbox:MAILBOX,history_id:"500",processed_at:null},{mailbox:"old-box@mail.test",history_id:"10",processed_at:null}];
 const db:any={conn,inbox,events,from(table:string){
  const q:any={op:"select",f:[] as any[],v:null};
  const c:any={
   select(){return c;},update(v:any){q.op="update";q.v=v;return c;},upsert(v:any){q.op="upsert";q.v=v;return c;},
   eq(k:string,v:any){q.f.push((r:any)=>r[k]===v);return c;},is(k:string,v:any){q.f.push((r:any)=>r[k]===v);return c;},
   in(k:string,v:any[]){q.f.push((r:any)=>v.includes(r[k]));return c;},lte(k:string,v:string){q.f.push((r:any)=>BigInt(r[k])<=BigInt(v));return c;},
   or(expr:string){const at=expr.split(".lt.")[1];q.f.push((r:any)=>!r.ingest_lease_until||r.ingest_lease_until<at);return c;},
   maybeSingle(){return run(true);},then(a:any,b:any){return run(false).then(a,b);},
  };
  const rows=()=>table==="dtf_gmail_connections"?[db.conn]:table==="dtf_gmail_inbox"?inbox:table==="dtf_gmail_push_events"?events:[];
  const run=async(single:boolean)=>{
   const hit=rows().filter(r=>q.f.every((f:any)=>f(r)));
   if(q.op==="upsert"){if(!inbox.some(r=>r.message_id===q.v.message_id))inbox.push(q.v);return {data:null,error:null};}
   if(q.op==="update")for(const r of hit)Object.assign(r,q.v);
   return {data:single?(hit[0]||null):hit,error:null};
  };
  return c;
 }};
 return db;
}
function gmail(opts:{historyStatus?:number}={}){
 const H=(from:string,subject:string)=>[{name:"From",value:from},{name:"Subject",value:subject}];
 const msgs:Record<string,any>={
  m1:{id:"m1",internalDate:String(NOW-60000),labelIds:["INBOX"],snippet:"Commande DTF 30x40 quantité 10",payload:{mimeType:"multipart/mixed",headers:H("Buyer A <"+A+">","Commande"),parts:[{mimeType:"text/plain",filename:"",body:{size:30}},{mimeType:"image/png",filename:"logo.png",body:{size:5000,attachmentId:"a1"}}]}},
  m2:{id:"m2",internalDate:String(NOW-50000),labelIds:["INBOX"],snippet:"On se voit demain ?",payload:{mimeType:"text/plain",headers:H(B,"Salut"),body:{size:20}}},
  m3:{id:"m3",internalDate:String(NOW-40000),labelIds:["INBOX"],snippet:"Voici le fichier",payload:{mimeType:"multipart/mixed",headers:H(C,"Fichier"),parts:[{mimeType:"image/png",filename:"carte_UV_DTF.png",body:{size:9000,attachmentId:"a3"}}]}},
  m4:{id:"m4",internalDate:String(NOW-30000),labelIds:["INBOX"],snippet:"DTF",payload:{mimeType:"text/plain",headers:H("Bot <noreply@github.com>","DTF build"),body:{size:3}}},
  m5:{id:"m5",internalDate:String(NOW-20000),labelIds:["SPAM","INBOX"],snippet:"DTF promo",payload:{mimeType:"text/plain",headers:H("promo@spam.test","DTF"),body:{size:3}}},
 };
 const calls:string[]=[];
 const fetchFn=(async(url:string)=>{
  const u=new URL(url);calls.push(u.pathname.split("/me/")[1]+(u.searchParams.get("q")?"?q="+u.searchParams.get("q"):""));
  const ok=(b:unknown)=>new Response(JSON.stringify(b),{status:200});
  if(u.pathname.endsWith("/history")){if(opts.historyStatus)return new Response("{}",{status:opts.historyStatus});return ok({history:[{messagesAdded:[{message:{id:"m1"}},{message:{id:"m2"}}]},{messagesAdded:[{message:{id:"m3"}},{message:{id:"m4"}},{message:{id:"m5"}}]}],historyId:"500"});}
  if(u.pathname.endsWith("/profile"))return ok({historyId:"777"});
  if(u.pathname.endsWith("/messages"))return ok({messages:u.searchParams.get("q")==="newer_than:14d"?[{id:"m1"},{id:"m3"}]:[{id:"m3"}]});
  const id=u.pathname.split("/").pop()!;
  if(u.searchParams.get("fields")?.startsWith("payload("))return ok({payload:{mimeType:"text/plain",filename:"",body:{size:30,data:b64(msgs[id].snippet)}}});
  return msgs[id]?ok(msgs[id]):new Response("{}",{status:404});
 }) as any;
 return {fetchFn,calls};
}
async function conn(extra:any={}){return {owner_id:OWNER,mailbox:MAILBOX,revision:"r1",encrypted_token:await seal({access_token:"at",refresh_token:"rt",expires_at:NOW+3600_000},SECRET,OWNER),watch_history_id:"90",ingest_history_id:null,ingest_backfilled_at:"2026-12-01T00:00:00Z",ingest_lease_until:null,...extra};}

Deno.test("stores only workshop mail, advances cursor, marks notifications, releases lease",async()=>{
 const db=fakeDb(await conn());const g=gmail();
 const r=await ingestNew({db,clientId:"c",secret:SECRET,fetchFn:g.fetchFn,now:()=>NOW});
 assert(r.status==="done"&&r.stored===2,"two stored: "+JSON.stringify(r));
 const ids=db.inbox.map((x:any)=>x.message_id).sort().join();assert(ids==="m1,m3","m1 (DTF text) and m3 (UV DTF file name) only, got "+ids);
 const m1=db.inbox.find((x:any)=>x.message_id==="m1");
 assert(m1.sender===A&&m1.quantity===10&&m1.width_cm===30&&m1.file_names[0]==="logo.png","m1 fields "+JSON.stringify(m1));
 assert(db.inbox.find((x:any)=>x.message_id==="m3").services[0]==="uvdtf","uv dtf");
 assert(db.conn.ingest_history_id==="500"&&db.conn.ingest_lease_until===null,"cursor + lease");
 assert(db.events[0].processed_at&&db.events[1].processed_at&&!db.events[2].processed_at,"only this mailbox's events <= cursor processed");
 assert(g.calls[0].startsWith("history"),"starts from history");
});
Deno.test("second run with the same notifications creates no duplicate",async()=>{
 const db=fakeDb(await conn());
 await ingestNew({db,clientId:"c",secret:SECRET,fetchFn:gmail().fetchFn,now:()=>NOW});
 db.conn.ingest_history_id="90";
 const g=gmail();const r=await ingestNew({db,clientId:"c",secret:SECRET,fetchFn:g.fetchFn,now:()=>NOW});
 assert(db.inbox.length===2&&r.stored===0,"no duplicate");
 assert(!g.calls.includes("messages/m1")&&!g.calls.includes("messages/m3"),"known messages are not fetched again");
});
Deno.test("busy lease or missing push cursor: nothing read",async()=>{
 const busy=fakeDb(await conn({ingest_lease_until:new Date(NOW+LEASE_MS).toISOString()}));const g=gmail();
 const r=await ingestNew({db:busy,clientId:"c",secret:SECRET,fetchFn:g.fetchFn,now:()=>NOW});
 assert(r.status==="skipped"&&g.calls.length===0,"busy");
 const none=fakeDb(await conn({watch_history_id:null}));
 const r2=await ingestNew({db:none,clientId:"c",secret:SECRET,fetchFn:gmail().fetchFn,now:()=>NOW});
 assert(r2.reason==="push_not_active"&&none.conn.ingest_lease_until===null,"no cursor, lease released");
});
Deno.test("first run backfills 14 days once; expired cursor falls back to 7 days",async()=>{
 const db=fakeDb(await conn({ingest_backfilled_at:null}));const g=gmail();
 await ingestNew({db,clientId:"c",secret:SECRET,fetchFn:g.fetchFn,now:()=>NOW});
 assert(g.calls.includes("messages?q=newer_than:14d")&&db.conn.ingest_backfilled_at,"backfill done and recorded");
 const old=fakeDb(await conn());const h=gmail({historyStatus:404});
 const r=await ingestNew({db:old,clientId:"c",secret:SECRET,fetchFn:h.fetchFn,now:()=>NOW});
 assert(h.calls.includes("messages?q=newer_than:7d")&&r.cursor==="777"&&old.inbox.length===1,"fallback + cursor from profile");
});
Deno.test("Gmail failure: cursor not advanced, lease released, error reported",async()=>{
 const db=fakeDb(await conn());
 const fetchFn=(async()=>new Response("{}",{status:500})) as any;
 let threw=false;try{await ingestNew({db,clientId:"c",secret:SECRET,fetchFn,now:()=>NOW});}catch{threw=true;}
 assert(threw&&db.conn.ingest_history_id===null&&db.conn.ingest_lease_until===null&&!db.events[0].processed_at,"safe failure");
});
