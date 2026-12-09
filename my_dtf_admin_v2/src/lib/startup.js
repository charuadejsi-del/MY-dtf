// Limits only password authentication and explicit startup reads. Other requests
// (PrintExp, uploads, payment RPCs, token refresh, etc.) pass through untouched.
export const STARTUP_MS = 15000;
export function deadlineError(){return new Error('connection timeout — startup');}
export function withStartupDeadline(run, ms=STARTUP_MS){
  const controller=new AbortController();
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{reject(deadlineError());controller.abort();},ms);});
  return Promise.race([Promise.resolve().then(()=>run(controller.signal)),deadline]).finally(()=>clearTimeout(timer));
}
export function authFetch(origin, fetcher=globalThis.fetch.bind(globalThis), ms=STARTUP_MS){
  return (input,init)=>{
    let url;
    try{url=new URL(typeof input==='string'||input instanceof URL?input:input.url,origin);}catch(_){return fetcher(input,init);}
    const method=(init?.method||(typeof Request!=='undefined'&&input instanceof Request?input.method:'GET')).toUpperCase();
    const boundedAuth=(url.pathname.endsWith('/auth/v1/token')&&url.searchParams.get('grant_type')==='password')||(url.pathname.endsWith('/auth/v1/user')&&method==='GET')||url.pathname.endsWith('/auth/v1/logout');
    if(url.origin!==new URL(origin).origin||!boundedAuth)return fetcher(input,init);
    return withStartupDeadline(async signal=>{
      const original=init?.signal??(typeof Request!=='undefined'&&input instanceof Request?input.signal:null);
      const c=new AbortController(),abort=()=>c.abort();
      signal.addEventListener('abort',abort,{once:true}); original?.addEventListener('abort',abort,{once:true});
      if(signal.aborted||original?.aborted)abort();
      try{return await fetcher(input,{...init,signal:c.signal});}
      finally{signal.removeEventListener('abort',abort);original?.removeEventListener('abort',abort);}
    },ms);
  };
}
