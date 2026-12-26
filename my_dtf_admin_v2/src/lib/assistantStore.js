import {writable} from 'svelte/store';
import {createAssistant,readStream} from './assistant.js';
import {errMsg,invokeAdmin,q,sb} from './sb.js';

/** Instance unique : la discussion survit au changement de page, pas au rechargement. */
export const assistant=createAssistant(async(body,onEvent)=>{
  if(body.action==='overview')return invokeAdmin(body,'dtf-assistant');
  const data=await invokeAdmin({...body,stream:true},'dtf-assistant');
  return data instanceof Response?readStream(data,onEvent):data;
});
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
  add:(question,meaning)=>q(table().insert({question:question.trim().slice(0,300),meaning:meaning.trim().slice(0,300)}).select('id,question,meaning').single()),
  remove:id=>q(table().delete().eq('id',id)),
};
