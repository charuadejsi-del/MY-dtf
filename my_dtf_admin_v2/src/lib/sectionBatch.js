// Collect concurrent change signals; a section is emitted once per drain.
export function createSectionBatch(){
 const pending=new Set();
 return {add:(...sections)=>sections.filter(Boolean).forEach(s=>pending.add(s)),
  drain:()=>{const result=[...pending];pending.clear();return result;},
  clear:()=>pending.clear(),get size(){return pending.size;}};
}
export function orderAffectsProduction(e,board=[]){
 const id=e.new?.id||e.old?.id;
 return e.new?.status==='printing'||e.old?.status==='printing'||!!id&&(board||[]).some(m=>m.job_id===id);
}

// Reject events from channels that are being removed or belong to an old session.
export function createLiveEpoch(){
 let epoch=0;
 return {begin(owner){const token=++epoch;return current=>token===epoch&&current===owner;},stop(){epoch++;}};
}
// Allow the SDK to reconnect before replacing a channel again.
export function liveRetryDelay(desktop,attempts){
 return Math.min(120000,(desktop?60000:10000)*2**Math.max(0,Math.min(4,attempts-1)));
}
