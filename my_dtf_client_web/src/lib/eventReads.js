// Invalidation-based read cache. Only allowlisted view queries use it; mutations never do.
export function createEventReads({day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),limit=128,now=Date.now}={}){
 let owner=null,epoch=0,healthy=false;
 const entries=new Map(),versions=new Map();
 const revision=s=>versions.get(s)||0;
 function setScope(next){if(next===owner)return;owner=next;epoch++;healthy=false;entries.clear();versions.clear();}
 function invalidate(...sections){for(const s of new Set(sections))versions.set(s,revision(s)+1);}
 function invalidateAll(){for(const s of new Set([...versions.keys(),...Array.from(entries.values(),e=>e.section)]))invalidate(s);}
 function setHealthy(next,{preserve=false}={}){if(healthy===next)return false;healthy=next;if(!preserve)invalidateAll();return true;}
 function read(section,key,loader,{daily=false,force=false,ttl=Infinity,offlineTtl=0}={}){
  if(!owner)return loader();
  const id=JSON.stringify([section,key,daily?day():null]),startEpoch=epoch;
  let e=entries.get(id);
  if(!e){e={section,has:false,rev:-1,pending:null,value:null,at:0};entries.set(id,e);if(entries.size>limit)for(const [k,v] of entries){if(k!==id&&!v.pending){entries.delete(k);break;}}}
  if(force)invalidate(section);
  if(e.pending)return e.pending.then(clone);
  if(e.has&&e.rev===revision(section)&&now()-e.at<(healthy?ttl:offlineTtl))return Promise.resolve(clone(e.value));
  const pending=Promise.resolve().then(async()=>{for(let attempt=0;attempt<3;attempt++){
   if(startEpoch!==epoch)throw Error('Session changed');
   const rev=revision(section),data=await loader();
   if(startEpoch!==epoch)throw Error('Session changed');
   if(rev!==revision(section))continue;
   e.has=true;e.rev=rev;e.at=now();e.value=clone(data);return e.value;
  }throw Error('Data changed during read');}).finally(()=>{if(e.pending===pending)e.pending=null});
  e.pending=pending;return pending.then(clone);
 }
 function clone(value){return value==null?value:JSON.parse(JSON.stringify(value))}
 return {setScope,setHealthy,invalidate,invalidateAll,read,isHealthy:()=>healthy};
}
