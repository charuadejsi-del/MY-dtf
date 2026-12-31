import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "jsr:@supabase/supabase-js@2";
import {renewDue,sameKey} from "./renew.ts";
import {ingestNew} from "./ingest.ts";
import {autoOnboard} from "./auto.ts";
// Server-only worker (verify_jwt=false), authenticated by the cron key:
//  {} or {"job":"renew"} -> renew the Gmail watch before it expires (pg_cron dtf-gmail-watch-renew)
//  {"job":"ingest"}      -> read new INBOX messages into dtf_gmail_inbox (dtf-gmail-push, pg_cron dtf-gmail-ingest)
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req)=>{
 if(req.method!=="POST")return json({error:"POST uniquement"},405);
 const key=req.headers.get("x-cron-key")||"";
 if(key.length<32||key.length>256)return json({error:"clé invalide"},401);
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
 const cfg=await db.from("dtf_gmail_cron_config").select("cron_key").eq("id",1).maybeSingle();
 if(cfg.error||!cfg.data?.cron_key||!sameKey(key,cfg.data.cron_key))return json({error:"clé invalide"},401);
 const clientId=Deno.env.get("GMAIL_CLIENT_ID")?.trim(),secret=Deno.env.get("GMAIL_CLIENT_SECRET")?.trim();
 if(!clientId||!secret)return json({error:"configuration Gmail absente"},503);
 let job="renew";
 try{const raw=await req.text();if(raw.length>1024)return json({error:"requête trop longue"},413);if(raw.trim()){const b=JSON.parse(raw);if(b?.job==="ingest")job="ingest";else if(b?.job!==undefined&&b.job!=="renew")return json({error:"job invalide"},400);}}
 catch{return json({error:"JSON invalide"},400);}
 if(job==="ingest"){
  try{
   const r=await ingestNew({db,clientId,secret});
   // Invitations never block or fail the intake.
   let auto:unknown;
   try{auto=await autoOnboard({db,clientId,secret});}
   catch(e){console.warn("gmail auto onboarding failure",e instanceof Error?e.message:"unknown");auto={error:true};}
   return json({...r,auto},r.status==="partial"?502:200);
  }
  catch(e){console.warn("gmail ingest failure",e instanceof Error?e.message:"unknown");return json({error:"intake failed"},503);}
 }
 try{
  const r=await renewDue({db,clientId,secret});
  if(r.failed.length)console.warn("gmail watch renewal failures",JSON.stringify(r.failed));
  return json(r,r.failed.length?502:200);
 }catch{console.warn("gmail watch renewal: storage failure");return json({error:"stockage indisponible"},503);}
});
