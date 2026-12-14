import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"600","Cache-Control":"no-store"};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 let stage="request",action="unknown";const started=Date.now();
 const deadline=AbortSignal.timeout(18000);
 const boundedFetch:typeof fetch=(input,init)=>fetch(input,{...init,signal:AbortSignal.any([deadline,AbortSignal.timeout(8000),...(init?.signal?[init.signal]:[])])});
 const unavailable=()=>{console.warn(JSON.stringify({event:"station_unavailable",action,stage,elapsed_ms:Date.now()-started}));return json({error:"الخادم مشغول مؤقتاً — أعد المحاولة دون تغيير PIN",code:"STATION_TIMEOUT",stage},503);};
 try{
  const raw=await req.text();if(raw.length>1000000)return json({error:"Report too large"},413);
  const b=JSON.parse(raw);action=["workers","report","login"].includes(b.action)?b.action:"unknown";
  if(typeof b.key!=="string"||b.key.length>128||typeof b.token!=="string"||!(/^[0-9a-f]{64}$/).test(b.token))return json({error:"الحاسوب غير موثق"},403);
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:boundedFetch}});
  const args={p_key:b.key,p_token:b.token};
  if(b.action==="workers"){stage="workers";const {data,error}=await admin.rpc("dtf_switch_workers",args);return error?(error.code==="42501"?json({error:"الحاسوب غير موثق أو غير متاح"},403):unavailable()):json(data);}
  if(b.action==="report"){stage="report";const reportArgs={...args,p_collector:String(b.collector||"pc").slice(0,80),p_live:b.live||[],p_runs:b.runs||[]};const envelope=await admin.rpc("dtf_switch_report_envelope",reportArgs);if(!envelope.error)return json(envelope.data);const {data,error}=envelope.error.code==="PGRST202"?await admin.rpc("dtf_switch_report",reportArgs):{data:null,error:envelope.error};if(!error){let events:string[]=[];try{const {data:lease}=await admin.from("dtf_machine_live").select("printer_key").eq("printer_key",b.key).gt("lease_until",new Date().toISOString()).limit(1);if(lease?.length)events=[b.key];}catch(_){/* mode événements facultatif */}return json({acked:data||[],events});}if(error.code==="42501")return json({error:"الحاسوب غير موثق"},403);if(error.code==="P0001"||/^(22|23)/.test(error.code||"")){console.warn(JSON.stringify({event:"station_report_rejected",code:error.code,elapsed_ms:Date.now()-started}));return json({error:"قراءة تحتاج مراجعة؛ حُفظت في سجل الحاسوب",code:"REPORT_REJECTED"},409);}return unavailable();}
  if(b.action!=="login"||typeof b.worker!=="string"||!(/^[0-9a-f-]{36}$/i).test(b.worker)||typeof b.pin!=="string"||!(/^[0-9]{4,6}$/).test(b.pin))return json({error:"البيانات غير صحيحة"},400);
  stage="pin";const {data:check,error:ce}=await admin.rpc("dtf_switch_pin_check",{...args,p_worker:b.worker,p_pin:b.pin});
  if(ce)return unavailable();
  if(!check?.ok)return json({error:check?.locked?"تم حظر المحاولات مؤقتاً لمدة 15 دقيقة":"رمز PIN غير صحيح أو الحساب غير متاح"},check?.locked?429:403);
  stage="account";const {data:account,error:ae}=await admin.auth.admin.getUserById(b.worker);
  if(ae)return ae.status===404?json({error:"الحساب غير متاح"},403):unavailable();
  if(!account?.user?.email)return json({error:"الحساب غير متاح"},403);
  stage="session_create";const {data:link,error:le}=await admin.auth.admin.generateLink({type:"magiclink",email:account.user.email});
  if(le||!link?.properties?.hashed_token)return unavailable();
  const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:boundedFetch}});
  stage="session_verify";const {data:session,error:se}=await client.auth.verifyOtp({token_hash:link.properties.hashed_token,type:"email"});
  if(se)return unavailable();
  if(session.user?.id!==b.worker||!session.session)return json({error:"تعذر التحقق من الجلسة"},403);
  stage="final_check";const {data:roster,error:re}=await admin.rpc("dtf_switch_workers",args);
  if(re)return unavailable();
  if(!roster?.workers?.some((w:{id:string})=>w.id===b.worker))return json({error:"الحساب أو الحاسوب غير متاح"},403);
  console.log(JSON.stringify({event:"station_login_ok",elapsed_ms:Date.now()-started}));
  return json({access_token:session.session.access_token,refresh_token:session.session.refresh_token});
 }catch(_){return unavailable();}
});