import {createClient} from "jsr:@supabase/supabase-js@2";
import {parseIntent,rasterFile,senderEmail,senderName,checkedAttachment,MAX_BYTES,deliverySuggestion,orderCandidate} from "./import-core.mjs";
import {messageFields,previewMessage,canReadText,plainText,textFields} from "./preview.mjs";
const FILES="https://mydtf-files.mydtf.workers.dev";
const CLIENT="https://debiebgraphicpro.com/";
const fail=(error:string,status=400)=>({status,body:{error}});
const ok=(body:unknown)=>({status:200,body});
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const randomPassword=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("")+"aA9!";
function decode(s:unknown){
 if(typeof s!=="string"||s.length>Math.ceil(MAX_BYTES*4/3)+8||!/^[A-Za-z0-9_-]+={0,2}$/.test(s))throw Error("file");
 const raw=s.replace(/-/g,"+").replace(/_/g,"/");const v=atob(raw+"=".repeat((4-raw.length%4)%4));return Uint8Array.from(v,c=>c.charCodeAt(0));
}
function escapeHtml(s:string){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));}
export async function importGmail(raw:unknown,profile:any,label:any,get:any,asUser:any,user:any,auth:string){
 const input=parseIntent(raw);if(!input||senderEmail(profile.emailAddress)!==input.account)return fail("Import invalide ou compte Gmail différent.");
 const service=await asUser.from("dtf_services").select("id").eq("id",input.service).eq("active",true).maybeSingle();
 if(service.error||!service.data)return fail("Service indisponible.");
 // Read only the selected, still-labelled, recent message. Never trust a browser-supplied sender or attachment.
 const msg=await get("message sélectionné","messages/"+encodeURIComponent(input.id),{format:"full",fields:messageFields});
 const preview=previewMessage(msg);let file=rasterFile(msg.payload);
 if(!Array.isArray(msg.labelIds)||!(msg.labelIds.includes("INBOX")||(label?.id&&msg.labelIds.includes(label.id)))||preview.date<Date.now()-7*86400000||preview.date>Date.now()+300000||senderEmail(preview.from)!==input.email||!file)return fail("Message non admissible : vérifier le libellé, le fichier et l’expéditeur.");
 let bodyText=preview.textPreview;
 if(canReadText(msg.payload)){try{const body=await get("texte de livraison","messages/"+encodeURIComponent(input.id),{format:"full",fields:textFields});bodyText=plainText(body.payload)||bodyText;}catch{}}
 if(!(label?.id&&msg.labelIds.includes(label.id))&&!orderCandidate(previewMessage(msg,bodyText).suggestion))return fail("Ce message ne contient pas de demande d’impression identifiable.");
 const requested=deliverySuggestion(preview.subject,bodyText).requested;
 if(requested&&input.delivery.mode==="pickup")return fail("Livraison indiquée dans le message : sélectionnez domicile ou stop desk dans la nouvelle version.");
 const data=await get("pièce jointe","messages/"+encodeURIComponent(input.id)+"/attachments/"+encodeURIComponent(file.attachmentId));
 let bytes:Uint8Array;try{bytes=decode(data.data);}catch{return fail("Pièce jointe non prise en charge.");}
 const checked=checkedAttachment(file,bytes,data.size);
 if(checked.error==="size")return fail("Pièce jointe : taille reçue incompatible avec la taille déclarée par Gmail (reçu "+bytes.length+" octets). Renvoyez le fichier original.");
 if(checked.error==="jpeg_end")return fail("Pièce jointe : JPEG incomplet ou données supplémentaires après la fin de l’image. Exportez à nouveau en JPG ou PNG.");
 if(checked.error||!checked.file)return fail("Pièce jointe : contenu non reconnu comme PNG ou JPEG. Exportez le fichier en JPG ou PNG.");
 file=checked.file;
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
 const delivery=input.delivery;
 let wilaya:string|null=null;
 if(delivery.mode!=="pickup"){
  const [config,r,c]=await Promise.all([
   db.from("dtf_ship_config").select("default_carrier").eq("id",1).maybeSingle(),
   db.from("dtf_ship_rates").select("name,home,desk").eq("carrier","yalidine").eq("wilaya_code",delivery.wilayaCode).maybeSingle(),
   db.from("dtf_ship_communes").select("name,has_desk,home,desk").eq("carrier","yalidine").eq("wilaya_code",delivery.wilayaCode).eq("name",delivery.commune).maybeSingle()
  ]);
  if(config.error||config.data?.default_carrier!=="yalidine"||r.error||c.error||!r.data||!c.data)return fail("Destination Yalidine indisponible.");
  if(delivery.mode==="stopdesk"&&!c.data.has_desk)return fail("Stop desk indisponible pour cette commune.");
  const fee=Number(delivery.mode==="home"?(c.data.home??r.data.home):(c.data.desk??r.data.desk));
  if(!Number.isFinite(fee)||fee<=0)return fail("Tarif Yalidine indisponible.");
  wilaya=r.data.name;
 }
 const key=await hash(input.account+"\n"+input.id),name=delivery.name||senderName(preview.from,input.email);
 const importValues={message_key:key,actor_id:user.id,sender:input.email,sender_name:name,subject:preview.subject,service_id:input.service,length_cm:input.length,width_cm:input.width,height_cm:input.height,quantity:input.quantity,file_name:file.name,file_size:file.size,delivery_mode:delivery.mode,recipient_name:delivery.name||null,recipient_phone:delivery.phone||null,ship_wilaya_code:delivery.wilayaCode,ship_commune:delivery.commune||null,ship_address:delivery.address||null};
 const mailConfigured=!!(Deno.env.get("GMAIL_IMPORT_RESEND_API_KEY")?.trim()||Deno.env.get("RESEND_REWARDS_API_KEY")?.trim());
 const inserted=await db.from("dtf_gmail_imports").insert(importValues).select("id").single();
 let jid=inserted.data?.id;
 if(!jid){
  const prior=await db.from("dtf_gmail_imports").select("id,state,actor_id,invite_state,error_stage,client_id").eq("message_key",key).maybeSingle();
  if(prior.data?.state==="committed"&&prior.data.actor_id===user.id){const o=await db.from("dtf_orders").select("code").eq("id",prior.data.id).maybeSingle();return ok({imported:true,duplicate:true,code:o.data?.code??null,invite:prior.data.invite_state});}
  // Retry only a failure before any account, draft, upload or order creation.
  if(prior.data?.state==="failed"&&prior.data.actor_id===user.id&&prior.data.client_id===null&&prior.data.error_stage==="configuration d’envoi des invitations"){
   if(!mailConfigured)return fail("Configuration invitations : ajoutez le secret GMAIL_IMPORT_RESEND_API_KEY dans Supabase.",503);
   const id=prior.data.id;
   const ready=await db.rpc("dtf_gmail_retry_ready",{p_import:id,p_actor:user.id});
   if(!ready.error&&ready.data===true){
    const retry=await db.from("dtf_gmail_imports").update({...importValues,state:"processing",error_stage:null,created_at:new Date().toISOString()}).eq("id",id).eq("actor_id",user.id).eq("state","failed").eq("error_stage","configuration d’envoi des invitations").is("client_id",null).select("id").maybeSingle();
    if(!retry.error)jid=retry.data?.id;
   }
  }
  if(!jid)return fail("Import déjà enregistré, en cours ou à vérifier. Aucune nouvelle commande créée.",409);
 }
 let stage="compte client",inviteLink="",clientId="",newClient=false,committed=false,upload:any=null;
 const patch=async(values:Record<string,unknown>)=>{const r=await db.from("dtf_gmail_imports").update(values).eq("id",jid);if(r.error)throw Error("journal");};
 const worker=async(path:string,method:string,body:any,binary=false)=>{
  const r=await fetch(FILES+path,{method,headers:{Authorization:auth,"Content-Type":binary?"application/octet-stream":"application/json"},body:binary?body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error("R2");return r.json();
 };
 try{
  const lookup=await db.rpc("dtf_gmail_find_account",{p_email:input.email});
  if(lookup.error||!Array.isArray(lookup.data)||lookup.data.length>1)throw Error("lookup");
  const existing=lookup.data[0];
  if(existing){
   if(existing.role!=="client"||existing.active!==true||existing.deleted||existing.counter_only||!existing.confirmed){stage="compte existant non admissible";throw Error("account");}
   clientId=existing.id;
  }else{
   const mailKey=Deno.env.get("GMAIL_IMPORT_RESEND_API_KEY")?.trim()||Deno.env.get("RESEND_REWARDS_API_KEY")?.trim();
   if(!mailKey){stage="configuration d’envoi des invitations";throw Error("mail");}
   const generated=await db.auth.admin.generateLink({type:"signup",email:input.email,password:randomPassword(),options:{redirectTo:CLIENT}});
   if(generated.error||!generated.data?.user?.id||!generated.data?.properties?.action_link)throw Error("create");
   clientId=generated.data.user.id;inviteLink=generated.data.properties.action_link;
   const link=new URL(inviteLink),supabase=new URL(Deno.env.get("SUPABASE_URL")!);
   if(link.protocol!=="https:"||link.origin!==supabase.origin||link.pathname!=="/auth/v1/verify")throw Error("link");
   const p=await db.from("dtf_profiles").insert({id:clientId,role:"client",full_name:name,phone:delivery.phone||"",wilaya,commune:delivery.commune||null,address:delivery.address||null,must_change_password:true});
   if(p.error)throw Error("profile");
   newClient=true;
  }
  await patch({client_id:clientId,new_client:newClient,invite_state:newClient?"pending":"not_required"});
  stage="brouillon";
  const draft=await db.rpc("dtf_gmail_prepare_draft",{p_import:jid,p_actor:user.id});
  if(draft.error||draft.data!==jid)throw Error("draft");
  stage="transfert R2";
  upload=await worker("/upload/create","POST",{order_id:jid,name:file.name,size:file.size,type:/\.png$/i.test(file.name)?"image/png":"image/jpeg",manual:true});
  if(typeof upload.key!=="string"||!upload.key.startsWith(user.id+"/"+jid+"/")||typeof upload.uploadId!=="string")throw Error("upload");
  const part=await worker("/upload/part?"+new URLSearchParams({key:upload.key,uploadId:upload.uploadId,part:"1"}),"PUT",bytes,true);
  if(part.partNumber!==1||typeof part.etag!=="string")throw Error("part");
  const done=await worker("/upload/complete","POST",{key:upload.key,uploadId:upload.uploadId,parts:[part],manual:true});
  if(done.key!==upload.key||Number(done.size)!==file.size)throw Error("complete");
  upload=null;
  stage="enregistrement de la commande";
  const result=await asUser.rpc("dtf_gmail_commit",{p_import:jid});
  if(result.error||!result.data?.id||!result.data?.code)throw Error("commit");
  committed=true;
  let invite="not_required";
  if(newClient){
   stage="invitation";
   const mailKey=Deno.env.get("GMAIL_IMPORT_RESEND_API_KEY")?.trim()||Deno.env.get("RESEND_REWARDS_API_KEY")?.trim();
   try{
    const link=escapeHtml(inviteLink);
    const loginEmail=escapeHtml(input.email);
    const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+mailKey,"Content-Type":"application/json","Idempotency-Key":"nexus-gmail/"+jid},redirect:"error",signal:AbortSignal.timeout(15000),body:JSON.stringify({from:"Debieb Graphic <orders@debiebgraphicpro.com>",to:[input.email],subject:"Debieb Graphic — Activez votre compte",html:"<h2>Bienvenue chez Debieb Graphic</h2><p>Votre demande d’impression MD"+String(result.data.code)+" est enregistrée, en attente de validation.</p><p><strong>Identifiant de connexion :</strong> "+loginEmail+"</p><p>Pour votre sécurité, aucun mot de passe n’est communiqué par e-mail. Utilisez le lien personnel ci-dessous pour choisir votre mot de passe.</p><p><a href=\""+link+"\">Activer mon compte et choisir mon mot de passe</a></p><p>Après activation, connectez-vous sur <a href=\"https://debiebgraphicpro.com/\">debiebgraphicpro.com</a> avec votre adresse e-mail et votre nouveau mot de passe.</p><p>Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.</p>"})});
    invite=sent.ok?"sent":"failed";
   }catch{invite="failed";}
   try{await patch({invite_state:invite});}catch{invite="unknown";}
  }
  return ok({imported:true,code:result.data.code,newClient,invite,duplicate:false});
 }catch{
  if(upload?.key&&upload?.uploadId){try{await worker("/upload/abort","POST",{key:upload.key,uploadId:upload.uploadId});}catch{}}
  // Do not delete completed R2 objects or a possibly committed order on an ambiguous failure.
  const check=await db.from("dtf_gmail_imports").select("state").eq("id",jid).maybeSingle();
  if(committed||check.data?.state==="committed")return ok({imported:true,invite:"unknown",message:"Commande enregistrée ; vérifier l’invitation."});
  try{await patch({state:"failed",error_stage:stage});}catch{}
  if(stage==="configuration d’envoi des invitations")return fail("Configuration invitations : ajoutez le secret GMAIL_IMPORT_RESEND_API_KEY dans Supabase. Réessayez ensuite le même message.",503);
  return fail("Import interrompu : "+stage+". Dossier conservé pour vérification, sans nouvelle tentative automatique.",409);
 }
}
