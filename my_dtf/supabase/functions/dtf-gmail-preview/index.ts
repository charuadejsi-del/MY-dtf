import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "jsr:@supabase/supabase-js@2";
import {previewMessage, messageFields, canReadText, plainText, textFields} from "./preview.mjs";
import {importGmail} from "./import.ts";
import {deliverySuggestion,mailOrderCandidate} from "./import-core.mjs";
import {MAILBOX,seal,unseal,tokenRecord} from "./connection.ts";
const ORIGIN="https://admin.debiebgraphicpro.com";
const REDIRECT=ORIGIN+"/api/gmail/callback";
const SCOPE="https://www.googleapis.com/auth/gmail.readonly";
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const valid=(value:unknown)=>typeof value==="string"&&/^[A-Za-z0-9_-]{43,128}$/.test(value);
Deno.serve(async(req)=>{
 if(req.headers.get("Origin")!==ORIGIN)return json({error:"Origine interdite"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"POST uniquement"},405);
 let stage="session Admin";
 try{
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer "))return json({error:"Connexion Admin requise"},401);
  const sb=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:ue}=await sb.auth.getUser(auth.slice(7));
  if(ue||!user)return json({error:"Session invalide"},401);
  const {data:role,error:re}=await sb.rpc("dtf_my_role");
  if(re||role!=="admin")return json({error:"Accès réservé à un administrateur actif"},403);
  const id=Deno.env.get("GMAIL_CLIENT_ID")?.trim(),secret=Deno.env.get("GMAIL_CLIENT_SECRET")?.trim(),redirect=Deno.env.get("GMAIL_REDIRECT_URI")?.trim();
  const missing:string[]=[];
  if(!id)missing.push("GMAIL_CLIENT_ID absent");
  else if(!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id))missing.push("GMAIL_CLIENT_ID : format incorrect");
  if(!secret)missing.push("GMAIL_CLIENT_SECRET absent");
  if(!redirect)missing.push("GMAIL_REDIRECT_URI absent");
  else if(redirect!==REDIRECT)missing.push("GMAIL_REDIRECT_URI : adresse différente de celle attendue");
  if(missing.length)return json({error:"Configuration Gmail : "+missing.join(" ; ")},503);
  const raw=await req.text();if(raw.length>8192)return json({error:"Requête trop longue"},413);
  let body;try{body=JSON.parse(raw);}catch{return json({error:"JSON invalide"},400);}
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const readConnection=async()=>{const r=await db.from("dtf_gmail_connections").select("mailbox,encrypted_token,revision").eq("owner_id",user.id).maybeSingle();if(r.error)throw Error("connection storage");return r.data;};
  if(body?.action==="status"){
   const row=await readConnection();return json({connected:!!row,account:row?.mailbox||null});
  }
  if(body?.action==="disconnect"){
   const row=await readConnection();if(!row)return json({connected:false,revoked:true});
   const removed=await db.from("dtf_gmail_connections").delete().eq("owner_id",user.id).eq("revision",row.revision).select("owner_id").maybeSingle();
   if(removed.error||!removed.data)return json({error:"Connexion modifiée, réessayez."},409);
   let revoked=false;
   try{const t=await unseal(row.encrypted_token,secret!,user.id);const r=await fetch("https://oauth2.googleapis.com/revoke",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token:t.refresh_token}),signal:AbortSignal.timeout(10000)});revoked=r.ok;}catch{}
   return json({connected:false,revoked});
  }
  if(body?.action==="start"){
   if(!valid(body.state)||!valid(body.challenge))return json({error:"État OAuth invalide"},400);
   const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
   url.search=new URLSearchParams({client_id:id,redirect_uri:REDIRECT,response_type:"code",scope:SCOPE,access_type:"offline",prompt:"consent select_account",login_hint:MAILBOX,state:body.state,code_challenge:body.challenge,code_challenge_method:"S256"}).toString();
   return json({url:url.href});
  }
  let token:any, persistent=false, fresh=false;
  const requestToken=async(params:Record<string,string>)=>fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(params),signal:AbortSignal.timeout(15000)});
  if(body?.action==="preview"){
   if(!valid(body.verifier)||typeof body.code!=="string"||body.code.length<1||body.code.length>4096)return json({error:"Autorisation invalide"},400);
   stage="échange OAuth";
   const r=await requestToken({client_id:id!,client_secret:secret!,redirect_uri:REDIRECT,grant_type:"authorization_code",code:body.code,code_verifier:body.verifier});
   if(!r.ok)return json({error:"Google a refusé l’autorisation. Reconnectez Gmail."},400);
   const rawToken=await r.json();
   if(!String(rawToken.scope||"").split(" ").includes(SCOPE))return json({error:"Permission Gmail en lecture seule non accordée"},403);
   if(typeof rawToken.refresh_token!=="string"||!rawToken.refresh_token)return json({error:"Google n’a pas fourni d’autorisation durable. Reconnectez et acceptez le consentement."},409);
   token=tokenRecord(rawToken);fresh=true;
  }else if(body?.action==="sync"){
   stage="connexion Gmail enregistrée";
   const row=await readConnection();if(!row)return json({connected:false,requiresConnection:true});
   try{token=await unseal(row.encrypted_token,secret!,user.id);}catch{return json({connected:false,requiresConnection:true,reason:"credential_changed"});}
   if(!Number.isFinite(token.expires_at)||token.expires_at<Date.now()+90000||typeof token.access_token!=="string"){
    stage="renouvellement Gmail";
    const r=await requestToken({client_id:id!,client_secret:secret!,grant_type:"refresh_token",refresh_token:token.refresh_token});
    if(!r.ok){
     let reason="";try{reason=(await r.json()).error;}catch{}
     if(reason==="invalid_grant")return json({connected:false,requiresConnection:true,reason:"expired"});
     return json({error:"Google temporairement indisponible. Réessayez."},502);
    }
    const renewed=await r.json();
    if(renewed.scope&&!String(renewed.scope).split(" ").includes(SCOPE))return json({connected:false,requiresConnection:true,reason:"scope"});
    token=tokenRecord(renewed,token.refresh_token);
    const saved=await db.from("dtf_gmail_connections").update({encrypted_token:await seal(token,secret!,user.id),revision:crypto.randomUUID(),updated_at:new Date().toISOString()}).eq("owner_id",user.id).eq("revision",row.revision).select("owner_id").maybeSingle();
    if(saved.error||!saved.data)return json({error:"Connexion modifiée, réessayez."},409);
   }
   persistent=true;
  }else return json({error:"Action invalide"},400);
  const get=async(step:string,path:string,params?:Record<string,string>)=>{
   stage=step;
   const url=new URL("https://gmail.googleapis.com/gmail/v1/users/me/"+path);
   if(params)url.search=new URLSearchParams(params).toString();
   let r:Response;
   try{r=await fetch(url.href,{method:"GET",headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"},signal:AbortSignal.timeout(15000)});}catch(e){stage=step+" / "+(e instanceof Error&&["TimeoutError","AbortError"].includes(e.name)?"délai dépassé":"connexion réseau");throw e;}
   if(!r.ok){const e=new Error("Gmail API");Object.assign(e,{googleStatus:r.status});throw e;}
   try{return await r.json();}catch(e){stage=step+" / réponse JSON invalide";throw e;}
  };
  const profile=await get("profil Gmail","profile",{fields:"emailAddress"});
  if(String(profile.emailAddress||"").trim().toLowerCase()!==MAILBOX)return json({error:"Sélectionnez uniquement la boîte Gmail configurée pour Debieb Graphic."},403);
  if(fresh){
   const saved=await db.from("dtf_gmail_connections").upsert({owner_id:user.id,mailbox:MAILBOX,encrypted_token:await seal(token,secret!,user.id),revision:crypto.randomUUID(),updated_at:new Date().toISOString()},{onConflict:"owner_id"});
   if(saved.error)throw Error("connection storage");
   persistent=true;
  }
  const labels=await get("libellés Gmail","labels",{fields:"labels(id,name)"});
  const label=(labels.labels||[]).find((l:{name:string})=>l.name==="DEBIEB_COMMANDES");
  if(body.import){const r=await importGmail(body.import,profile,label,get,sb,user,auth);return json({...r.body,connected:persistent},r.status);}
  // The Admin explicitly requested mailbox discovery. No writes or automatic imports.
  const exclude="-from:(github.com) -from:(supabase.com) -from:(facebookmail.com) -from:(facebook.com)";
  const inbox=await get("recherche des fichiers Gmail","messages",{labelIds:"INBOX",q:"newer_than:7d has:attachment "+exclude,maxResults:"20"});
  const structured=await get("recherche des dimensions Gmail","messages",{labelIds:"INBOX",q:"newer_than:7d {largeur hauteur hautaure width height dimensions} {quantité quantite quantiqu qty pièces pieces} "+exclude,maxResults:"20"});
  const tagged=label?.id?await get("commandes étiquetées","messages",{labelIds:label.id,maxResults:"10"}):{messages:[]};
  const lanes=[inbox.messages||[],structured.messages||[],tagged.messages||[]];
  const ids:string[]=[];
  for(let i=0;i<20&&ids.length<24;i++)for(const lane of lanes){
   const id=lane[i]?.id;if(ids.length<24&&typeof id==="string"&&/^[a-z0-9_-]{1,200}$/i.test(id)&&!ids.includes(id))ids.push(id);
  }
  const messages=[];
  for(const messageId of ids){
   const m=await get("métadonnées des pièces jointes","messages/"+encodeURIComponent(messageId),{format:"full",fields:messageFields});
   const preliminary=previewMessage(m);
   if(preliminary.automated||preliminary.date<Date.now()-7*86400000)continue;
   let text="";
   if(canReadText(m.payload)){try{const raw=await get("texte du message","messages/"+encodeURIComponent(messageId),{format:"full",fields:textFields});text=plainText(raw.payload);}catch{/* Gmail snippet is the bounded fallback. */}}
   const candidate=previewMessage(m,text);
   const taggedMessage=!!label?.id&&Array.isArray(m.labelIds)&&m.labelIds.includes(label.id);
   if(!taggedMessage&&(!Array.isArray(m.labelIds)||!m.labelIds.includes("INBOX")))continue;
   if(!mailOrderCandidate(candidate,taggedMessage))continue;
   messages.push(candidate);
   if(messages.length>=20)break;
  }
  messages.sort((a,b)=>b.date-a.date);
  const [services,settings]=await Promise.all([sb.from("dtf_services").select("id,name").eq("active",true).order("sort"),sb.from("dtf_settings").select("film_width_cm,gap_cm,allow_rotation").eq("id",1).maybeSingle()]);
  // Journal lookup scoped to the Gmail account and messages just retrieved.
  const keys=await Promise.all(messages.map(async m=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(profile.emailAddress||"").trim().toLowerCase()+"\n"+m.id))),b=>b.toString(16).padStart(2,"0")).join("")));
  const journals=keys.length?await db.from("dtf_gmail_imports").select("id,message_key,state,error_stage,invite_state,actor_id,client_id").in("message_key",keys):{data:[],error:null};
  if(journals.error)return json({error:"Impossible de vérifier le registre des imports. Réessayez."},503);
  const committed=(journals.data||[]).filter(j=>j.state==="committed").map(j=>j.id);
  const orders=committed.length?await db.from("dtf_orders").select("id,code,status").in("id",committed):{data:[],error:null};
  if(orders.error)return json({error:"Impossible de vérifier les commandes importées."},503);
  const orderMap=new Map((orders.data||[]).map(o=>[o.id,o]));
  const journalMap=new Map((journals.data||[]).map(j=>[j.message_key,j]));
  const enriched=messages.map((m,i)=>{const j=journalMap.get(keys[i]);const o=j?orderMap.get(j.id):null;return {...m,importStatus:j?.state||"new",code:o?.code??null,orderStatus:o?.status??null,inviteStatus:j?.invite_state??null,retryable:j?.state==="failed"&&j.actor_id===user.id&&!j.client_id&&j.error_stage==="configuration d’envoi des invitations"};});
  let rates:any[]=[],communes:any[]=[];
  if(messages.some(m=>deliverySuggestion(m.subject,m.textPreview).requested)){
   const r=await db.from("dtf_ship_rates").select("wilaya_code,name,home,desk,carrier").eq("carrier","yalidine").order("wilaya_code");
   if(!r.error){
    rates=r.data||[];
    for(let start=0;start<3000;start+=1000){
     const c=await db.from("dtf_ship_communes").select("wilaya_code,name,has_desk,home,desk,carrier").eq("carrier","yalidine").order("wilaya_code").order("name").range(start,start+999);
     if(c.error){rates=[];communes=[];break;}communes.push(...(c.data||[]));if((c.data||[]).length<1000)break;
    }
   }
  }
  return json({connected:persistent,account:String(profile.emailAddress||""),messages:enriched.map(m=>({...m,delivery:deliverySuggestion(m.subject,m.textPreview,rates,communes)})),shipping:{rates,communes},services:services.error?[]:services.data||[],settings:settings.error?null:settings.data,limited:true});
 }catch(e){const status=Number((e as {googleStatus?:number})?.googleStatus);const detail=Number.isInteger(status)&&status>=400&&status<=599?" — Google HTTP "+status:"";console.warn("Gmail pilot failure",stage,detail||"local/network");return json({error:"Échec Gmail : "+stage+detail+". Reconnectez le compte pour réessayer."},502);}
});
