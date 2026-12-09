// The station-token channel remains independent. User-authorized background work
// must belong to the currently validated account and stop before auth transitions.
let current=null;
export function allowSessionWork(profile){current=profile?.id?{id:profile.id,role:profile.role}:null;}
export function pauseSessionWork(){current=null;}
export function sessionWork(roles){return current&&(!roles||roles.includes(current.role))?current:null;}
export const sameSessionWork=owner=>!!owner&&owner===current;
export function filterReport(report,keys,limit=100){
 const eligible=x=>typeof x?.printer_key==='string'&&(!keys||keys.has(x.printer_key));
 return {live:(report.live||[]).filter(eligible),runs:(report.runs||[]).filter(eligible).slice(0,limit)};
}
// Only the authenticated administrative UI uses this guard. Auth and the
// device-token endpoint must remain accessible before a staff session exists.
export function requireRestSession(origin,anonKey,fetcher){
 const host=new URL(origin).origin;
 return (input,init)=>{
  const u=new URL(typeof input==='string'||input instanceof URL?input:input.url,origin);
  if(u.origin===host&&u.pathname.startsWith('/rest/v1/')){
   const headers=new Headers(init?.headers??(typeof Request!=='undefined'&&input instanceof Request?input.headers:undefined));
   const token=(headers.get('Authorization')||'').replace(/^Bearer\s+/i,'').trim();
   if(!token||token===anonKey)return Promise.resolve(new Response(JSON.stringify({code:'42501',message:'أعد تسجيل الدخول بحسابك'}),{status:401,headers:{'Content-Type':'application/json'}}));
  }
  return fetcher(input,init);
 };
}
