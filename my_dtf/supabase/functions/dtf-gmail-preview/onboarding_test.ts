// Gate of the manual "accept and send registration" button: what is accepted before any account work starts.
import {onboardClient} from "./onboarding.ts";
const assert=(c:unknown,m:string)=>{if(!c)throw Error(m);};
Deno.env.set("GMAIL_IMPORT_RESEND_API_KEY","test-only");
const NOW=Date.now();
// PDF only, "Dtf uv" in the subject, no quantity: rejected by the legacy rule alone.
const message={id:"m1",internalDate:String(NOW-60000),labelIds:["INBOX"],snippet:"Bonjour",payload:{mimeType:"multipart/mixed",headers:[{name:"From",value:"Buyer <buyer-a@shop.test>"},{name:"Subject",value:"Dtf uv"}],parts:[{mimeType:"application/pdf",filename:"design.pdf",body:{size:9000,attachmentId:"a1"}}]}};
const get=async()=>message;
function fakeDb(classified:boolean){
 const tables:string[]=[];
 return {tables,from(t:string){tables.push(t);const c:any={select(){return c;},eq(){return c;},
  maybeSingle:async()=>t==="dtf_gmail_inbox"?{data:classified?{message_id:"m1"}:null,error:null}
   :t==="dtf_gmail_onboarding"?{data:{id:"j1",state:"sent",new_client:false},error:null}:{data:null,error:null}};return c;}};
}
const user={id:"00000000-0000-0000-0000-000000000001"};

Deno.test("message shown by the automatic intake passes the gate (stops at the existing duplicate check here)",async()=>{
 const db=fakeDb(true);
 const r=await onboardClient({id:"m1",confirmed:true},get,db,user,null);
 assert(r.status===200&&r.body.duplicate===true,"passed the request gate: "+JSON.stringify(r));
 assert(db.tables.includes("dtf_gmail_inbox")&&db.tables.includes("dtf_gmail_onboarding"),"looked up intake then registry");
});
Deno.test("message neither classified nor matching the legacy rule stays rejected before any account work",async()=>{
 const db=fakeDb(false);
 const r=await onboardClient({id:"m1",confirmed:true},get,db,user,null);
 assert(r.status===400&&String(r.body.error).includes("non identifiée"),"rejected: "+JSON.stringify(r));
 assert(!db.tables.includes("dtf_gmail_onboarding"),"registry untouched");
});
Deno.test("manual confirmation is still required",async()=>{
 const r=await onboardClient({id:"m1",confirmed:false},get,fakeDb(true),user,null);
 assert(r.status===400,"confirmation required");
});
