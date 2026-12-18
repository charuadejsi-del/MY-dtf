export const personKey=p=>p.kind+':'+p.id;
export function algeriaDay(now=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;}
export const rateOn=(rates,day)=>[...(rates||[])].filter(r=>r.effective<=day).sort((a,b)=>b.effective.localeCompare(a.effective))[0]?.rate??null;
export const formatDA=c=>c==null?'—':(Number(c)/100).toLocaleString('fr-DZ',{maximumFractionDigits:2})+' دج';
export function eligiblePins(pins,rows){const used=new Set((rows||[]).flatMap(p=>(p.links||[]).map(l=>JSON.stringify([l.serial,l.pin]))));return (pins||[]).map(p=>({...p,key:JSON.stringify([p.serial,p.pin])})).filter(p=>!p.link?.worker_id&&!used.has(p.key));}
const errors={personnel_invalid:'ملف العامل غير صالح أو غير نشط.',personnel_name_exists:'يوجد عامل بهذا الاسم. اختر الملف الموجود.',personnel_request_conflict:'طلب مكرر ببيانات مختلفة.',pin_account_linked:'الرقم مرتبط بحساب موجود.',pin_personnel_linked:'الرقم مرتبط بملف عامل آخر.',personnel_already_linked:'العامل مرتبط برقم آخر.',personnel_link_managed:'الرقم مرتبط بملف مهني؛ استعمل إدارة العمال.',personnel_end_link_first:'أنه ارتباط البصمة أولاً قبل إيقاف العامل.',personnel_link_overlap:'فترة الارتباط تتداخل مع ارتباط سابق لهذا العامل.',link_end_invalid:'تاريخ نهاية الربط أو الرقم غير صالح.',invalid_correction:'أدخل سبباً من 3 إلى 200 حرف وتاريخاً صالحاً.',rate_invalid:'سعر الساعة أو التاريخ غير صالح.',rate_closed_period:'لا يمكن تعديل سعر فترة أجور محفوظة.',period_invalid:'الفترة غير صالحة.',pin_not_found:'رقم البصمة غير موجود.',link_overlap:'توجد فترة ربط متداخلة.',link_mode_locked:'التعديل غير متاح في وضع احتساب الأجور.',admin_only:'هذه العملية متاحة للمدير فقط.'};
export function personnelError(e){const m=String(e?.message||e||'');return Object.entries(errors).find(([k])=>m.includes(k))?.[1]||'تعذّر تنفيذ العملية. تحقق من الاتصال ثم أعد المحاولة.';}

export function calendarDays(from,to,lines){if(!from||!to||from>to)return [];const a=new Date(from+'T00:00:00Z'),b=new Date(to+'T00:00:00Z');if(!Number.isFinite(+a)||!Number.isFinite(+b)||(b-a)/86400000>61)return [];const m=new Map((lines||[]).map(l=>[l.day,l]));const result=[];for(let d=new Date(a);d<=b;d.setUTCDate(d.getUTCDate()+1)){const day=d.toISOString().slice(0,10);result.push({day,line:m.get(day)||null});}return result;}

// Stopped login accounts are never displayed in the active personnel workspace.
export const visiblePersonnel=rows=>(rows||[]).filter(p=>p.kind!=='account'||p.active===true);

// Preserve legacy links while exposing a single entry in the admin navigation.
export function chronosRoute(hash){const value=String(hash||'').replace(/^#/,'');if(value==='payroll'||value==='chronos/payroll')return {mode:'payroll',worker:''};const match=/^chronos\/payroll\/([0-9a-f-]{36})$/i.exec(value);return match?{mode:'payroll',worker:match[1]}:{mode:'day',worker:''};}
export const payrollTeam=(staff,archive=false)=>(staff||[]).filter(w=>w.role!=='admin'&&w.role!=='client'&&(archive?w.active===false:w.active===true));

// Local personnel remain separate from authentication accounts; both use the same ledger UUID.
export function unifiedPayrollWorkers(staff,personnel){const workers=new Map((staff||[]).filter(x=>x.role!=='admin'&&x.role!=='client').map(x=>[x.id,{...x,kind:'account'}]));for(const x of personnel||[]){if(x.kind!=='local')continue;if(workers.has(x.id))throw Error('payroll_identity_collision');workers.set(x.id,{id:x.id,full_name:x.name,role:x.job||'عامل',kind:'local',active:x.active===true});}return [...workers.values()];}
export function canConfirmChronosDay(line,today){return !!line&&typeof line.day==='string'&&line.day<today&&!line.review&&Number.isInteger(line.minutes)&&line.minutes>0&&line.minutes<=1440&&line.rate!=null;}
