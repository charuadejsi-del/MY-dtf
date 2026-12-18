// Read scheduling only. Never cache a printing mutation or its authorization.
export function createSlipReadGate({now=Date.now,normal=30000,idle=300000}={}){
 let owner=null,collector=null,healthy=false,last=null,empty=false,revision=0,seen=-1;
 function wake(){revision++}
 function live(value){if(value!==healthy){healthy=value;wake()}}
 function begin(nextOwner,nextCollector){
  if(owner!==nextOwner||collector!==nextCollector){owner=nextOwner;collector=nextCollector;last=null;empty=false;wake();}
  const t=now(),elapsed=last===null?Infinity:t-last;
  if(elapsed>=0&&elapsed<(healthy&&empty&&seen===revision?idle:normal))return null;
  last=t;return revision;
 }
 function finish(token,wasEmpty){seen=token;empty=wasEmpty===true;}
 return {begin,finish,wake,live};
}

// An unrelated order update must not invalidate a healthy empty slip queue.
// Missing fields are treated conservatively: preserve the normal check.
export function shouldWakeForOrder(event){
 if(event?.eventType==='DELETE')return false;
 const row=event?.new;
 if(!row||!Object.hasOwn(row,'slip_due_at')||!Object.hasOwn(row,'slip_printed_at'))return true;
 return row.slip_due_at!=null&&row.slip_printed_at==null;
}

// No automatic slip is submitted on a PC without a configured machine printer.
export function hasConfiguredSlipPrinter(storage){
 try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith('mydtf.slipPrinter.')&&storage.getItem(key))return true;}return false;}
 catch(_){return true;} // Fail open for the read only; authorization and printing are unchanged.
}
