// Read-only screen refreshes: one request at a time, one trailing refresh,
// no polling while hidden; resume on visibility without changing machine sampling.
export function coalescedRead(read,{visible=()=>!globalThis.document?.hidden,onError=()=>{}}={}){
 let running=false, pending=false, disposed=false;
 async function drain(){
   if(disposed||running||!visible())return;
   running=true;
   try{while(pending&&!disposed&&visible()){pending=false;try{await read()}catch(e){if(!disposed)onError(e)}}}
   finally{running=false}
 }
 return {request(){if(disposed)return;pending=true;return drain()},dispose(){disposed=true;pending=false}};
}
