// Bound network reads and authentication only. Never replay order, payment or upload writes.
export const NETWORK_MS=15000;
export function deadline(run,ms=NETWORK_MS){
 const c=new AbortController();let timer;
 const failure=new Promise((_,reject)=>{timer=setTimeout(()=>{c.abort();reject(new Error('connection timeout'));},ms);});
 return Promise.race([Promise.resolve().then(()=>run(c.signal)),failure]).finally(()=>clearTimeout(timer));
}
export function boundedFetch(origin,fetcher=globalThis.fetch.bind(globalThis),ms=NETWORK_MS){
 const host=new URL(origin).origin;
 return (input,init)=>{
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,origin);
  const method=(init?.method||(typeof Request!=='undefined'&&input instanceof Request?input.method:'GET')).toUpperCase();
  const bounded=url.origin===host&&(url.pathname.startsWith('/auth/v1/')||(url.pathname.startsWith('/rest/v1/')&&['GET','HEAD'].includes(method))||(url.pathname.endsWith('/rest/v1/rpc/dtf_client_snapshot')&&method==='POST'));
  if(!bounded)return fetcher(input,init);
  return deadline(async signal=>{
   const c=new AbortController(),original=init?.signal??(typeof Request!=='undefined'&&input instanceof Request?input.signal:null),abort=()=>c.abort();
   signal.addEventListener('abort',abort,{once:true});original?.addEventListener('abort',abort,{once:true});
   if(signal.aborted||original?.aborted)abort();
   try{return await fetcher(input,{...init,signal:c.signal});}
   finally{signal.removeEventListener('abort',abort);original?.removeEventListener('abort',abort);}
  },ms);
 };
}
export const transient=e=>[408,429,500,502,503,504,520,522,524].includes(Number(e?.status))||['PGRST003','57014'].includes(e?.code)||/failed to fetch|networkerror|network request failed|timeout|timed out|connection reset|abort|connection pool|\b(502|503|504|522|524)\b/i.test(e?.message||String(e));
export const retryDelay=(failures,random=Math.random())=>Math.min(120000,5000*2**Math.min(5,Math.max(0,failures)))+Math.floor(random*2000);

// Allow the transport to reconnect before replacing the channel.
export const channelRetryDelay=attempts=>Math.min(120000,30000*2**Math.min(2,Math.max(0,attempts-1)));
