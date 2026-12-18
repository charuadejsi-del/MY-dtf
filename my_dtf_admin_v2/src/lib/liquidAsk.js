// Confirmation « Liquid » : remplace window.confirm() par le bouton qui se divise
// (× إلغاء / ✓ تأكيد), puis l'île affiche l'exécution et son résultat.
// Web uniquement : le programme Windows garde la confirmation classique.
import {writable} from 'svelte/store';
import {beginFusion} from './liquidFusion.js';
export const liquidAsk=writable(null);
let hosted=false,pending=null,timer=null;
export function registerLiquidAskHost(on){hosted=!!on;if(!on)liquidAsk.set(null);}
const desktop=()=>typeof window!=='undefined'&&(window.mydtfCollector||window.mydtfRelay);
const titleOf=q=>String(q||'').split(/[؟?.\n]/)[0].trim().slice(0,42)||'تنفيذ العملية';
// Résolu par le toast qui suit l'action (succès ou erreur) ; sinon retiré sans verdict.
export function settleLiquidAction(error=false){
 if(!pending)return;const job=pending;pending=null;clearTimeout(timer);
 error?job.fail():job.finish();
}
export function liquidConfirm(question,{danger=false,label=null,webOnly=false,track=true}={}){
 // webOnly : confirmation ajoutée pour le web ; le programme Windows garde son comportement (pas de question).
 if(!hosted||desktop())return Promise.resolve(webOnly?true:typeof confirm==='function'?confirm(question):true);
 if(pending){pending.drop();pending=null;clearTimeout(timer);}
 return new Promise(resolve=>{
  liquidAsk.set({question,danger,label:label||'تأكيد',done:ok=>{
   liquidAsk.set(null);
   if(ok&&track){
    pending=beginFusion('confirm',null,label||titleOf(question));
    clearTimeout(timer);timer=setTimeout(()=>{if(pending){pending.drop();pending=null;}},20000);
   }
   resolve(!!ok);
  }});
 });
}
