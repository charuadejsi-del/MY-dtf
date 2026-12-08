<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {toast,liveTick} from '../lib/store.js';
 import {da} from '../lib/nexusPayroll.js';
 import Icon from './Icon.svelte';
 export let counterOnly=false;
 const labels={reception:'Caisse Réception',vault1:'Coffre-fort 01',vault2:'Coffre-fort 02'};
 const kinds={opening:'رصيد افتتاحي',transfer:'تحويل داخلي',expense:'شراء أو مصروف مباشر',withdrawal:'سحب مال',deposit:'إيداع مال',variance:'فرق الجرد',payroll_payment:'تسديد أجر',payroll_advance:'تسبيق عامل',customer:'دفعة زبون',supplier:'دفعة مورد',courier:'تحصيل موزع'};
 const cats={cleaning:'التنظيف',maintenance:'الصيانة',parts:'قطع الغيار',packaging:'التغليف',transport:'النقل',utilities:'الكهرباء والخدمات',food:'الأكل والمشروبات',other:'أخرى'};
 const cents=v=>String(v??'').trim()===''?NaN:Math.round(Number(v)*100);
 const valid=(v,zero=false)=>Number.isSafeInteger(cents(v))&&cents(v)>=(zero?0:1);
 const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
 let data=null,error='',busy=false,loading=false,seq=0,request=null,pending={count:0,items:[]},allocation={};
 let openR='',open1='',open2='',actual='',why='',keep='500',one='',two='',kind='expense',source='reception',destination='vault1',amount='',reason='',category='other',limit='',lastReceipt=null;
 let countMode=false,notes=Object.fromEntries([2000,1000,500,200,100,50,20,10,5,2,1].map(x=>[x,0]));
 $: counted=Object.entries(notes).reduce((s,[v,n])=>s+Number(v)*Math.max(0,Math.floor(Number(n)||0)),0);
 $: admin=data?.role==='admin'&&!counterOnly;
 $: accounts=data?.accounts||[];
 $: drawer=accounts.find(a=>a.code==='reception')?.balance??0;
 $: session=data?.session;
 $: visibleAccounts=counterOnly?accounts.filter(a=>a.code==='reception'):accounts;
 $: total=visibleAccounts.reduce((n,a)=>n+Number(a.balance),0);
 $: splitOk=[keep,one,two,actual].every(v=>valid(v,true))&&cents(keep)+cents(one)+cents(two)===cents(actual);
 $: moveSource=kind==='deposit'?null:source;
 $: moveDestination=kind==='deposit'||kind==='transfer'?destination:null;
 $: load($liveTick);
 async function load(tick){const id=++seq;loading=true;try{const [d,p]=await Promise.all([rpc('dtf_treasury_report'),rpc('dtf_treasury_pending')]);if(id===seq){data=d;pending=p;}}catch(e){if(id===seq){data=null;error=errMsg(e);}}finally{if(id===seq)loading=false;}}
 async function run(fn,args,receiptKind,withId=true){if(busy)return;const key=JSON.stringify([fn,args]);if(withId&&(!request||request.key!==key))request={key,id:crypto.randomUUID()};busy=true;error='';try{const result=await rpc(fn,withId?{...args,p_request:request.id}:args);request=null;if(receiptKind)lastReceipt={type:receiptKind,result};toast('تم تسجيل العملية');await load();return true;}catch(e){error=errMsg(e);return false;}finally{busy=false;}}
 function init(){if(![openR,open1,open2].every(v=>valid(v,true))||!confirm('تأكيد الأرصدة التي جردتها فعلياً؟ لا تُحتسب الأرصدة القديمة مرة أخرى.'))return;run('dtf_treasury_initialize',{p_reception:cents(openR),p_vault1:cents(open1),p_vault2:cents(open2)},null);}
 async function openDrawer(){if(!valid(actual,true)||!confirm('تأكيد المبلغ الموجود فعلياً في الكونتوار؟'))return;if(await run('dtf_treasury_open',{p_actual:cents(actual),p_reason:why},'open')){actual='';why='';}}
 async function closeDrawer(){if(!session||!splitOk||!confirm('تأكيد إغلاق الكونتوار وتوزيع الأموال بين الخزنات؟'))return;if(await run('dtf_treasury_close',{p_session:session.id,p_actual:cents(actual),p_keep:cents(keep),p_vault1:cents(one),p_vault2:cents(two),p_reason:why},'close')){actual='';why='';one='';two='';}}
 async function move(){if(!valid(amount)||!reason.trim()||moveSource===moveDestination||!confirm('تأكيد حركة مالية فعلية بقيمة '+da(cents(amount))+'؟'))return;if(await run('dtf_treasury_move',{p_kind:kind,p_source:moveSource,p_destination:moveDestination,p_amount:cents(amount),p_reason:reason,p_category:kind==='expense'?category:null},'move')){amount='';reason='';}}
 async function resolve(s,method){const key=s.kind+':'+s.source_id;const account=method==='cash'?allocation[key]:null;if(method==='cash'&&!account){error='اختر مصدر أو وجهة المال';return;}if(!confirm('تأكيد تسوية '+da(s.amount)+'؟'))return;await run('dtf_treasury_resolve',{p_kind:s.kind,p_source_id:s.source_id,p_method:method,p_account:account},null);}
 function printReceipt(type,r){if(!r)return;const win=window.open('','_blank','width=850,height=900');if(!win){toast('اسمح بالنوافذ المنبثقة وأعد الطباعة',true);return;}let rows=type==='move'?[['نوع العملية',kinds[r.kind]||r.kind],['المصدر',labels[r.source]||'—'],['الوجهة',labels[r.destination]||'—'],['المبلغ',da(r.amount)],['السبب',r.reason],['التاريخ',r.at],['المرجع',r.id]]:[['الجلسة',r.id],['التاريخ',r.day],['الرصيد المتوقع',da(type==='open'?r.opening_expected:r.closing_expected)],['الجرد الفعلي',da(type==='open'?r.opening_actual:r.closing_actual)],...(type==='close'?[['الباقي',da(r.retained)],['الخزنة الأولى',da(r.vault1)],['الخزنة الثانية',da(r.vault2)]]:[]),['السبب',type==='open'?r.opening_reason:r.closing_reason]];win.opener=null;win.document.write('<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:15mm}body{font:15px sans-serif;color:#17291e}h1{text-align:center}td{padding:10px;border-bottom:1px solid #ddd}table{width:100%;border-collapse:collapse}</style><h1>debieb Graphic</h1><h2>NEXUS TREASURY X</h2><table>'+rows.map(([k,v])=>'<tr><td>'+esc(k)+'</td><td>'+esc(v)+'</td></tr>').join('')+'</table><p>إمضاء المسؤول: __________________</p></html>');win.document.close();win.focus();win.print();}
