// Creates the account and sends the invitation to new senders of classified print requests.
// Same gate and journal as the manual button (one row per address, never retried blindly).
import {MAILBOX} from "./connection.ts";
import {accessToken} from "./token.ts";
import {onboardClient,resendInvitation} from "../dtf-gmail-preview/onboarding.ts";

// Machine addresses are never clients.
const BLOCKED=/^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster|notifications?|drive-shares[a-z-]*)([-+.@_])|@(.+\.)?(wetransfer|google)\.com$/i;
export const blocked=(email:string)=>BLOCKED.test(email);
const PER_RUN=6,MAX_TRIES=20,DAY=86400000;
type Deps={db:any;clientId:string;secret:string;fetchFn?:typeof fetch;now?:()=>number;onboard?:typeof onboardClient;auth?:typeof accessToken;resend?:typeof resendInvitation};

export async function autoOnboard({db,clientId,secret,fetchFn=fetch,now=Date.now,onboard=onboardClient,auth=accessToken,resend=resendInvitation}:Deps){
 const cfg=await db.from("dtf_gmail_auto").select("enabled,since,daily_cap").eq("id",1).maybeSingle();
 if(cfg.error)throw Error("auto settings");
 if(!cfg.data?.enabled)return {sent:0,reason:"disabled"};
 const reminded=await remind(db,now,resend);
 // Algiers is UTC+1 all year.
 const today=new Date(Math.floor((now()+3600000)/DAY)*DAY-3600000).toISOString();
 const done=await db.from("dtf_gmail_onboarding").select("id").gte("created_at",today);
 if(done.error)throw Error("auto journal");
 let left=Math.min(PER_RUN,cfg.data.daily_cap-(done.data||[]).length);
 if(left<=0)return {sent:0,reason:"daily_cap",reminded};
 const from=new Date(Math.max(Date.parse(cfg.data.since),now()-6*DAY)).toISOString();
 const inbox=await db.from("dtf_gmail_inbox").select("message_id,sender").eq("mailbox",MAILBOX).gte("sent_at",from).order("sent_at",{ascending:true}).limit(500);
 if(inbox.error)throw Error("auto inbox");
 const first=new Map<string,string>();
 for(const m of inbox.data||[])if(!first.has(m.sender)&&m.sender!==MAILBOX&&!blocked(m.sender))first.set(m.sender,m.message_id);
 if(!first.size)return {sent:0,reminded};
 const known=await db.from("dtf_gmail_onboarding").select("sender").in("sender",[...first.keys()]);
 if(known.error)throw Error("auto journal");
 for(const k of known.data||[])first.delete(k.sender);
 let get:((stage:string,path:string,params:Record<string,string>)=>Promise<any>)|null=null,owner="",sent=0,tries=0;
 for(const [email,id] of first){
  if(left<=0||tries>=MAX_TRIES)break;
  // Only people without any account: existing clients receive nothing.
  const account=await db.rpc("dtf_gmail_find_account",{p_email:email});
  if(account.error)throw Error("auto lookup");
  if(account.data?.length)continue;
  if(!get){
   const row=await db.from("dtf_gmail_connections").select("owner_id,encrypted_token,revision").eq("mailbox",MAILBOX).limit(1).maybeSingle();
   if(row.error||!row.data)throw Error("auto connection");
   owner=row.data.owner_id;
   const {token}=await auth(db,row.data,clientId,secret,fetchFn,now);
   get=async(_stage,path,params)=>{
    const url=new URL("https://gmail.googleapis.com/gmail/v1/users/me/"+path);url.search=new URLSearchParams(params).toString();
    const r=await fetchFn(url.href,{method:"GET",headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error("Gmail HTTP "+r.status);
    return await r.json();
   };
  }
  tries++;
  try{
   const r=await onboard({confirmed:true,id},get,db,{id:owner},undefined);
   if((r.body as {onboarded?:boolean}).onboarded){sent++;left--;}
  }catch(e){console.warn("gmail auto onboarding skipped",e instanceof Error?e.message:"unknown");}
  await new Promise(done=>setTimeout(done,600)); // provider rate limit
 }
 return {sent,reminded};
}

// One automatic reminder, with a new link, to an invited client still not activated 24 h later.
// The row is claimed before sending, so a failure is never retried blindly.
async function remind(db:any,now:()=>number,resend:typeof resendInvitation){
 const due=await db.from("dtf_gmail_onboarding").select("id,sender,client_id").eq("state","sent").eq("new_client",true).is("reminded_at",null)
  .lt("updated_at",new Date(now()-DAY).toISOString()).gte("created_at",new Date(now()-7*DAY).toISOString()).order("created_at",{ascending:true}).limit(PER_RUN);
 if(due.error)throw Error("reminder journal");
 let count=0;
 for(const row of due.data||[]){
  const claim=await db.from("dtf_gmail_onboarding").update({reminded_at:new Date(now()).toISOString()}).eq("id",row.id).is("reminded_at",null).select("id").maybeSingle();
  if(claim.error||!claim.data||blocked(row.sender)||row.sender===MAILBOX||!row.client_id)continue;
  // A disabled or deleted client receives nothing.
  const p=await db.from("dtf_profiles").select("active,deleted_at").eq("id",row.client_id).maybeSingle();
  if(p.error||!p.data||p.data.active!==true||p.data.deleted_at)continue;
  try{const r=await resend({sender:row.sender,confirmed:true},db,true);if((r.body as {resent?:boolean}).resent)count++;}
  catch(e){console.warn("gmail reminder skipped",e instanceof Error?e.message:"unknown");}
  await new Promise(done=>setTimeout(done,600));
 }
 return count;
}
