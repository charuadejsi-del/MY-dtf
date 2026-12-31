import {autoOnboard,blocked} from "./auto.ts";
const assert=(c:unknown,m="assert")=>{if(!c)throw Error(m);};
Deno.test("machine addresses are never invited",()=>{
 for(const e of ["noreply@example.com","no-reply@shop.dz","noreply@wetransfer.com","drive-shares-dm-noreply@google.com","mailer-daemon@x.com"])assert(blocked(e),e);
 for(const e of ["client@example.com","noreplyda.studio@gmail.com","contact@wetransfer.dz"])assert(!blocked(e),e);
});
Deno.test("disabled: nothing is read or sent",async()=>{
 const db={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{enabled:false},error:null})})})})};
 const r=await autoOnboard({db,clientId:"a",secret:"b",onboard:async()=>{throw Error("must not send");}});
 assert(r.sent===0&&r.reason==="disabled");
});
Deno.test("only new human senders without account or journal row, within the daily cap",async()=>{
 const inbox=["a@example.com","a@example.com","has-account@example.com","already@example.com","noreply@wetransfer.com","b@example.com","c@example.com"].map((sender,i)=>({sender,message_id:"m"+i}));
 const tables:Record<string,unknown>={dtf_gmail_auto:{enabled:true,since:"2026-01-01T00:00:00Z",daily_cap:2},dtf_gmail_inbox:inbox,dtf_gmail_connections:{owner_id:"admin"}};
 const db={
  from:(t:string)=>{let journalByDay=false,senders=false,reminder=false;const q:any={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,
   gte:()=>{journalByDay=t==="dtf_gmail_onboarding";return q;},is:()=>q,lt:()=>{reminder=true;return q;},in:()=>{senders=true;return q;},maybeSingle:async()=>({data:tables[t],error:null}),
   then:(ok:any)=>ok({data:reminder?[]:t==="dtf_gmail_onboarding"?(senders?[{sender:"already@example.com"}]:journalByDay?[]:[]):tables[t],error:null})};return q;},
  rpc:async(_n:string,a:{p_email:string})=>({data:a.p_email==="has-account@example.com"?[{id:"x"}]:[],error:null}),
 };
 const sent:string[]=[];
 const r=await autoOnboard({db,clientId:"a",secret:"b",auth:(async()=>({token:{access_token:"t"}})) as any,
  onboard:(async(raw:{id:string})=>{sent.push(raw.id);return {status:200,body:{onboarded:true}};}) as any});
 assert(r.sent===2,"cap");
 assert(sent.join()==="m0,m5","got "+sent.join());
});
Deno.test("reminder: claimed once, skips disabled clients and machine addresses",async()=>{
 const rows=[{id:1,sender:"a@example.com",client_id:"ok"},{id:2,sender:"noreply@wetransfer.com",client_id:"ok"},{id:3,sender:"off@example.com",client_id:"off"}];
 const claims:number[]=[];
 const db={from:(t:string)=>{let upd=false,id:any;const q:any={select:()=>q,order:()=>q,limit:()=>q,is:()=>q,lt:()=>q,gte:()=>q,in:()=>q,
  update:()=>{upd=true;return q;},eq:(c:string,v:unknown)=>{if(c==="id")id=v;return q;},
  maybeSingle:async()=>{if(t==="dtf_gmail_auto")return {data:{enabled:true,since:"2026-01-01T00:00:00Z",daily_cap:30},error:null};
   if(upd){claims.push(id);return {data:{id},error:null};}return {data:{active:id==="ok",deleted_at:null},error:null};},
  then:(ok:any)=>ok({data:t==="dtf_gmail_onboarding"&&!upd?rows:[],error:null})};return q;}};
 const sent:string[]=[];
 const r=await autoOnboard({db,clientId:"a",secret:"b",resend:(async(raw:{sender:string})=>{sent.push(raw.sender);return {status:200,body:{resent:true}};}) as any});
 assert(sent.join()==="a@example.com","got "+sent.join());
 assert(claims.length===3&&r.reminded===1);
});
