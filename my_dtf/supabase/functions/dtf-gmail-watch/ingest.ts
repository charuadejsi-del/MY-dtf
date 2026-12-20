// Automatic intake: reads new INBOX messages since the intake cursor, keeps only Debieb Graphic work.
// Read-only Gmail access; email content is data, never instructions; attachments are never downloaded.
import {MAILBOX} from "./connection.ts";
import {accessToken} from "./token.ts";
import {previewMessage,messageFields,canReadText,plainText,textFields} from "./preview.mjs";
import {senderEmail,allFiles} from "./import-core.mjs";
import {classifyMail} from "./classify.mjs";

const HISTORY=/^[1-9][0-9]{0,19}$/,ID=/^[A-Za-z0-9_-]{1,200}$/;
export const LEASE_MS=90000,MAX_MESSAGES=60,BACKFILL_QUERY="newer_than:14d";
type Deps={db:any;clientId:string;secret:string;fetchFn?:typeof fetch;now?:()=>number};
export type IngestOutcome={status:"done"|"skipped"|"partial";reason?:string;seen:number;stored:number;cursor?:string};
const later=(a:string,b:string)=>BigInt(a)>=BigInt(b)?a:b;

export async function ingestNew({db,clientId,secret,fetchFn=fetch,now=Date.now}:Deps):Promise<IngestOutcome>{
 const at=new Date(now()).toISOString();
 // Single worker at a time: atomic lease on the connection row.
 const claim=await db.from("dtf_gmail_connections").update({ingest_lease_until:new Date(now()+LEASE_MS).toISOString()})
  .eq("mailbox",MAILBOX).or(`ingest_lease_until.is.null,ingest_lease_until.lt.${at}`)
  .select("owner_id,encrypted_token,revision,watch_history_id,ingest_history_id,ingest_backfilled_at").maybeSingle();
 if(claim.error)throw Error("connection storage");
 const row=claim.data;
 if(!row)return {status:"skipped",reason:"busy_or_not_connected",seen:0,stored:0};
 const release=(values:Record<string,unknown>={})=>db.from("dtf_gmail_connections").update({ingest_lease_until:null,...values}).eq("owner_id",row.owner_id).eq("mailbox",MAILBOX);
 try{
  const start=row.ingest_history_id||row.watch_history_id;
  if(!start||!HISTORY.test(start)){await release();return {status:"skipped",reason:"push_not_active",seen:0,stored:0};}
  const {token}=await accessToken(db,row,clientId,secret,fetchFn,now);
  const get=async(path:string,params:Record<string,string>)=>{
   const url=new URL("https://gmail.googleapis.com/gmail/v1/users/me/"+path);url.search=new URLSearchParams(params).toString();
   const r=await fetchFn(url.href,{method:"GET",headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
   if(!r.ok){const e=new Error("Gmail HTTP "+r.status);Object.assign(e,{status:r.status});throw e;}
   return await r.json();
  };
  const ids:string[]=[];const add=(id:unknown)=>{if(typeof id==="string"&&ID.test(id)&&!ids.includes(id))ids.push(id);};
  let cursor=start;
  try{
   let page="";
   for(let i=0;i<5;i++){
    const h=await get("history",{startHistoryId:start,historyTypes:"messageAdded",labelId:"INBOX",maxResults:"100",...(page?{pageToken:page}:{})});
    for(const item of h.history||[])for(const added of item.messagesAdded||[])add(added?.message?.id);
    if(typeof h.historyId==="string"&&HISTORY.test(h.historyId))cursor=later(h.historyId,cursor);
    page=typeof h.nextPageToken==="string"?h.nextPageToken:"";if(!page)break;
   }
  }catch(e){
   // Cursor older than Gmail keeps: fall back to the last 7 days, then restart from the current mailbox state.
   if((e as {status?:number}).status!==404)throw e;
   const list=await get("messages",{labelIds:"INBOX",q:"newer_than:7d",maxResults:"50"});
   for(const m of list.messages||[])add(m?.id);
   const profile=await get("profile",{fields:"historyId"});
   if(typeof profile.historyId==="string"&&HISTORY.test(profile.historyId))cursor=profile.historyId;
  }
  const backfill=!row.ingest_backfilled_at;
  if(backfill){const list=await get("messages",{labelIds:"INBOX",q:BACKFILL_QUERY,maxResults:"50"});for(const m of list.messages||[])add(m?.id);}
  const batch=ids.slice(0,MAX_MESSAGES);
  const known=batch.length?await db.from("dtf_gmail_inbox").select("message_id").eq("mailbox",MAILBOX).in("message_id",batch):{data:[],error:null};
  if(known.error)throw Error("inbox storage");
  const skip=new Set((known.data||[]).map((k:{message_id:string})=>k.message_id));
  let stored=0,failed=false;
  for(const id of batch){
   if(skip.has(id))continue;
   let m:any;
   try{m=await get("messages/"+encodeURIComponent(id),{format:"full",fields:messageFields});}
   catch(e){if((e as {status?:number}).status===404)continue;failed=true;continue;}
   const p=previewMessage(m),sender=senderEmail(p.from),labels:string[]=Array.isArray(m.labelIds)?m.labelIds:[];
   if(p.automated||!sender||sender===MAILBOX||!labels.includes("INBOX")||labels.some(l=>["SPAM","TRASH","SENT","DRAFT"].includes(l)))continue;
   let body="";
   if(canReadText(m.payload)){try{body=plainText((await get("messages/"+encodeURIComponent(id),{format:"full",fields:textFields})).payload);}catch{/* snippet fallback */}}
   const text=body||String(m.snippet||"");
   const c=classifyMail({subject:p.subject,body:text,fileNames:allFiles(m.payload).map((f:{name:string})=>f.name)});
   if(!c.match)continue;
   const saved=await db.from("dtf_gmail_inbox").upsert({mailbox:MAILBOX,message_id:id,sender,from_header:p.from.slice(0,500),subject:p.subject.slice(0,500),sent_at:new Date(p.date||now()).toISOString(),text_preview:text.slice(0,1000),file_names:c.files,services:c.services,width_cm:c.width,height_cm:c.height,quantity:c.quantity},{onConflict:"mailbox,message_id",ignoreDuplicates:true});
   if(saved.error){failed=true;continue;}
   stored++;
  }
  if(ids.length>MAX_MESSAGES)failed=true; // remaining ids are read on the next run
  if(failed){await release();return {status:"partial",seen:batch.length,stored};}
  const done=await release({ingest_history_id:cursor,...(backfill?{ingest_backfilled_at:new Date(now()).toISOString()}:{})});
  if(done.error)throw Error("cursor save");
  await db.from("dtf_gmail_push_events").update({processed_at:new Date(now()).toISOString()}).eq("mailbox",MAILBOX).is("processed_at",null).lte("history_id",cursor);
  return {status:"done",seen:batch.length,stored,cursor};
 }catch(e){
  try{await release();}catch{}
  throw e;
 }
}
