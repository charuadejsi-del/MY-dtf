import {senderEmail,senderName,mailOrderCandidate,deliverySuggestion} from "./import-core.mjs";
import {previewMessage,messageFields,canReadText,plainText,textFields} from "./preview.mjs";
import {onboardingMail} from "./onboarding-mail.mjs";
import {MAILBOX} from "./connection.ts";
const CLIENT="https://debiebgraphicpro.com/";
const fail=(error:string,status=400)=>({status,body:{error}});
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const password=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("")+"aA9!";
export async function onboardClient(raw:any,get:any,db:any,user:any,label:any){
 if(raw?.confirmed!==true||typeof raw.id!=="string"||!/^[a-z0-9_-]{1,200}$/i.test(raw.id))return fail("Confirmez d’abord la prise en charge manuelle de cette demande.");
 const mailKey=Deno.env.get("GMAIL_IMPORT_RESEND_API_KEY")?.trim();
 if(!mailKey)return fail("Configuration Resend manquante.",503);
 const msg=await get("message sélectionné","messages/"+encodeURIComponent(raw.id),{format:"full",fields:messageFields});
 const initial=previewMessage(msg),email=senderEmail(initial.from);
 if(email?.endsWith("@wetransfer.com"))return fail("Adresse du client introuvable dans ce message WeTransfer.");
 if(!email||email===MAILBOX||initial.automated||initial.date<Date.now()-7*86400000||initial.date>Date.now()+300000||!Array.isArray(msg.labelIds)||!msg.labelIds.includes("INBOX")||msg.labelIds.some((l:string)=>["SPAM","TRASH","SENT","DRAFT"].includes(l)))return fail("Message non admissible.");
 let body=initial.textPreview;
 if(canReadText(msg.payload)){try{const r=await get("texte sélectionné","messages/"+encodeURIComponent(raw.id),{format:"full",fields:textFields});body=plainText(r.payload)||body;}catch{}}
 const preview=previewMessage(msg,body);
 // A message classified by the automatic intake (shown in Nexus Smart Email) is a print request; otherwise the legacy rule applies.
 const classified=await db.from("dtf_gmail_inbox").select("message_id").eq("mailbox",MAILBOX).eq("message_id",raw.id).maybeSingle();
 if(classified.error)return fail("Registre indisponible.",503);
 if(!classified.data&&!mailOrderCandidate(preview,!!label?.id&&msg.labelIds.includes(label.id)))return fail("Demande d’impression non identifiée.");
 // The administrator confirms the exceptional acceptance. The untrusted email cannot select an action or recipient.
 const key=await hash(MAILBOX+"\n"+raw.id);
 const old=await db.from("dtf_gmail_onboarding").select("id,state,new_client").eq("sender",email).maybeSingle();
 if(old.error)return fail("Registre indisponible.",503);
 if(old.data)return {status:200,body:{onboarded:old.data.state==="sent",duplicate:true,state:old.data.state,newClient:old.data.new_client}};
 const claimed=await db.from("dtf_gmail_onboarding").insert({message_key:key,sender:email,actor_id:user.id}).select("id").single();
 if(claimed.error||!claimed.data)return fail("Demande déjà traitée ou registre indisponible.",409);
 const jid=claimed.data.id;
 let stage="compte client",clientId=null as string|null,newClient=false;
 const patch=async(values:any)=>{const r=await db.from("dtf_gmail_onboarding").update({...values,updated_at:new Date().toISOString()}).eq("id",jid);if(r.error)throw Error("journal");};
 try{
  const lookup=await db.rpc("dtf_gmail_find_account",{p_email:email});
  if(lookup.error||!Array.isArray(lookup.data)||lookup.data.length>1)throw Error("lookup");
  const existing=lookup.data[0];
  let activation="";
  if(existing){
   if(existing.role!=="client"||existing.active!==true||existing.deleted||existing.counter_only||!existing.confirmed){stage="compte existant non admissible";throw Error("account");}
   clientId=existing.id;
  }else{
   const generated=await db.auth.admin.generateLink({type:"signup",email,password:password(),options:{redirectTo:CLIENT}});
   if(generated.error||!generated.data?.user?.id||!generated.data?.properties?.action_link)throw Error("create");
   clientId=generated.data.user.id;
   newClient=true;
   await patch({client_id:clientId,new_client:true});
   activation=generated.data.properties.action_link;
   const link=new URL(activation),origin=new URL(Deno.env.get("SUPABASE_URL")!).origin;
   if(link.protocol!=="https:"||link.origin!==origin||link.pathname!=="/auth/v1/verify")throw Error("link");
   stage="profil client";
   const d=deliverySuggestion(preview.subject,body);
   const r=await db.from("dtf_profiles").insert({id:clientId,role:"client",full_name:d.name||senderName(preview.from,email),phone:d.phone||"",must_change_password:true});
   if(r.error)throw Error("profile");
  }
  await patch({client_id:clientId,new_client:newClient});
  stage="envoi invitation";
  const mail=onboardingMail(email,activation);
  const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+mailKey,"Content-Type":"application/json","Idempotency-Key":"nexus-onboarding/"+jid},redirect:"error",signal:AbortSignal.timeout(15000),body:JSON.stringify({from:"Debieb Graphic <orders@debiebgraphicpro.com>",to:[email],...mail})});
  if(!sent.ok)throw Error("mail");
  const receipt=await sent.json();if(typeof receipt.id!=="string"||!receipt.id)throw Error("receipt");
  await patch({state:"sent",provider_id:receipt.id});
  return {status:200,body:{onboarded:true,state:"sent",newClient,duplicate:false}};
 }catch{
  // Never regenerate a link or resend blindly after an ambiguous failure.
  try{await patch({state:"review",client_id:clientId,new_client:newClient,error_stage:stage});}catch{}
  return fail("Traitement interrompu : "+stage+". Vérification manuelle nécessaire. Aucun renvoi automatique.",409);
 }
}

