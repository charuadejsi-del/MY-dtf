// Automatic Gmail watch renewal. Only renews an existing watch; never reads mail content.
import {MAILBOX,WATCH_TOPIC} from "./connection.ts";
import {accessToken} from "./token.ts";

export const RENEW_WINDOW_MS=2*86400000;
const HISTORY=/^[1-9][0-9]{0,19}$/;

type Deps={db:any;clientId:string;secret:string;fetchFn?:typeof fetch;now?:()=>number};
export type Outcome={due:number;renewed:number;failed:{stage:string}[]};

export async function renewDue({db,clientId,secret,fetchFn=fetch,now=Date.now}:Deps):Promise<Outcome>{
 const limit=new Date(now()+RENEW_WINDOW_MS).toISOString();
 const rows=await db.from("dtf_gmail_connections").select("owner_id,mailbox,encrypted_token,revision,watch_history_id").eq("mailbox",MAILBOX).not("watch_expires_at","is",null).lt("watch_expires_at",limit);
 if(rows.error)throw Error("connection storage");
 const out:Outcome={due:(rows.data||[]).length,renewed:0,failed:[]};
 for(const row of rows.data||[]){
  let stage="credential";
  try{
   stage="refresh";
   const {token,revision}=await accessToken(db,row,clientId,secret,fetchFn,now);
   stage="watch";
   const w=await fetchFn("https://gmail.googleapis.com/gmail/v1/users/me/watch",{method:"POST",headers:{Authorization:"Bearer "+token.access_token,"Content-Type":"application/json"},body:JSON.stringify({topicName:WATCH_TOPIC,labelIds:["INBOX"],labelFilterBehavior:"INCLUDE"}),signal:AbortSignal.timeout(15000)});
   if(!w.ok)throw Error("watch HTTP "+w.status);
   const watch=await w.json();
   if(typeof watch.historyId!=="string"||!HISTORY.test(watch.historyId)||!Number.isFinite(Number(watch.expiration))||Number(watch.expiration)<=now())throw Error("watch response");
   stage="save";
   // Renewal keeps the existing processing cursor; Google's historyId is used only when none exists yet.
   const saved=await db.from("dtf_gmail_connections").update({watch_history_id:row.watch_history_id||watch.historyId,watch_expires_at:new Date(Number(watch.expiration)).toISOString()}).eq("owner_id",row.owner_id).eq("revision",revision).select("owner_id").maybeSingle();
   if(saved.error||!saved.data)throw Error("watch save");
   out.renewed++;
  }catch(e){out.failed.push({stage:e instanceof Error?e.message:stage});}
 }
 return out;
}

export function sameKey(a:string,b:string){
 const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);
 let diff=x.length^y.length;
 for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x[i]??0)^(y[i]??0);
 return diff===0;
}
