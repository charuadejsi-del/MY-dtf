// Preview-only payroll. Integer centimes and minutes; no production writes.
export const blank=()=>({version:1,rates:{},days:{},advances:[],periods:[],slips:[]});
export function decode(raw){try{const s=JSON.parse(raw);if(s?.version===1&&s.rates&&s.days&&Array.isArray(s.advances)&&Array.isArray(s.periods)&&Array.isArray(s.slips))return s}catch(_){}return blank()}
export const dateKey=(v=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
const dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const money=(v,positive=false)=>{if(v===''||v==null||!Number.isFinite(Number(v))||Number(v)<0||Number(v)>1e8||(positive&&Number(v)<=0))throw Error('المبلغ غير صالح');const n=Math.round(Number(v)*100);if(positive&&!n)throw Error('المبلغ غير صالح');return n};
const id=()=>crypto.randomUUID();
const covered=(s,w,day)=>s.periods.some(p=>p.workerId===w&&day>=p.from&&day<=p.to);
export function setRate(s,w,from,value){if(!w||!dateOK(from))throw Error('حدد العامل والتاريخ');const rate=money(value,true);const old=s.rates[w]||[];return {...s,rates:{...s.rates,[w]:[...old.filter(x=>x.from!==from),{from,rate}].sort((a,b)=>a.from.localeCompare(b.from))}}}
export const rateAt=(s,w,day)=>(s.rates[w]||[]).filter(r=>r.from<=day).at(-1)?.rate??null;
export function attendanceDays(rows,w,from,to){
 const by={};for(const a of rows||[]){if(a.user_id!==w||a.work_date<from||a.work_date>to)continue;const k=a.work_date;const d=by[k]??(by[k]={date:k,intervals:[],review:false});const start=Date.parse(a.clock_in),end=Date.parse(a.clock_out);if(!a.clock_out||a.auto_closed||!Number.isFinite(start)||!Number.isFinite(end)||end<=start){d.review=true;continue}d.intervals.push([start,end])}
 return Object.values(by).map(d=>{const sorted=d.intervals.sort((a,b)=>a[0]-b[0]);const merged=[];for(const pair of sorted){const prev=merged.at(-1);if(prev&&pair[0]<=prev[1])prev[1]=Math.max(prev[1],pair[1]);else merged.push([...pair])}const mins=Math.round(merged.reduce((n,[a,b])=>n+b-a,0)/60000);return {date:d.date,minutes:mins,review:d.review||mins>1440,in:merged.length?new Date(merged[0][0]).toISOString():null,out:merged.length?new Date(merged.at(-1)[1]).toISOString():null,source:'attendance'}}).sort((a,b)=>a.date.localeCompare(b.date))
}
export function saveDay(s,w,day,hours,minutes,reason){if(!w||!dateOK(day)||covered(s,w,day))throw Error('اليوم غير صالح أو داخل فترة محفوظة');const h=Number(hours),m=Number(minutes);if(!Number.isInteger(h)||!Number.isInteger(m)||h<0||m<0||m>59||h*60+m>1440||!String(reason||'').trim())throw Error('حدد مدة صحيحة وسبب التصحيح');return {...s,days:{...s.days,[w]:{...s.days[w],[day]:{date:day,minutes:h*60+m,review:false,source:'manual',reason:String(reason).trim().slice(0,200)}}}}}
export function addAdvance(s,w,day,value,note=''){if(!w||!dateOK(day)||covered(s,w,day))throw Error('التاريخ داخل فترة محفوظة أو غير صالح');const a={id:id(),workerId:w,date:day,amount:money(value,true),note:String(note).slice(0,200),at:new Date().toISOString()};return {...s,advances:[a,...s.advances]}}
export function statement(s,w,from,to,rows){
 if(!w||!dateOK(from)||!dateOK(to)||from>to)throw Error('الفترة غير صالحة');
 const existing=s.periods.find(p=>p.workerId===w&&p.from===from&&p.to===to);
 if(existing)return {...existing,paid:s.slips.filter(p=>p.periodId===existing.id).reduce((n,p)=>n+p.amount,0),locked:true};
 if(s.periods.some(p=>p.workerId===w&&p.from<=to&&p.to>=from))throw Error('الفترة تتداخل مع كشف محفوظ؛ اختر الفترة الأصلية أو فترة جديدة');
 const by=Object.fromEntries(attendanceDays(rows,w,from,to).map(x=>[x.date,x]));for(const [day,x] of Object.entries(s.days[w]||{}))if(day>=from&&day<=to)by[day]=x;
 const lines=Object.values(by).sort((a,b)=>a.date.localeCompare(b.date)).map(x=>{const rate=rateAt(s,w,x.date);return {...x,rate,amount:rate===null||x.review?null:Math.round(x.minutes*rate/60)}});
 const advances=s.advances.filter(a=>a.workerId===w&&a.date>=from&&a.date<=to).sort((a,b)=>a.date.localeCompare(b.date));const gross=lines.reduce((n,x)=>n+(x.amount||0),0);const advance=advances.reduce((n,a)=>n+a.amount,0);
 return {workerId:w,from,to,lines,advances,gross,advance,minutes:lines.reduce((n,x)=>n+x.minutes,0),paid:0,locked:false,issues:lines.some(x=>x.amount===null)};
}
export const balance=p=>p.gross-p.advance-p.paid;
export function settle(s,p,workerName,value,method='cash'){
 if(!p||p.issues||!p.lines.length)throw Error('راجع الساعات والأجر أولاً');
 const amount=money(value);const existing=s.periods.find(x=>x.id===p.id);let saved=existing;
 if(!saved){if(s.periods.some(x=>x.workerId===p.workerId&&x.from<=p.to&&x.to>=p.from))throw Error('تداخل الفترات');saved={...p,id:id(),locked:true,workerName,paid:0}}
 const already=s.slips.filter(x=>x.periodId===saved.id).reduce((n,x)=>n+x.amount,0);const due=saved.gross-saved.advance-already;
 if(due<0)throw Error('التسبيقات تتجاوز الأجر؛ راجع الحساب يدوياً');
 if(amount>due||(!amount&&due!==0)||(!amount&&s.slips.some(x=>x.periodId===saved.id)))throw Error('المبلغ يتجاوز المتبقي أو سبق التسديد');
 const slip={id:id(),periodId:saved.id,workerId:p.workerId,workerName:saved.workerName||workerName,from:saved.from,to:saved.to,lines:saved.lines,advances:saved.advances,gross:saved.gross,advance:saved.advance,minutes:saved.minutes,previous:already,amount,remaining:due-amount,method,at:new Date().toISOString()};
 return {state:{...s,periods:existing?s.periods:[saved,...s.periods],slips:[slip,...s.slips]},slip}
}
export const hours=n=>Math.floor(n/60)+' س '+String(n%60).padStart(2,'0')+' د';
export const signedHours=n=>(n>0?'+':n<0?'−':'')+hours(Math.abs(Number(n)||0));
// Rewards / penalties block of a statement (server field `discipline`, from 2026-12-01).
export function disciplineRows(p){const d=p&&p.discipline;if(!d||!(Number(d.reward_minutes)||Number(d.penalty_minutes)))return [];return [['المكافآت',signedHours(Number(d.reward_minutes))],['العقوبات',signedHours(-Number(d.penalty_minutes))],['الصافي (مكافآت − عقوبات)',signedHours(Number(d.net_minutes))+' · '+(Number(d.amount)>0?'+':'')+da(Number(d.amount))]];}
export const da=n=>(Number(n||0)/100).toLocaleString('fr-DZ',{minimumFractionDigits:2,maximumFractionDigits:2})+' دج';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function slipHtml(p,shop='debieb Graphic'){
 // One A4 page: header band, worker block, key figures, compact day table, advances, totals and signatures.
 const clock=v=>v?new Date(v).toLocaleTimeString('fr-DZ',{timeZone:'Africa/Algiers',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
 const wd=d=>{try{return new Date(d+'T12:00:00+01:00').toLocaleDateString('ar-DZ',{weekday:'short',timeZone:'Africa/Algiers'});}catch{return '';}};
 const lines=p.lines||[],adv=p.advances||[],smart=lines.some(x=>x.smart_policy);
 const sum=k=>lines.reduce((n,x)=>n+Number(x[k]||0),0);
 const due=Math.max(0,p.gross-p.advance-p.previous);
 const dense=lines.length>22?' dense':'';
 const title=p.previewOnly?'كشف حساب العامل':'وصل تسديد الأجر';
 const tag=p.previewOnly?'معاينة — ليست إيصال دفع':'وصل داخلي · مسجّل في النظام';
 const head='<tr><th>اليوم</th><th>الدخول</th><th>الخروج</th><th>المدة</th>'+(smart?'<th>عادي</th><th>إضافي</th><th>وجبة</th>':'<th>سعر الساعة</th>')+'<th>الأجر</th></tr>';
 const rows=lines.map(x=>'<tr'+(x.review?' class="rv"':'')+'><td><b>'+esc(String(x.date).slice(5).split('-').reverse().join('/'))+'</b> <small>'+esc(wd(x.date))+'</small>'+(x.source==='manual'?' <i>مصحّح</i>':'')+'</td><td>'+clock(x.in)+'</td><td>'+clock(x.out)+'</td><td>'+hours(x.minutes)+'</td>'+(smart?'<td>'+(x.smart_policy?hours(x.normal_minutes):'—')+'</td><td>'+(x.smart_policy&&x.overtime_minutes?hours(x.overtime_minutes)+'<small> ×1.5 · '+da(x.overtime_amount)+'</small>':x.unpaid_minutes?'<small>+'+x.unpaid_minutes+' د غير محتسبة</small>':'—')+'</td><td>'+(!x.smart_policy?'—':x.meal_cancelled?'<small>ملغاة</small>':da(x.meal_amount))+'</td>':'<td>'+da(x.rate)+'</td>')+'<td class="n">'+(x.amount==null?'مراجعة':da(x.amount))+'</td></tr>').join('');
 const foot='<tr class="tot"><td>المجموع · '+lines.length+' يوم</td><td></td><td></td><td>'+hours(p.minutes)+'</td>'+(smart?'<td>'+hours(sum('normal_minutes'))+'</td><td>'+hours(sum('overtime_minutes'))+'</td><td>'+da(sum('meal_amount'))+'</td>':'<td></td>')+'<td class="n">'+da(p.gross_attendance??p.gross)+'</td></tr>';
 const kpi=(k,v,c)=>'<div class="k'+(c?' '+c:'')+'"><span>'+k+'</span><b>'+v+'</b></div>';
 const disc=disciplineRows(p);
 const totals=(disc.length?[['أجر الحضور',da(p.gross_attendance??p.gross)]].concat(disc):[]).concat([['الأجر الإجمالي',da(p.gross)],['التسبيقات المحتسبة',da(p.advance)+(p.carryIn?' <small>(منها مرحّل '+da(p.carryIn)+')</small>':'')],['الدفعات السابقة',da(p.previous)],['المستحق قبل الدفع',da(due)]].concat(p.previewOnly?[]:[['المدفوع الآن',da(p.amount)]]).concat([['الباقي بعد الدفع',da(p.remaining)]]).concat(p.carryOut?[['فائض تسبيق مرحّل',da(p.carryOut)]]:[]));
 const css='@page{size:A4;margin:9mm 10mm}*{box-sizing:border-box}body{margin:0;font:10.5px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;color:#13211a;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
 +'.top{display:flex;justify-content:space-between;align-items:center;background:#0f2a1d;color:#fff;border-radius:8px;padding:10px 14px}.brand{font-size:19px;font-weight:800;letter-spacing:.5px;text-transform:uppercase}.brand small{display:block;font-size:9.5px;font-weight:400;color:#a8e2bf;letter-spacing:0}.doc{text-align:left}.doc b{display:block;font-size:14px}.doc span{font-size:9px;color:#a8e2bf}'
 +'.who{display:grid;grid-template-columns:1.3fr 1.5fr 1fr 1fr;gap:6px;margin:8px 0}.who div{border:1px solid #d5e3da;border-radius:6px;padding:5px 8px}.who span{display:block;font-size:8.5px;color:#5d7466}.who b{font-size:11.5px}'
 +'.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px}.k{background:#eef6f1;border-radius:6px;padding:6px 8px;border-right:3px solid #2fa463}.k span{display:block;font-size:8.5px;color:#4b6455}.k b{font-size:14px}.k.due{background:#fff6e0;border-right-color:#e2a400}'
 +'table{width:100%;border-collapse:collapse}th{background:#13211a;color:#fff;font-weight:600;font-size:9px;padding:4px 5px;text-align:right}td{padding:3px 5px;border-bottom:1px solid #e3ece6;white-space:nowrap}tbody tr:nth-child(even) td{background:#f6faf7}td small{color:#6a8073;font-size:8.5px}td i{font-style:normal;font-size:8px;color:#a06a00;border:1px solid #e2a400;border-radius:3px;padding:0 3px}.n{text-align:left;font-weight:700}tr.rv td{background:#fff3df!important}tr.tot td{background:#dfeee4!important;font-weight:800;border-top:2px solid #13211a}'
 +'.dense td{padding:2px 5px;font-size:9.5px}.bottom{display:grid;grid-template-columns:1fr 1.1fr;gap:10px;margin-top:8px;break-inside:avoid}.box{border:1px solid #d5e3da;border-radius:6px;padding:6px 8px}.box h3{margin:0 0 4px;font-size:10px;color:#2a6a46}.row{display:flex;justify-content:space-between;padding:2.5px 0;border-bottom:1px dashed #dbe6df}.row:last-child{border:0}.row.big{font-size:13px;font-weight:800;color:#0f2a1d;border-top:2px solid #13211a;border-bottom:0;margin-top:3px;padding-top:5px}'
 +'.sign{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px;break-inside:avoid}.sign div{border-top:1px solid #13211a;padding-top:3px;text-align:center;font-size:9.5px;height:44px}.note{margin-top:6px;font-size:8.5px;color:#5d7466;text-align:center}';
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+title+'</title><style>'+css+'</style></head><body>'
 +'<div class="top"><div class="brand">'+esc(shop)+'<small>'+title+'</small></div><div class="doc"><b>'+(p.previewOnly?'معاينة':'رقم '+esc(String(p.id||'').slice(0,8).toUpperCase()))+'</b><span>'+esc(tag)+'</span></div></div>'
 +'<div class="who"><div><span>العامل</span><b>'+esc(p.workerName)+'</b></div><div><span>الفترة</span><b dir="ltr" style="display:block;text-align:right;white-space:nowrap;unicode-bidi:isolate">'+esc(p.from)+' → '+esc(p.to)+'</b></div><div><span>'+(p.previewOnly?'تاريخ المعاينة':'تاريخ التسجيل')+'</span><b dir="ltr" style="display:block;text-align:right;white-space:nowrap;unicode-bidi:isolate">'+esc(String(p.at||'').slice(0,10))+'</b></div><div><span>مصدر الساعات</span><b>'+(p.source==='ZKTECO'||!p.source?'آلة البصمة ZKTeco':'كشف محفوظ')+'</b></div></div>'
 +'<div class="kpis">'+kpi('ساعات العمل',hours(p.minutes))+kpi('الأجر الإجمالي',da(p.gross))+kpi('التسبيقات',da(p.advance))+kpi(p.previewOnly?'المستحق':'الباقي بعد الدفع',da(p.previewOnly?due:p.remaining),'due')+'</div>'
 +'<table class="days'+dense+'"><thead>'+head+'</thead><tbody>'+rows+'</tbody><tfoot>'+foot+'</tfoot></table>'
 +'<div class="bottom"><div class="box"><h3>التسبيقات ('+adv.length+')</h3>'+(adv.length?adv.map(a=>'<div class="row"><span><bdi>'+esc(a.date)+'</bdi>'+(a.note?' · '+esc(a.note):'')+'</span><b>'+da(a.amount)+'</b></div>').join(''):'<div class="row"><span>لا توجد تسبيقات في هذه الفترة</span><b>0,00 دج</b></div>')+'</div>'
 +'<div class="box"><h3>الحساب</h3>'+totals.map(([k,v],i)=>'<div class="row'+(k.startsWith('الباقي')?' big':'')+'"><span>'+k+'</span><b>'+v+'</b></div>').join('')+(p.previewOnly?'':'<div class="row"><span>طريقة الدفع</span><b>'+esc(p.method==='cash'?'نقداً':p.method==='transfer'?'تحويل':'أخرى')+'</b></div>')+'</div></div>'
 +'<div class="sign"><div>إمضاء المدير</div><div>إمضاء العامل</div></div>'
 +'<div class="note">'+(p.previewOnly?'المبالغ تقديرية قبل التسديد · ':'')+'الساعات محسوبة من آلة البصمة بتوقيت الجزائر'+(smart?' · حتى 8 س: أجر عادي + وجبة · أقل من ساعة إضافية: لا تُحتسب والوجبة تبقى · ساعة إضافية فأكثر: تُلغى الوجبة وكل الإضافي ×1.5':'')+(lines.some(x=>x.source==='manual')?' · «مصحّح»: يوم صحّحه المدير مع سبب موثّق':'')+'</div>'
 +'</body></html>';
}
