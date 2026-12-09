// Display metrics only when the live source and job association are reliable.
const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
const nonnegative=v=>finite(v)&&Number(v)>=0?Number(v):null;
export function fleetMetrics(x,lv){
 const active=lv.activeJob===true&&['printing','paused'].includes(lv.state)&&!lv.preparing;
 const reliable=active&&lv.live_quality==='consistent'&&lv.reader_diagnostic!=='units_unverified'&&lv.metric_units_verified!==false;
 const printed=reliable?nonnegative(lv.printed_m):null,planned=reliable?nonnegative(lv.planned_m):null;
 const remaining=printed!==null&&planned!==null&&planned>=printed?planned-printed:null;
 const progress=active&&finite(lv.progress)&&Number(lv.progress)>=0&&Number(lv.progress)<=100?Number(lv.progress):null;
 const speed=reliable&&lv.state==='printing'&&finite(lv.speed_m_h)&&Number(lv.speed_m_h)>0&&Number(lv.speed_m_h)<=500?Number(lv.speed_m_h):null;
 const nativeEta=reliable&&lv.state==='printing'?nonnegative(lv.remaining_seconds):null;
 const estimate=nativeEta===null&&remaining!==null&&speed!==null&&remaining/speed<=168?Math.ceil(remaining/speed*3600):null;
 const link=x.print_client,delta=Math.abs(Date.parse(link?.read_at)-Date.parse(lv.read_at));
 const linked=active&&!!lv.job_name&&link?.job_name===lv.job_name&&link?.printer_key===lv.printer_key&&Number.isFinite(delta)&&delta<=15000;
 return {active,reliable,printed,planned,remaining,progress,speed,eta:nativeEta??estimate,estimated:nativeEta===null&&estimate!==null,client:linked?link.client_name:null,order:linked?link.order_code:null};
}
