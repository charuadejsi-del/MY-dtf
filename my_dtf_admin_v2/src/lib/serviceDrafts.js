// A service refresh must never replace an unsaved form, even when focus moves.
export function copyService(row){return {...row,price_tiers:JSON.parse(JSON.stringify(row.price_tiers||[]))};}
export function reconcileServices(remote,local,dirty){
 const byId=new Map(local.map(row=>[row.id,row]));
 return remote.map(row=>dirty.has(row.id)&&byId.has(row.id)?byId.get(row.id):copyService(row));
}
export function serviceNumber(value){
 const s=String(value??'').trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[٫,]/g,'.');
 if(!/^\d+(?:\.\d*)?$/.test(s))return NaN;
 const n=Number(s);return Number.isFinite(n)&&n>=0?n:NaN;
}
