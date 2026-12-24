import {createAssistant,readStream} from './assistant.js';
import {invokeAdmin} from './sb.js';

/** Instance unique : la discussion survit au changement de page, pas au rechargement. */
export const assistant=createAssistant(async(body,onEvent)=>{
  if(body.action==='overview')return invokeAdmin(body,'dtf-assistant');
  const data=await invokeAdmin({...body,stream:true},'dtf-assistant');
  return data instanceof Response?readStream(data,onEvent):data;
});
