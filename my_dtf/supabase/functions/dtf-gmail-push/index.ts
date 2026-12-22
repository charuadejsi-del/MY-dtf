import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "jsr:@supabase/supabase-js@2";
import {createRemoteJWKSet,jwtVerify} from "npm:jose@6.1.0";
const AUD="https://rgvstogngayhbyvijrbd.supabase.co/functions/v1/dtf-gmail-push";
const EMAIL="debieb-gmail-push@debieb-graphic-gmail.iam.gserviceaccount.com";
const SUB="projects/debieb-graphic-gmail/subscriptions/debieb-gmail-events-sub";
const MAILBOX="debiebdtf@gmail.com";
// Previous mailboxes: their remaining Google watch may still notify until it expires. Acknowledge and ignore (no retry storm).
const RETIRED=new Set(["debiebgraphic@gmail.com","charuadejsi@gmail.com"]);
const jwks=createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"),{timeoutDuration:5000});
const response=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async(req)=>{
 if(req.method!=="POST")return response(405);
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer ")||auth.length>8192)return response(401);
 try{
  const {payload}=await jwtVerify(auth.slice(7),jwks,{issuer:["https://accounts.google.com","accounts.google.com"],audience:AUD,algorithms:["RS256"],requiredClaims:["exp","iat","sub","email","email_verified"],clockTolerance:10});
  if(payload.email!==EMAIL||payload.email_verified!==true)return response(403);
 }catch{return response(401);}
 // Only an authenticated Google notification can enter the bounded event journal.
 try{
  const reader=req.body?.getReader();if(!reader)return response(400);
  let size=0;const chunks:Uint8Array[]=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();return response(413);}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  const body=JSON.parse(new TextDecoder().decode(bytes));
  if(body.subscription!==SUB)return response(403);
  const data=body.message?.data;
  if(typeof data!=="string"||data.length>2048||!/^[A-Za-z0-9+/_-]+={0,2}$/.test(data)){console.warn("gmail push: invalid data envelope");return response(400);}
  const normalized=data.replace(/-/g,"+").replace(/_/g,"/").replace(/=+$/,"");
  let decoded:any;
  try{decoded=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(normalized+"=".repeat((4-normalized.length%4)%4)),c=>c.charCodeAt(0))));}catch{console.warn("gmail push: data decode failed");return response(400);}
  if(typeof decoded?.emailAddress==="string"&&RETIRED.has(decoded.emailAddress.trim().toLowerCase()))return response(204);
  if(typeof decoded?.emailAddress!=="string"||decoded.emailAddress.trim().toLowerCase()!==MAILBOX){console.warn("gmail push: mailbox mismatch");return response(400);}
  const historyId=typeof decoded.historyId==="string"?decoded.historyId:Number.isSafeInteger(decoded.historyId)&&decoded.historyId>0?String(decoded.historyId):"";
  if(!/^[1-9][0-9]{0,19}$/.test(historyId)){console.warn("gmail push: invalid history identifier");return response(400);}
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const r=await db.from("dtf_gmail_push_events").upsert({mailbox:MAILBOX,history_id:historyId},{onConflict:"mailbox,history_id",ignoreDuplicates:true});
  if(r.error){console.warn('gmail push: journal write failed');return response(503);}
  // Start the intake worker right away without delaying Google's acknowledgement (cron dtf-gmail-ingest is the fallback).
  const kick=async()=>{try{const k=await db.from("dtf_gmail_cron_config").select("cron_key").eq("id",1).maybeSingle();if(typeof k.data?.cron_key==="string")await fetch(Deno.env.get("SUPABASE_URL")+"/functions/v1/dtf-gmail-watch",{method:"POST",headers:{"Content-Type":"application/json","x-cron-key":k.data.cron_key},body:'{"job":"ingest"}',signal:AbortSignal.timeout(60000)});}catch{console.warn('gmail push: intake start failed');}};
  // @ts-ignore EdgeRuntime is provided by the Supabase runtime
  if(typeof EdgeRuntime!=="undefined")EdgeRuntime.waitUntil(kick());else void kick();
  return response(204);
 }catch{console.warn('gmail push: invalid request or runtime failure');return response(503);}
});