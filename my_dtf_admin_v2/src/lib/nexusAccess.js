// Isolated UX sandbox. Never grants access to the live Supabase API.
export const ROLES={manager:'مسيّر',designer:'مصمّم',printer:'طابع',counter:'عامل الكونتوار',courier:'موزّع',presser:'عامل الضغط'};
export const GROUPS=[
 {id:'orders',name:'الطلبيات والزبائن',icon:'orders',items:[['order_view','رؤية الطلبيات'],['customer_view','رؤية معلومات الزبون'],['price_view','رؤية الأسعار'],['price_edit','تعديل أسعار الطلبيات'],['assign_order','توزيع الطلبيات'],['confirm_order','تأكيد الطلبيات'],['reject_order','رفض الطلبيات'],['trust_edit','إدارة الزبون المميّز'],['credit_edit','السماح بالدَّين']]},
 {id:'production',name:'الإنتاج والآلات',icon:'machine',items:[['design_work','معالجة التصميم وإرساله للطباعة'],['print_work','بدء وإنهاء الطباعة'],['press_work','استلام وتسجيل الضغط'],['machine_view','رؤية الآلات'],['machine_manage','إدارة الآلات'],['waste_record','تسجيل الهدر']]},
 {id:'shipping',name:'الطباعة والتوصيل',icon:'truck',items:[['receipt_print','طباعة وصل الطلبية'],['bordereau_print','استخراج Bordereau Yalidine'],['ship_manage','إدارة الشحن والتسليم']]},
 {id:'finance',name:'المالية والكونتوار',icon:'wallet',items:[['counter_work','إدخال طلبيات الكونتوار'],['payment_record','تسجيل الدفعات'],['sales_view','رؤية المبيعات'],['profit_view','رؤية الأرباح'],['debt_view','رؤية الديون']]},
 {id:'inventory',name:'المخزون',icon:'stock',items:[['stock_view','رؤية المخزون'],['stock_edit','تعديل المخزون والجرد'],['purchase_record','تسجيل المشتريات']]},
 {id:'admin',name:'الإدارة والأمان',icon:'settings',items:[['staff_view','رؤية الفريق والحضور'],['staff_manage','إدارة حسابات العمال'],['settings_edit','تعديل الإعدادات'],['audit_view','رؤية سجل العمليات']]}
];
export const KEYS=GROUPS.flatMap(g=>g.items.map(i=>i[0]));
const BASE={
 manager:['order_view','customer_view','price_view','price_edit','assign_order','confirm_order','reject_order','trust_edit','receipt_print','bordereau_print','ship_manage','counter_work','payment_record','sales_view','profit_view','debt_view','stock_view','stock_edit','purchase_record','machine_view','machine_manage','staff_view','audit_view','waste_record'],
 designer:['order_view','customer_view','confirm_order','reject_order','design_work'],
 printer:['order_view','customer_view','confirm_order','reject_order','print_work','machine_view','waste_record','receipt_print'],
 presser:['order_view','press_work'],
 counter:['order_view','customer_view','price_view','counter_work','payment_record','receipt_print','debt_view'],
 courier:['order_view','customer_view','ship_manage','receipt_print','bordereau_print']
};
export const template=role=>Object.fromEntries(KEYS.map(k=>[k,(BASE[role]||[]).includes(k)]));
export const emptyState=()=>({version:1,workers:{},stations:{},sessions:{},events:[],jobs:[]});
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const stamp=t=>new Date(t).toISOString();
const clean=s=>String(s||'').trim().slice(0,80);
export function decodeState(raw){try{const s=JSON.parse(raw);if(s?.version===1&&s.workers&&s.stations&&s.sessions&&Array.isArray(s.events)&&Array.isArray(s.jobs))return s}catch(_){}return emptyState()}
const event=(s,type,detail,t)=>({...s,events:[{id:globalThis.crypto.randomUUID(),type,at:stamp(t),...detail},...s.events].slice(0,300)});
export function worker(s,id,source){return s.workers[id]|| (source?{id,name:source.full_name,role:source.role,active:source.active!==false,permissions:template(source.role),demo:false}:null)}
export function can(w,key){return !!w&&w.active&&KEYS.includes(key)&&w.permissions[key]===true}
export function saveWorker(s,w,t=Date.now()){
 if(!ROLES[w.role]||!clean(w.name)||!w.id)throw Error('تحقق من الاسم والوظيفة');
 const old=s.workers[w.id];const next={id:w.id,name:clean(w.name),role:w.role,active:w.active!==false,demo:w.demo===true,permissions:Object.fromEntries(KEYS.map(k=>[k,w.permissions?.[k]===true]))};
 let a={...s,workers:{...s.workers,[w.id]:next}};
 if(!can(next,'machine_view')||!can(next,'print_work')||next.role!=='printer')for(const [id,v] of Object.entries(a.sessions))if(v.workerId===w.id)a=logout(a,id,t,'صلاحيات أو حالة العامل تغيّرت');
 return event(a,'permissions',{workerId:w.id,workerName:next.name,detail:old?'تحديث الصلاحيات':'حفظ ملف تجريبي'},t)
}
export function bindStation(s,{id,name,machineId,machineName,readerKey},t=Date.now()){
 if(!id||!clean(name)||!machineId||!clean(readerKey))throw Error('حدد اسم الحاسوب والآلة ومفتاح القارئ');
 if(Object.values(s.stations).some(x=>x.id!==id&&(x.machineId===machineId||x.readerKey===clean(readerKey))))throw Error('الآلة أو مفتاح القارئ مربوط بحاسوب آخر');
 if(s.sessions[id])s=logout(s,id,t,'تعديل ربط الحاسوب');
 const station={id,name:clean(name),machineId,machineName:clean(machineName),readerKey:clean(readerKey)};
 return event({...s,stations:{...s.stations,[id]:station}},'bind',{stationId:id,machineName:station.machineName,detail:station.name+' · '+station.readerKey},t)
}
export function expire(s,t=Date.now()){
 for(const [id,v] of Object.entries(s.sessions))if(day(new Date(v.startedAt))!==day(new Date(t)))s=logout(s,id,t,'انتهى يوم العمل التجريبي');
 return s
}
export function login(s,stationId,w,t=Date.now()){
 s=expire(s,t);const station=s.stations[stationId];
 if(!station||!w||w.role!=='printer'||!can(w,'machine_view')||!can(w,'print_work'))throw Error('يتطلب الإسناد طابعاً نشطاً بصلاحيات الآلة والطباعة');
 if(s.sessions[stationId]?.workerId===w.id)return s;
 if(s.sessions[stationId])s=logout(s,stationId,t,'انتقلت المسؤولية لطابع آخر');
 const session={workerId:w.id,workerName:w.name,stationId,machineId:station.machineId,machineName:station.machineName,startedAt:stamp(t)};
 return event({...s,sessions:{...s.sessions,[stationId]:session}},'login',{...session,detail:'إسناد تلقائي عند تسجيل الدخول التجريبي'},t)
}
export function logout(s,stationId,t=Date.now(),detail='تسجيل الخروج التجريبي'){
 const session=s.sessions[stationId];if(!session)return s;
 const sessions={...s.sessions};delete sessions[stationId];
 return event({...s,sessions},'logout',{...session,detail},t)
}
export function startJob(s,stationId,name,t=Date.now()){
 s=expire(s,t);const session=s.sessions[stationId];if(!session||!clean(name))throw Error('سجّل دخول الطابع وحدد الملف');
 if(s.jobs.some(j=>j.stationId===stationId&&j.outcome==='printing'))throw Error('توجد طبعة تجريبية جارية');
 const j={id:globalThis.crypto.randomUUID(),stationId,machineName:session.machineName,workerId:session.workerId,workerName:session.workerName,name:clean(name),startedAt:stamp(t),outcome:'printing',meters:null};
 return event({...s,jobs:[j,...s.jobs]},'print_start',{...j,detail:j.name},t)
}
export function finishJob(s,id,meters,outcome,t=Date.now()){
 const j=s.jobs.find(x=>x.id===id);const m=Number(meters);
 if(!j||j.outcome!=='printing'||meters===''||!Number.isFinite(m)||m<0||!['completed','cancelled','failed'].includes(outcome))throw Error('تحقق من الطبعة والأمتار');
 const next={...j,meters:m,outcome,endedAt:stamp(t)};
 return event({...s,jobs:s.jobs.map(x=>x.id===id?next:x)},'print_end',{...next,detail:j.name+' · '+m+' م'},t)
}
export const visibleActions=w=>GROUPS.map(g=>({...g,items:g.items.filter(([k])=>can(w,k))})).filter(g=>g.items.length);
export const dailyStats=(s,id,t=Date.now())=>{const jobs=s.jobs.filter(j=>j.workerId===id&&j.endedAt&&day(new Date(j.endedAt))===day(new Date(t)));return {machines:Object.values(s.sessions).filter(v=>v.workerId===id).length,meters:jobs.reduce((n,j)=>n+(j.meters||0),0),completed:jobs.filter(j=>j.outcome==='completed').length,cancelled:jobs.filter(j=>j.outcome!=='completed').length}};