</script>
<section dir="rtl" class="treasury">
 <div class="card tx-hero"><div class="row between wrap"><div><h2>NEXUS TREASURY X</h2><p class="muted small">مركز القيادة المالية · سجل النقد</p></div><button class="btn quiet" disabled={loading||busy} on:click={()=>load()}>تحديث</button></div>
 {#if error}<div class="notice red" role="alert">{error}</div>{/if}
 {#if loading}<p class="muted small">جارٍ قراءة الحسابات...</p>{/if}
 {#if data&&!data.configured}
 <div class="notice">الجرد الافتتاحي يبدأ سجلاً جديداً للخزنات الثلاث. راجع وأغلق السجل القديم أولاً؛ الأرصدة التاريخية لا تُنقل تلقائياً.</div>
 {#if admin}<div class="tx-grid">{#each [['الكونتوار',openR],['الخزنة الأولى',open1],['الخزنة الثانية',open2]] as item,i}<div><label>{item[0]} (دج)</label><input type="number" min="0" step=".01" value={item[1]} on:input={e=>{if(i===0)openR=e.currentTarget.value;else if(i===1)open1=e.currentTarget.value;else open2=e.currentTarget.value}}/></div>{/each}</div><button class="btn ok" disabled={busy||![openR,open1,open2].every(v=>valid(v,true))} on:click={init}>تأكيد الجرد الافتتاحي</button>{:else}<p>اطلب من المدير تهيئة الخزنات.</p>{/if}
 {:else if data?.configured}
 <p class="muted small">{admin?'إجمالي السيولة النقدية المسجلة':'رصيد الكونتوار المسجل'}</p><strong class="tx-total">{da(total)}</strong>
 <div class="tx-grid">{#each visibleAccounts as a}<div class="tx-account"><Icon name={a.code==='reception'?'wallet':'lock'} size={24}/><small>{a.label}</small><b>{da(a.balance)}</b></div>{/each}</div>
 {/if}</div>
 {#if lastReceipt}<div class="card tx-panel"><h3>تم حفظ العملية</h3><p class="muted small">الطباعة اختيارية ولا تُعيد تسجيل الحركة.</p><div class="row wrap"><button class="btn quiet" on:click={()=>printReceipt(lastReceipt.type,lastReceipt.result)}>طباعة الوصل / PDF</button><button class="btn ok" on:click={()=>lastReceipt=null}>إنهاء دون طباعة</button></div></div>{/if}
 {#if data?.configured}
 <div class="card tx-panel"><h3>{session?'إغلاق الكونتوار':'فتح الكونتوار'}</h3><p class="muted small">{session?'جلسة '+session.day:'لا توجد جلسة مفتوحة'} · المتوقع {da(drawer)}</p>
 <label>الجرد الفعلي (دج)</label><input type="number" min="0" step=".01" bind:value={actual}/>
 <button class="btn quiet sm" on:click={()=>countMode=!countMode}>{countMode?'إخفاء العد':'عدّ الأوراق والقطع النقدية'}</button>
 {#if countMode}<div class="tx-grid">{#each Object.keys(notes).map(Number).sort((a,b)=>b-a) as d}<div><label>{d} دج</label><input type="number" min="0" step="1" bind:value={notes[d]}/></div>{/each}</div><div class="row between"><b>{da(counted*100)}</b><button class="btn quiet sm" on:click={()=>actual=String(counted)}>اعتماد الجرد</button></div>{/if}
 {#if valid(actual,true)}<p class:tx-danger={cents(actual)!==drawer}>فرق الجرد: {da(cents(actual)-drawer)} {#if cents(actual)!==drawer} · يحتاج موافقة المدير{/if}</p>{/if}
 <label>سبب الفرق إن وجد</label><input bind:value={why} maxlength="500"/>
 {#if session}<div class="tx-grid"><div><label>يبقى للغد (دج)</label><input type="number" min="0" step=".01" bind:value={keep}/></div><div><label>إلى Coffre 01</label><input type="number" min="0" step=".01" bind:value={one}/></div><div><label>إلى Coffre 02</label><input type="number" min="0" step=".01" bind:value={two}/></div></div>
 <div class="row wrap"><button class="btn quiet sm" disabled={!valid(actual,true)||!valid(keep,true)||cents(actual)<cents(keep)} on:click={()=>{one=String((cents(actual)-cents(keep))/100);two='0'}}>الكل إلى الخزنة 01</button><button class="btn quiet sm" disabled={!valid(actual,true)||!valid(keep,true)||cents(actual)<cents(keep)} on:click={()=>{two=String((cents(actual)-cents(keep))/100);one='0'}}>الكل إلى الخزنة 02</button></div>
 <button class="btn ok" disabled={busy||!splitOk||pending.count>0} on:click={closeDrawer}>تأكيد الإغلاق والتحويل</button>
 {:else}<button class="btn ok" disabled={busy||!valid(actual,true)} on:click={openDrawer}>فتح الكونتوار</button>{/if}</div>
 <div class="card tx-panel"><h3>SMART EXPENSES · الحركات المالية</h3>
 {#if admin}<label>نوع الحركة</label><select bind:value={kind} on:change={()=>{source='reception';destination=kind==='deposit'?'reception':'vault1';}}>{#each ['expense','withdrawal','deposit','transfer'] as k}<option value={k}>{kinds[k]}</option>{/each}</select>{/if}
 {#if kind!=='deposit'}<label>مصدر المال</label><select bind:value={source}>{#each visibleAccounts as a}<option value={a.code}>{a.label}</option>{/each}</select>{/if}
 {#if admin&&(kind==='deposit'||kind==='transfer')}<label>وجهة المال</label><select bind:value={destination}>{#each accounts as a}<option value={a.code}>{a.label}</option>{/each}</select>{/if}
 {#if kind==='expense'}<label>فئة المصروف</label><select bind:value={category}>{#each Object.entries(cats) as [k,v]}<option value={k}>{v}</option>{/each}</select>{/if}
 <label>ماذا اشتريت أو سبب الحركة؟ (إجباري)</label><input bind:value={reason} maxlength="500"/>
 <label>المبلغ (دج)</label><input type="number" min=".01" step=".01" bind:value={amount}/>
 <button class="btn ok" disabled={busy||!valid(amount)||!reason.trim()||moveSource===moveDestination} on:click={move}>حفظ الحركة</button></div>
 {#if admin}<div class="card tx-panel"><h3>سقف مصروفات عامل الكونتوار</h3><p class="muted small">السقف الحالي: {data.expenseLimit==null?'غير محدد':da(data.expenseLimit)}</p><input type="number" min=".01" step=".01" bind:value={limit} placeholder="دج · فارغ لإلغاء السقف"/><button class="btn quiet" disabled={busy||(String(limit??'')!==''&&!valid(limit))} on:click={()=>run('dtf_treasury_expense_limit',{p_limit:String(limit??'')===''?null:cents(limit)},null,false)}>حفظ السقف</button></div>{/if}
 {#if pending.count>0}<div class="card tx-panel"><h3>التسويات المعلقة ({pending.count})</h3><p class="notice small">يجب تسوية هذه العمليات قبل الإغلاق.</p>{#if admin}{#each pending.items as s (s.kind+':'+s.source_id)}<div class="tx-line"><div><b>{s.kind==='courier'?'استلام من موزع':s.kind==='supplier_purchase'?'شراء من مورد':'تسديد مورد'} #{s.source_id}</b><p>{da(s.amount)} · {s.note||''}</p></div><div><select aria-label="مصدر أو وجهة النقد" bind:value={allocation[s.kind+':'+s.source_id]}><option value="">اختر الخزنة</option>{#each accounts as a}<option value={a.code}>{a.label}</option>{/each}</select><div class="row wrap"><button class="btn ok sm" disabled={busy} on:click={()=>resolve(s,'cash')}>نقدي</button><button class="btn quiet sm" disabled={busy} on:click={()=>resolve(s,'transfer')}>تحويل</button><button class="btn quiet sm" disabled={busy} on:click={()=>resolve(s,'other')}>أخرى</button></div></div></div>{/each}{:else}<p>اطلب من المدير تسوية العمليات المعلقة.</p>{/if}</div>{/if}
 <div class="card tx-panel"><h3>Journal financier · آخر 200 حركة</h3>{#each data.movements.filter(m=>!counterOnly||m.source==='reception'||m.destination==='reception') as m (m.id)}<div class="tx-line"><div><b>{kinds[m.kind]||m.kind}</b><p class="muted small">{labels[m.source]||'—'} → {labels[m.destination]||'—'} · {m.reason}</p><small>{new Date(m.at).toLocaleString('fr-DZ',{timeZone:'Africa/Algiers'})}</small></div><div><b>{da(m.amount)}</b><button class="btn quiet sm" on:click={()=>printReceipt('move',m)}>وصل</button></div></div>{:else}<p>لا توجد حركات بعد.</p>{/each}</div>
 <div class="card tx-panel"><h3>جلسات الكونتوار · آخر 30 جلسة</h3>{#each data.sessions as s (s.id)}<div class="row between wrap tx-line"><div><b>{s.day}</b><p class="muted small">{s.closed_at?'مغلقة · الباقي '+da(s.retained):'مفتوحة'}</p></div><button class="btn quiet sm" on:click={()=>printReceipt(s.closed_at?'close':'open',s)}>التقرير</button></div>{/each}</div>
 {/if}
</section>
<style>
.treasury{display:grid;gap:14px}.tx-hero,.tx-panel{display:grid;gap:11px;padding:18px}.tx-hero{background:linear-gradient(135deg,#19382a,#14241c);border:1px solid #365640}.tx-hero h2,.tx-panel h3{margin:0}.tx-total{font-size:32px;color:#a0e5b4}.tx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px}.tx-account{display:grid;gap:8px;padding:14px;border:1px solid #3d5947;border-radius:12px;background:#1f3328}.tx-account b{font-size:19px;color:#e4c58b}.tx-line{display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #34483c;padding:10px 0}.tx-line p{margin:4px 0}.tx-line>div:last-child{display:grid;gap:6px;text-align:end}.tx-danger{color:#f29b91}
</style>
