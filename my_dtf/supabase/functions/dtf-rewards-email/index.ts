// Server-only transactional rewards mail. No credentials or recipients in source.
Deno.serve(async (req: Request) => {
  const out=(status:number,data:object)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  if(req.method!=="POST") return out(405,{error:"method_not_allowed"});
  const guard=Deno.env.get("NEXUS_REWARDS_EMAIL_WORKER_SECRET");
  const key=Deno.env.get("RESEND_REWARDS_API_KEY");
  const url=Deno.env.get("SUPABASE_URL");
  const dbKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!guard||guard.length<32||!key||!url||!dbKey) return out(503,{error:"not_configured"});
  const supplied=req.headers.get("Authorization")||"";
  const expected="Bearer "+guard;
  if(supplied.length!==expected.length)return out(401,{error:"unauthorized"});
  let diff=0;for(let i=0;i<expected.length;i++)diff|=supplied.charCodeAt(i)^expected.charCodeAt(i);
  if(diff!==0)return out(401,{error:"unauthorized"});
  const rpc=async(name:string,body:object)=>{
    const r=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:dbKey,Authorization:"Bearer "+dbKey,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error("database_rpc_failed");return r.json();
  };
  try{
    const jobs=await rpc("dtf_rewards_email_claim",{p_limit:5});
    let accepted=0,failed=0;
    for(const j of jobs){
      let result="retry",provider:string|null=null;
      try{
        const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"nexus-rewards/"+j.id},body:JSON.stringify({
          from:"Debieb Graphic <rewards@debiebgraphicpro.com>",to:[j.recipient],
          subject:"Debieb Graphic — مكافأة جديدة / Nouvelle récompense",
          html:'<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;color:#173528"><h2>Debieb Graphic · NEXUS Rewards</h2><p dir="rtl">تهانينا! لديك مكافأة جديدة في محفظتك. سجّل الدخول إلى حسابك للاطلاع عليها وشروطها.</p><p>Félicitations ! Une nouvelle récompense est disponible dans votre portefeuille. Connectez-vous pour consulter ses conditions.</p><p><a style="display:inline-block;background:#168447;color:white;padding:12px 18px;border-radius:8px;text-decoration:none" href="https://debiebgraphicpro.com/#/rewards">Mes récompenses / مكافآتي</a></p><p style="font-size:12px">Vous pouvez désactiver ces notifications dans votre centre de récompenses. يمكنك تعطيل رسائل المكافآت من حسابك.</p></div>'
        }),signal:AbortSignal.timeout(12000)});
        const data=await r.json().catch(()=>({}));
        if(r.ok&&typeof data.id==="string"){result="accepted";provider=data.id;}
        else if(r.status>=400&&r.status<500&&![408,429].includes(r.status)&&!(r.status===409&&data.name==="concurrent_idempotent_requests"))result="dead";
      }catch(_){/* Retry with the same idempotency key inside the bounded window. */}
      await rpc("dtf_rewards_email_finish",{p_id:j.id,p_claim:j.claim_token,p_result:result,p_provider:provider});
      if(result==="accepted")accepted++;else failed++;
    }
    return out(200,{accepted,failed});
  }catch(_){return out(500,{error:"worker_failed"});}
});
