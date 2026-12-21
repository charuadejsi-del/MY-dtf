// Only coalesce concurrent reads; a new event still schedules a read immediately.
export function createStopReadGate({read,apply,isCurrent}){
 let running=false,pending=null,closed=false;
 async function request(owner){
  if(closed||!owner)return;
  pending=owner;
  if(running)return;
  running=true;
  try{
   while(pending&&!closed){
    const next=pending;pending=null;
    if(!isCurrent(next))continue;
    try{const rows=await read(next);if(!closed&&isCurrent(next))apply(rows,next);}catch(_){}
   }
  }finally{running=false;}
 }
 return {request,close(){closed=true;pending=null;}};
}
