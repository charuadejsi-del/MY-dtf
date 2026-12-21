import {writable} from 'svelte/store';
export const fusionJobs=writable([]);
let owner=null, sequence=0;
export function setFusionOwner(id){
 const next=id||null;if(owner===next)return;
 owner=next;fusionJobs.set([]);
}
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export function fusionFraction(job){return valid(job.total)&&job.total>0&&valid(job.bytes)?Math.min(1,job.bytes/job.total):null;}
const noop={bytes(){},finish(){},fail(){},handoff(){},drop(){}};
export function beginFusion(kind,total=null,label=null){
 // Presentation is web-only. Never change the industrial desktop or persist any transfer metadata.
 if(!owner||typeof window==='undefined'||window.mydtfCollector||window.mydtfRelay)return noop;
 const id=++sequence,session=owner;
 const job={id,kind,label:label||null,total:valid(total)&&total>0?total:null,bytes:0,state:'active'};
 fusionJobs.update(all=>[job,...all.filter(j=>j.state==='active')]);
 const change=fn=>{if(owner===session)fusionJobs.update(all=>all.map(j=>j.id===id&&j.state==='active'?fn(j):j));};
 return {
  bytes(n){if(valid(n))change(j=>({...j,bytes:Math.max(j.bytes,j.total===null?n:Math.min(n,j.total))}));},
  finish(){change(j=>({...j,state:'success'}));},
  fail(){change(j=>({...j,state:'error'}));},
  handoff(){change(j=>({...j,state:'handoff'}));},
  drop(){fusionJobs.update(all=>all.filter(j=>j.id!==id));}
 };
}
export function dismissFusion(id){fusionJobs.update(all=>all.filter(j=>j.id!==id||j.state==='active'));}
