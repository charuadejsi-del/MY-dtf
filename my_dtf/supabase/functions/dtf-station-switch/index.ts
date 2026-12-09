import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 try{
  const raw=await req.text();if(raw.length>1000000)return json({error:"Report too large"},413);
  const b=JSON.parse(raw);
  if(typeof b.key!=="string"||b.key.length>128||typeof b.token!=="string"||!(/^[0-9a-f]{64}$/).test(b.token))return json({error:"الحاسوب غير موثق"},403);
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const args={p_key:b.key,p_token:b.token};
  if(b.action==="workers"){const {data,error}=await admin.rpc("dtf_switch_workers",args);return error?json({error:"الحاسوب غير موثق أو غير متاح"},403):json(data);}
  if(b.action==="report"){const {data,error}=await admin.rpc("dtf_switch_report",{...args,p_collector:String(b.collector||"pc").slice(0,80),p_live:b.live||[],p_runs:b.runs||[]});return error?json({error:"تعذر تسجيل قراءة الآلة"},409):json({acked:data||[]});}
  if(b.action!=="login"||typeof b.worker!=="string"||!(/^[0-9a-f-]{36}$/i).test(b.worker)||typeof b.pin!=="string"||!(/^[0-9]{4,6}$/).test(b.pin))return json({error:"البيانات غير صحيحة"},400);
  const {data:check,error:ce}=await admin.rpc("dtf_switch_pin_check",{...args,p_worker:b.worker,p_pin:b.pin});
  if(ce||!check?.ok)return json({error:check?.locked?"تم حظر المحاولات مؤقتاً لمدة 15 دقيقة":"رمز PIN غير صحيح أو الحساب غير متاح"},check?.locked?429:403);
  const {data:account,error:ae}=await admin.auth.admin.getUserById(b.worker);
  if(ae||!account?.user?.email)return json({error:"الحساب غير متاح"},403);
  const {data:link,error:le}=await admin.auth.admin.generateLink({type:"magiclink",email:account.user.email});
  if(le||!link?.properties?.hashed_token)return json({error:"تعذر إنشاء جلسة آمنة"},503);
  const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:session,error:se}=await client.auth.verifyOtp({token_hash:link.properties.hashed_token,type:"email"});
  if(se||session.user?.id!==b.worker||!session.session)return json({error:"تعذر إنشاء جلسة آمنة"},503);
  const {data:roster,error:re}=await admin.rpc("dtf_switch_workers",args);
  if(re||!roster?.workers?.some((w:{id:string})=>w.id===b.worker))return json({error:"الحساب أو الحاسوب غير متاح"},403);
  return json({access_token:session.session.access_token,refresh_token:session.session.refresh_token});
 }catch(_){return json({error:"تعذر الاتصال بمحطة الطباعة"},500);}
});