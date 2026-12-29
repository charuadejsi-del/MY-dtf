import {writable} from 'svelte/store';
import {createAssistant} from './assistant.js';
import {createBrain} from './brain/index.js';
import {openModel} from './brain/model.js';
import modelUrl from './brain/model.bin?url';
import {errMsg,invokeAdmin,q,rpc,sb} from './sb.js';

/** Instance unique : la discussion survit au changement de page, pas au rechargement. */
export const assistant=createAssistant(async(body,onEvent)=>{
  if(body.action==='overview')return invokeAdmin(body,'dtf-assistant');
  const mind=await brain();
  return body.action==='morning_report'?mind.morning(onEvent):mind.answer(body.messages,onEvent);
});
let mind=null,read=0;
/** Notre propre cerveau : il tourne dans la page et n'appelle aucun service d'IA. Le serveur ne fait que lire l'atelier et préparer les cartes. */
function brain(){
  mind??=fetch(modelUrl).then(r=>{if(!r.ok)throw new Error('Failed to fetch');return r.arrayBuffer()}).then(b=>{const model=openModel(b);return createBrain({model,known:model.words,call:(name,input,ctx={})=>name==='get_team'?rpc('dtf_admin_team_report',{p_from:input.from,p_to:input.to}).then(data=>({data,list:[]})):invokeAdmin({action:'tool',name,input,...ctx},'dtf-assistant'),people:directory,lessons})}).catch(e=>{mind=null;throw e});
  // Un employé ou un client ajouté entre-temps est connu cinq minutes plus tard au plus.
  return mind.then(m=>{if(Date.now()-read>3e5){m.forget();read=Date.now()}return m});
}
async function directory(){
  const [w,c,services,machines]=await Promise.all([rpc('chronos_personnel_directory'),rpc('dtf_clients_board',{p_search:null}),q(sb.from('dtf_services').select('id,name,active').order('sort')),q(sb.from('dtf_machines').select('id,name').eq('active',true).order('code'))]);
  return {people:[...(w||[]).filter(x=>x.active).map(x=>({name:x.name,kind:'W',job:x.job})),...(c?.clients||[]).filter(x=>x.name).map(x=>({name:x.name,kind:'C'}))],services:services||[],machines:machines||[]};
}
/** Son -> texte, par notre fonction (compte du gérant). Rien n'est gardé. */
export async function voiceText(blob){
  const {data,error}=await sb.functions.invoke('dtf-assistant-voice',{body:blob,headers:{'Content-Type':blob.type||'audio/webm'}});
  if(error){let m=error.message;try{m=(await error.context.json()).error||m}catch{/* réponse sans texte */}throw new Error(errMsg(m))}
  return data?.text||'';
}
/** État de chaque opération préparée (par numéro) : survit au changement de page. */
export const actionStates=writable({});
/** Ce que le gérant voulait dire quand il n'a pas été compris. Lignes privées à chaque gérant (RLS). */
const table=()=>sb.from('dtf_assistant_lessons');
export const lessons={
  list:()=>q(table().select('id,question,meaning').order('id',{ascending:false}).limit(60)),
  add:(question,meaning)=>{read=0;return q(table().insert({question:question.trim().slice(0,300),meaning:meaning.trim().slice(0,300)}).select('id,question,meaning').single())},
  remove:id=>{read=0;return q(table().delete().eq('id',id))},
};
