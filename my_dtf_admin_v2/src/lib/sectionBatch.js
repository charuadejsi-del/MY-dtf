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