// Re-send an invitation to a client who was onboarded earlier but has not activated the account yet
// (typically because the 24 h link expired). Database + Auth only: no Gmail call, no recipient taken from a mail.
export const RESEND_DELAY_MS=24*60*60*1000;
export async function resendInvitation(raw:any,db:any,reminder=false){
 if(raw?.confirmed!==true||typeof raw.sender!=="string"||raw.sender.length>254||!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(raw.sender))return fail("Demande de renvoi invalide.");
 const mailKey=Deno.env.get("GMAIL_IMPORT_RESEND_API_KEY")?.trim();
 if(!mailKey)return fail("Configuration Resend manquante.",503);
 const email=raw.sender.trim().toLowerCase();
 const found=await db.from("dtf_gmail_onboarding").select("id,state,client_id,new_client,updated_at").eq("sender",email).maybeSingle();
 if(found.error)return fail("Registre indisponible.",503);
 const row=found.data;
 if(!row||row.state!=="sent"||!row.new_client||!row.client_id)return fail("Aucune invitation à renvoyer pour ce client.",404);
 const prof=await db.from("dtf_profiles").select("must_change_password").eq("id",row.client_id).maybeSingle();
 if(prof.error||!prof.data)return fail("Profil client introuvable.",404);
 if(prof.data.must_change_password===false)return {status:200,body:{resent:false,activated:true}};
 const last=Date.parse(row.updated_at);
 if(Number.isFinite(last)&&Date.now()-last<RESEND_DELAY_MS){
  return {status:429,body:{error:"Le lien précédent est encore valable : renvoi possible après 24 heures.",retryAfter:Math.ceil((RESEND_DELAY_MS-(Date.now()-last))/1000)}};
 }
 // Atomic claim: only one concurrent request can move updated_at forward.
 const stamp=new Date().toISOString();
 const claim=await db.from("dtf_gmail_onboarding").update({updated_at:stamp}).eq("id",row.id).eq("state","sent").eq("updated_at",row.updated_at).select("id").maybeSingle();
 if(claim.error)return fail("Registre indisponible.",503);
 if(!claim.data)return fail("Renvoi déjà en cours.",409);
 try{
  const user=await db.auth.admin.getUserById(row.client_id);
  if(user.error||!user.data?.user||String(user.data.user.email||"").toLowerCase()!==email)throw Error("user");
  const generated=await db.auth.admin.generateLink({type:"magiclink",email,options:{redirectTo:CLIENT}});
  const activation=generated.data?.properties?.action_link;
  if(generated.error||typeof activation!=="string")throw Error("link");
  const link=new URL(activation),origin=new URL(Deno.env.get("SUPABASE_URL")!).origin;
  if(link.protocol!=="https:"||link.origin!==origin||link.pathname!=="/auth/v1/verify")throw Error("link");
  const mail=onboardingMail(email,activation,reminder);
  const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+mailKey,"Content-Type":"application/json","Idempotency-Key":"nexus-resend/"+row.id+"/"+stamp},redirect:"error",signal:AbortSignal.timeout(15000),body:JSON.stringify({from:"Debieb Graphic <orders@debiebgraphicpro.com>",to:[email],...mail})});
  if(!sent.ok)throw Error("mail");
  return {status:200,body:{resent:true,activated:false}};
 }catch{
  return fail("Renvoi interrompu. Vérifiez le compte avant de réessayer.",502);
 }
}
