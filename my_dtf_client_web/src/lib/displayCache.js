// Read-only cache for display data. Never use the five-minute TTL for stock, payments or order status.
export function createDisplayCache({ttl=300_000, now=Date.now}={}) {
  let scope=null, epoch=0;
  const entries=new Map();
  function setScope(next) {
    if(next===scope)return;
    scope=next;epoch++;entries.clear();
  }
  function entry(key){
    if(!entries.has(key))entries.set(key,{hasValue:false,value:undefined,at:0,revision:0,loadedRevision:-1,pending:null});
    return entries.get(key);
  }
  function invalidate(key){if(scope!==null)entry(key).revision++;}
  function seed(key,value){if(scope===null)return;const e=entry(key);e.revision++;e.value=value;e.hasValue=true;e.at=now();e.loadedRevision=e.revision;}
  function peek(key){const e=entries.get(key);return e?.hasValue?e.value:undefined;}
  function read(key,loader,{force=false}={}){
    if(scope===null)return Promise.reject(new Error('No active cache scope'));
    const e=entry(key),ownerEpoch=epoch;
    if(e.pending)return e.pending;
    if(!force&&e.hasValue&&e.loadedRevision===e.revision&&now()-e.at<ttl)return Promise.resolve(e.value);
    const pending=Promise.resolve().then(async()=>{
      for(;;){
        if(ownerEpoch!==epoch)throw new Error('Cache scope changed');
        const revision=e.revision,value=await loader();
        if(ownerEpoch!==epoch)throw new Error('Cache scope changed');
        if(revision!==e.revision)continue;
        e.value=value;e.hasValue=true;e.at=now();e.loadedRevision=revision;
        return value;
      }
    }).finally(()=>{if(e.pending===pending)e.pending=null;});
    e.pending=pending;return pending;
  }
  return {setScope,invalidate,peek,read,seed};
}
