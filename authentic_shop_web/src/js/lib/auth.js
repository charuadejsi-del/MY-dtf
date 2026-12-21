import {SUPABASE,KEY} from '../config.js';
import {emit,local} from './store.js';

const SK='authentic-session';
export const session=()=>{const s=local.get(SK);return s?.access_token&&s?.refresh_token?s:null};
const save=s=>{local.set(SK,s);emit('session')};
const now=()=>Math.floor(Date.now()/1000);
const keep=d=>save({access_token:d.access_token,refresh_token:d.refresh_token,expires_at:d.expires_at||now()+(d.expires_in||3600),user:{id:d.user?.id,email:d.user?.email}});

const FR={invalid_credentials:'E-mail ou mot de passe incorrect.',email_not_confirmed:'Confirmez d’abord votre adresse avec le lien reçu par e-mail.',
 user_already_exists:'Un compte existe déjà avec cet e-mail. Connectez-vous.',email_exists:'Un compte existe déjà avec cet e-mail. Connectez-vous.',
 weak_password:'Mot de passe trop faible. Choisissez-en un plus long, avec des lettres et des chiffres.',
 over_email_send_rate_limit:'Trop d’e-mails envoyés. Réessayez dans quelques minutes.',over_request_rate_limit:'Trop de tentatives. Réessayez dans quelques minutes.',
 same_password:'Choisissez un mot de passe différent de l’ancien.',email_address_invalid:'Adresse e-mail non valide.',validation_failed:'Vérifiez les informations saisies.'};
async function call(path,body,{jwt=KEY,method='POST'}={}){
  let r;
  try{r=await fetch(SUPABASE+path,{method,headers:{apikey:KEY,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:body&&JSON.stringify(body)})}
  catch{throw Error('Connexion internet indisponible. Vérifiez votre réseau puis réessayez.')}
  const d=await r.json().catch(()=>null);
  if(!r.ok){const e=Error(FR[d?.error_code]||(path.startsWith('/rest/')&&r.status<500&&d?.code!=='PGRST301'&&d?.message)||'Le service ne répond pas. Réessayez dans un instant.');e.status=r.status;e.code=d?.error_code;throw e}
  return d;
}
const back=()=>'?redirect_to='+encodeURIComponent(location.origin+'/compte');
export const signIn=async(email,password)=>keep(await call('/auth/v1/token?grant_type=password',{email,password}));
export async function signUp(email,password){
  const d=await call('/auth/v1/signup'+back(),{email,password});
  if(d?.access_token){keep(d);return true}
  if((d?.identities||d?.user?.identities)?.length===0)throw Error(FR.user_already_exists);
  return false;
}
export const magicLink=email=>call('/auth/v1/otp'+back(),{email,create_user:true});
export const recover=email=>call('/auth/v1/recover'+back(),{email});
export async function signOut(){
  const s=session();save(null);
  if(s)await call('/auth/v1/logout?scope=local',null,{jwt:s.access_token}).catch(()=>{});
}
let flight=null;
export function fresh(){
  const s=session();
  if(!s)return Promise.resolve(null);
  if(s.expires_at>now()+45)return Promise.resolve(s);
  return flight||=call('/auth/v1/token?grant_type=refresh_token',{refresh_token:s.refresh_token})
    .then(d=>{keep(d);return session()},e=>{if(e.status>=400&&e.status<500){save(null);return null}throw e}).finally(()=>{flight=null});
}
export async function rpc(name,body={}){
  const s=await fresh();
  if(!s){const e=Error('Votre session a expiré. Reconnectez-vous.');e.status=401;throw e}
  return call('/rest/v1/rpc/'+name,body,{jwt:s.access_token});
}
export async function newPassword(password){const s=await fresh();if(!s)throw Error('Lien expiré. Demandez un nouveau lien.');await call('/auth/v1/user',{password},{jwt:s.access_token,method:'PUT'})}

// Retour d'un lien e-mail : le jeton est retiré de l'adresse avant toute autre action.
export async function fromLink(){
  const h=new URLSearchParams(location.hash.slice(1));
  if(!h.get('access_token')&&!h.get('error_code'))return null;
  history.replaceState(null,'',location.pathname+location.search);
  if(h.get('error_code'))return {error:'Ce lien n’est plus valable. Demandez-en un nouveau.'};
  const access_token=h.get('access_token'),refresh_token=h.get('refresh_token');
  if(!refresh_token)return null;
  try{
    const user=await call('/auth/v1/user',null,{jwt:access_token,method:'GET'});
    keep({access_token,refresh_token,expires_in:Number(h.get('expires_in'))||3600,user});
    return {type:h.get('type')};
  }catch(e){return {error:e.message}}
}
