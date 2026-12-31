import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "jsr:@supabase/supabase-js@2";
import {previewMessage, messageFields, canReadText, plainText, textFields} from "./preview.mjs";
import {onboardClient,resendInvitation} from "./onboarding.ts";
import {senderEmail,mailOrderCandidate} from "./import-core.mjs";
import {MAILBOX,WATCH_TOPIC,seal,unseal,tokenRecord} from "./connection.ts";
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
  if(body?.import)return json({error:"Import de commandes Gmail désactivé."},410);
  const pushStatus=async()=>{
   const w=await db.from("dtf_gmail_connections").select("watch_history_id,watch_expires_at").eq("owner_id",user.id).maybeSingle();
   const event=await db.from("dtf_gmail_push_events").select("received_at").eq("mailbox",MAILBOX).order("received_at",{ascending:false}).limit(1).maybeSingle();
   if(w.error||event.error)throw Error("push status");
   return {active:!!w.data?.watch_expires_at&&Date.parse(w.data.watch_expires_at)>Date.now(),expiresAt:w.data?.watch_expires_at||null,lastEvent:event.data?.received_at||null};
  };
  // Onboarding registry (unchanged rules): state per sender and recent history.
  const registry=async(emails:string[])=>{
   const journal=emails.length?await db.from("dtf_gmail_onboarding").select("sender,state,new_client").in("sender",emails):{data:[],error:null};
   const history=await db.from("dtf_gmail_onboarding").select("id,sender,state,new_client,created_at,updated_at,error_stage,client_id").order("created_at",{ascending:false}).limit(100);
   if(journal.error||history.error)return null;
   const map=new Map((journal.data||[]).map(j=>[j.sender,j]));
   const clientIds=[...new Set((history.data||[]).map(h=>h.client_id).filter(Boolean))];
   const profiles=clientIds.length?await db.from("dtf_profiles").select("id,must_change_password").in("id",clientIds):{data:[],error:null};
   const activated=new Map((profiles.data||[]).map(p=>[p.id,p.must_change_password===false]));
   return {state:(email:string|null)=>(email&&map.get(email)?.state)||"new",history:(history.data||[]).map(h=>({sender:h.sender,state:h.state,newClient:h.new_client,createdAt:h.created_at,lastSentAt:h.updated_at,activated:!profiles.error&&activated.get(h.client_id)===true,errorStage:h.error_stage}))};
  };
  if(body?.action==="inbox"){
   // Messages already classified by the automatic intake (dtf-gmail-watch). Database only, no Gmail call.
   const row=await readConnection();
   const items=await db.from("dtf_gmail_inbox").select("message_id,sender,from_header,subject,sent_at,text_preview,file_names,services,width_cm,height_cm,quantity").eq("mailbox",MAILBOX).order("sent_at",{ascending:false}).limit(50);
   if(items.error)return json({error:"Boîte de réception indisponible."},503);
   const reg=await registry([...new Set((items.data||[]).map(i=>i.sender))]);
   if(!reg)return json({error:"Registre indisponible."},503);
   return json({connected:!!row&&row.mailbox===MAILBOX,account:row?.mailbox||null,push:await pushStatus(),messages:(items.data||[]).map(i=>({id:i.message_id,from:i.from_header,subject:i.subject,date:Date.parse(i.sent_at),textPreview:i.text_preview,files:i.file_names,services:i.services,width:i.width_cm,height:i.height_cm,quantity:i.quantity,state:reg.state(i.sender)})),history:reg.history,limited:true});
  }
  if(body?.action==="auto"){
   if(typeof body.enabled==="boolean"){
    // Switching on starts from now: older requests are never mailed in bulk by surprise.
    const w=await db.from("dtf_gmail_auto").update({enabled:body.enabled,updated_at:new Date().toISOString(),updated_by:user.id,...(body.enabled?{since:new Date().toISOString()}:{})}).eq("id",1);
    if(w.error)return json({error:"Réglage indisponible."},503);
   }
   const a=await db.from("dtf_gmail_auto").select("enabled,daily_cap").eq("id",1).maybeSingle();
   if(a.error||!a.data)return json({error:"Réglage indisponible."},503);
   return json({enabled:a.data.enabled,dailyCap:a.data.daily_cap});
  }
  if(body?.action==="resend"){const r=await resendInvitation(body.resend,db);return json(r.body,r.status);}
  if(body?.action==="status"){
   const row=await readConnection();return json({connected:!!row,account:row?.mailbox||null,push:await pushStatus()});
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
  }else if(body?.action==="sync"||body?.action==="watch"){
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
   // A different mailbox must never inherit the previous mailbox history cursor or watch expiry.
   const current=await db.from("dtf_gmail_connections").select("mailbox").eq("owner_id",user.id).maybeSingle();
   if(current.error)throw Error("connection storage");
   const reset=current.data&&current.data.mailbox!==MAILBOX?{watch_history_id:null,watch_expires_at:null}:{};
   const saved=await db.from("dtf_gmail_connections").upsert({owner_id:user.id,mailbox:MAILBOX,encrypted_token:await seal(token,secret!,user.id),revision:crypto.randomUUID(),updated_at:new Date().toISOString(),...reset},{onConflict:"owner_id"});
   if(saved.error)throw Error("connection storage");
   persistent=true;
  }
  if(body?.action==="watch"){
   stage="activation Gmail Push";
   const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/watch",{method:"POST",headers:{Authorization:"Bearer "+token.access_token,"Content-Type":"application/json"},body:JSON.stringify({topicName:WATCH_TOPIC,labelIds:["INBOX"],labelFilterBehavior:"INCLUDE"}),signal:AbortSignal.timeout(15000)});
   if(!response.ok)return json({error:"Activation Gmail refusée (HTTP "+response.status+"). Vérifiez le sujet et le rôle Diffuseur Pub/Sub."},502);
   const watch=await response.json();
   if(typeof watch.historyId!=="string"||!/^[1-9][0-9]{0,19}$/.test(watch.historyId)||!Number.isFinite(Number(watch.expiration))||Number(watch.expiration)<=Date.now())return json({error:"Réponse Gmail invalide."},502);
   const prior=await db.from("dtf_gmail_connections").select("mailbox,watch_history_id,revision").eq("owner_id",user.id).single();
   if(prior.error)return json({error:"État de connexion indisponible."},503);
   // Keep the cursor of this same mailbox; otherwise start from the historyId Google just returned.
   const cursor=prior.data.mailbox===MAILBOX&&prior.data.watch_history_id?prior.data.watch_history_id:watch.historyId;
   const saved=await db.from("dtf_gmail_connections").update({watch_history_id:cursor,watch_expires_at:new Date(Number(watch.expiration)).toISOString()}).eq("owner_id",user.id).eq("revision",prior.data.revision).select("owner_id").maybeSingle();
   if(saved.error||!saved.data)return json({error:"Connexion modifiée. Réessayez."},409);
   return json({connected:true,account:MAILBOX,push:await pushStatus()});
  }
  const labels=await get("libellés Gmail","labels",{fields:"labels(id,name)"});
  const label=(labels.labels||[]).find((l:{name:string})=>l.name==="DEBIEB_COMMANDES");
  if(body.import)return json({error:"Import de commandes Gmail désactivé. Utilisez le nouveau centre d’inscription."},410);
  if(body.onboard){const r=await onboardClient(body.onboard,get,db,user,label);return json({...r.body,connected:persistent},r.status);}
  // The Admin explicitly requested mailbox discovery. No writes or automatic imports.
  const exclude="-from:(github.com) -from:(supabase.com) -from:(facebookmail.com) -from:(facebook.com)";
  const inbox=await get("recherche des fichiers Gmail","messages",{labelIds:"INBOX",q:"newer_than:7d has:attachment "+exclude,maxResults:"20"});
  const structured=await get("recherche des dimensions Gmail","messages",{labelIds:"INBOX",q:"newer_than:7d {largeur hauteur huteur hautaure width height dimensions dtf impression sublimation}  "+exclude,maxResults:"20"});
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
   if(preliminary.automated||senderEmail(preliminary.from)===MAILBOX||preliminary.date<Date.now()-7*86400000||m.labelIds?.some((l:string)=>["SPAM","TRASH","SENT","DRAFT"].includes(l)))continue;
   let text="";
   if(canReadText(m.payload)){try{const raw=await get("texte du message","messages/"+encodeURIComponent(messageId),{format:"full",fields:textFields});text=plainText(raw.payload);}catch{/* Gmail snippet is the bounded fallback. */}}
   const candidate=previewMessage(m,text);
   const taggedMessage=!!label?.id&&Array.isArray(m.labelIds)&&m.labelIds.includes(label.id);
   if(!Array.isArray(m.labelIds)||!m.labelIds.includes("INBOX"))continue;
   if(!mailOrderCandidate(candidate,taggedMessage))continue;
   messages.push(candidate);
   if(messages.length>=20)break;
  }
  messages.sort((a,b)=>b.date-a.date);
  const reg=await registry([...new Set(messages.map(m=>senderEmail(m.from)).filter(Boolean))] as string[]);
  if(!reg)return json({error:"Registre indisponible."},503);
  return json({connected:persistent,account:MAILBOX,push:await pushStatus(),messages:messages.map(m=>({id:m.id,from:m.from,subject:m.subject,date:m.date,textPreview:m.textPreview,state:reg.state(senderEmail(m.from))})),history:reg.history,limited:true});
 }catch(e){const status=Number((e as {googleStatus?:number})?.googleStatus);const detail=Number.isInteger(status)&&status>=400&&status<=599?" — Google HTTP "+status:"";console.warn("Gmail pilot failure",stage,detail||"local/network");return json({error:"Échec Gmail : "+stage+detail+". Reconnectez le compte pour réessayer."},502);}
});
