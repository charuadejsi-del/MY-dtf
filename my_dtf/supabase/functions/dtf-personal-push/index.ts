// Recipient-specific wake signals. No personal event details or customer data are included in FCM.
const url = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const response = (code:number, body:unknown) => new Response(JSON.stringify(body), {status:code,headers:{"Content-Type":"application/json"}});
const db = (path:string, init:RequestInit={}) => fetch(url+"/rest/v1/"+path,{...init,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...init.headers}});
const enc = new TextEncoder();
function b64(data:Uint8Array) {return btoa(String.fromCharCode(...data)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")}
function json(v:unknown){return b64(enc.encode(JSON.stringify(v)))}
let cached:{token:string,expires:number}|null=null;
let project=""; // projet Firebase lu dans la clé du compte de service (secret FIREBASE_SERVICE_ACCOUNT)
async function oauth():Promise<string> {
  if(cached && Date.now()<cached.expires-60000) return cached.token;
  const raw=Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
  if(!raw) throw Error("missing_firebase_secret");
  const c=JSON.parse(raw);
  if(c.type!=="service_account" || !/^[a-z0-9-]{4,40}$/.test(String(c.project_id||"")) || !c.client_email || !c.private_key) throw Error("invalid_firebase_config");
  project=c.project_id;
  const der=Uint8Array.from(atob(c.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const now=Math.floor(Date.now()/1000);
  const jwt=json({alg:"RS256",typ:"JWT"})+"."+json({iss:c.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600});
  const sig=b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(jwt))));
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt+"."+sig})});
  if(!r.ok) throw Error("google_oauth_"+r.status);
  const v=await r.json(); if(!v.access_token) throw Error("missing_access_token");
  cached={token:v.access_token,expires:Date.now()+Number(v.expires_in||3600)*1000};
  return cached.token;
}
Deno.serve(async req=>{
  if(req.method!=="POST") return response(405,{error:"method"});
  const secret=req.headers.get("x-nexus-dispatch");
  if(!secret || secret.length>100) return response(401,{error:"unauthorized"});
  try {
    const a=await db("rpc/dtf_personal_push_claim",{method:"POST",body:JSON.stringify({p_secret:secret})});
    if(!a.ok) return response(401,{error:"unauthorized"});
    const claims=await a.json();
    const claim=Array.isArray(claims)?claims[0]:null;
    if(!claim || !/^[0-9a-f-]{36}$/i.test(claim.user_id) || !["client","pro"].includes(claim.app)) return response(401,{error:"unauthorized"});
    const access=await oauth(); // validate Google credentials even before a device registers
    const from=new Date(Date.now()-30*86400000).toISOString();
    const roles=claim.app==="client"?"eq.client":"in.(manager,designer,printer,counter,courier,presser)";
    const r=await db("dtf_personal_push_devices?select=token,dtf_profiles!inner(role,active)&user_id=eq."+encodeURIComponent(claim.user_id)+"&app=eq."+claim.app+"&dtf_profiles.role="+roles+"&dtf_profiles.active=eq.true&updated_at=gte."+encodeURIComponent(from)+"&limit=100");
    if(!r.ok) throw Error("devices_"+r.status);
    const tokens=[...new Set<string>((await r.json()).map((v:{token:string})=>v.token))];
    let sent=0,failed=0,removed=0;
    for(let i=0;i<tokens.length;i+=10) await Promise.all(tokens.slice(i,i+10).map(async token=>{
      try {
        const s=await fetch("https://fcm.googleapis.com/v1/projects/"+project+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},body:JSON.stringify({message:{token,data:{action:"nexus_personal_refresh_v1"},android:{priority:"HIGH",ttl:"120s",collapse_key:"nexus_personal_refresh"}}})});
        if(s.ok){sent++;return}
        const detail=await s.json().catch(()=>null);
        if(detail?.error?.details?.some((d:{errorCode?:string})=>d.errorCode==="UNREGISTERED")) {
          const del=await db("dtf_personal_push_devices?user_id=eq."+encodeURIComponent(claim.user_id)+"&app=eq."+claim.app+"&token=eq."+encodeURIComponent(token),{method:"DELETE"});if(del.ok)removed++;
        }
        failed++;
      } catch {failed++}
    }));
    return response(200,{oauth:true,devices:tokens.length,sent,failed,removed});
  } catch(e) {const code=e instanceof Error && /^(missing_firebase_secret|invalid_firebase_config|google_oauth_\d+|missing_access_token|devices_\d+)$/.test(e.message)?e.message:"dispatch_failed";return response(502,{error:code})}
});
