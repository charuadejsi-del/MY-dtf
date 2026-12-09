// Presentation only: no writes, no RPC, no collector changes.
const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
const nonnegative=v=>finite(v)&&Number(v)>=0?Number(v):null;
export function machineCardDisplay(x,lv){
 const active=lv.activeJob===true&&['printing','paused'].includes(lv.state)&&!lv.preparing;
 const readable=active&&lv.live_quality!=='ambiguous'&&lv.reader_diagnostic!=='units_unverified';
 const printed=readable?nonnegative(lv.printed_m):null;
 const planned=readable?nonnegative(lv.planned_m):null;
 const rem=printed!==null&&planned!==null&&planned>0&&printed<=planned?planned-printed:null;
 const progress=active&&finite(lv.progress)&&Number(lv.progress)>=0&&Number(lv.progress)<=100?Number(lv.progress):null;
 const speed=readable&&lv.state==='printing'&&lv.live_quality==='consistent'&&finite(lv.speed_m_h)&&Number(lv.speed_m_h)>0&&Number(lv.speed_m_h)<=500?Number(lv.speed_m_h):null;
 const direct=readable&&lv.state==='printing'&&lv.live_quality==='consistent'?nonnegative(lv.remaining_seconds):null;
 const estimated=direct===null&&rem!==null&&speed!==null&&rem/speed<=168?Math.ceil(rem/speed*60)*60:null;
 const link=x.print_client;
 const linked=(active||lv.preparing===true)&&!!lv.job_name&&link?.job_name===lv.job_name&&link?.printer_key===lv.printer_key&&Math.abs(Date.parse(link.read_at)-Date.parse(lv.read_at))<=15000;
 return {active,printed,planned,rem,progress,speed,eta:direct??estimated,estimated:estimated!==null,client:linked?link.client_name:null,order:linked?link.order_code:null};
}
