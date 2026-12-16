import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "jsr:@supabase/supabase-js@2";
import {createRemoteJWKSet,jwtVerify} from "npm:jose@6.1.0";
const AUD="https://rgvstogngayhbyvijrbd.supabase.co/functions/v1/dtf-gmail-push";
const EMAIL="debieb-gmail-push@river-hold-517917-k4.iam.gserviceaccount.com";
const SUB="projects/river-hold-517917-k4/subscriptions/debieb-gmail-events.-sub";
const MAILBOX="charuadejsi@gmail.com";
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
  if(typeof data!=="string"||data.length>2048||!/^[A-Za-z0-9+/_-]+={0,2}$/.test(data))return response(400);
  const decoded=JSON.parse(atob(data.replace(/-/g,"+").replace(/_/g,"/")));
  if(decoded.emailAddress!==MAILBOX||typeof decoded.historyId!=="string"||!/^[1-9][0-9]{0,19}$/.test(decoded.historyId))return response(400);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const r=await db.from("dtf_gmail_push_events").upsert({history_id:decoded.historyId},{onConflict:"history_id",ignoreDuplicates:true});
  if(r.error)return response(503);
  return response(204);
 }catch{return response(400);}
});