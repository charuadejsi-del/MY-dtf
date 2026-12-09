// Merge live readings without re-fetching stock, jobs or customer identity.
export function mergeLiveReading(rows,l){
 if(!Array.isArray(rows)||!l?.machine_id||!l.printer_key)return rows;
 const t=Date.parse(l.read_at);if(!Number.isFinite(t))return rows;
 return rows.map(x=>{
   if(x.id!==l.machine_id||x.printexp_id!==l.printer_key)return x;
   const old=Date.parse(x.live?.read_at);
   if(Number.isFinite(old)&&t<old)return x;
   return {...x,live:l,live_error:false};
 });
}
