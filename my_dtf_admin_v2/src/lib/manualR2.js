// Explicit transport compatibility only; never fall back after an authorized request fails.
export async function manualR2Mode(r){
 if(!r?.verify||!r?.manualVersion)throw Error('حدّث برنامج Windows أولاً');
 const v=Number(await r.manualVersion());
 if(v>=3&&typeof r.downloadOrderAuthorized==='function')return 'header';
 if(v===2&&typeof r.downloadOrder==='function')return 'legacy';
 throw Error('حدّث برنامج Windows أولاً');
}
export function downloadManualR2(r,mode,url,name,client,size,token){
 const u=new URL(url);
 if(u.origin!=='https://mydtf-files.mydtf.workers.dev'||u.username||u.password||u.hash||!['/file','/workflow/file'].includes(u.pathname)||u.searchParams.has('t')||typeof token!=='string'||!token)throw Error('غير مسموح');
 if(mode==='header')return r.downloadOrderAuthorized(u.href,name,client,size,token);
 if(mode==='legacy'){
  // Older embedded Windows bridges require a query credential. Server still verifies the same ticket.
  u.searchParams.set('t',token);
  return r.downloadOrder(u.href,name,client,size);
 }
 throw Error('حدّث برنامج Windows أولاً');
}
