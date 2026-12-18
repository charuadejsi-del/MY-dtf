<script>
 import { onMount, onDestroy } from 'svelte';
 import { sb, q } from '../lib/sb.js';
 import { hm, linkError } from '../lib/chronosView.js';
 import { moneyCents } from '../lib/smartInput.js';
 import { ROLE } from '../lib/fmt.js';
 import { rateOn, formatDA, eligiblePins, personKey, personnelError, algeriaDay } from '../lib/chronosPersonnel.js';
 let rows=[],pins=[],selected='',search='',filter='all',busy=false,loading=true,err='',notice='',name='',job='',createPin='',createRate='',effective=algeriaDay(),request=null,rate='',rateDay=algeriaDay(),attachPin='',from=algeriaDay().slice(0,7)+'-01',to=algeriaDay(),estimate=null,estimateLoading=false,estimateError='',seq=0,destroyed=false;
 $: person=rows.find(p=>personKey(p)===selected);
 $: visible=rows.filter(p=>(filter==='all'||p.kind===filter)&&String(p.name||'').toLocaleLowerCase().includes(search.toLocaleLowerCase()));
 $: options=eligiblePins(pins,rows);
 $: today=algeriaDay();
 async function call(fn,args={}) { return q(sb.rpc(fn,args)); }
 async function reload() {
  loading=true;err='';
  try {const [r,p]=await Promise.all([call('chronos_personnel_directory'),call('chronos_pins')]);if(destroyed)return;rows=r||[];pins=p||[];}
  catch(e){if(!destroyed)err=personnelError(e);}
  finally{if(!destroyed)loading=false;}
 }
 onMount(reload);
 onDestroy(()=>{destroyed=true;seq++});
 function choose(p){selected=personKey(p);rate='';attachPin='';notice='';err='';estimate=null;seq++;estimateLoading=false;}
 async function preview(p,a,b){
  if(!p||!a||!b||a>b||b>today)return;
  const n=++seq;estimateLoading=true;estimate=null;estimateError='';
  try{const v=await call('chronos_personnel_estimate',{p_kind:p.kind,p_id:p.id,p_from:a,p_to:b});if(n===seq&&!destroyed)estimate=v;}
  catch(e){if(n===seq&&!destroyed)estimateError=personnelError(e);}
  finally{if(n===seq&&!destroyed)estimateLoading=false;}
 }
 function selectPin(value){return options.find(p=>p.key===value);}
 async function create(){
  if(busy||loading)return;
  const n=name.trim(),j=job.trim(),c=moneyCents(createRate);
  if(!n||n.length>80||j.length>80||(createRate.trim()&&(!Number.isSafeInteger(c)||c<=0))){err='تحقق من الاسم والوظيفة وسعر الساعة.';return;}
  const k=JSON.stringify([n,j]);
  if(!request||request.k!==k)request={k,id:crypto.randomUUID()};
  const pin=selectPin(createPin);
  if(createPin&&!pin){err='الرقم المحدد لم يعد متاحًا.';return;}
  if(!window.confirm('إنشاء ملف عامل بدون حساب؟ الأجر والبصمات للمعاينة فقط في هذه المرحلة.'))return;
  busy=true;err='';notice='';let created=false;
  try{
   const id=await call('chronos_personnel_create',{p_request:request.id,p_name:n,p_job:j});created=true;
   if(createRate.trim())await call('chronos_personnel_rate',{p_kind:'local',p_id:id,p_effective:effective,p_rate:c});
   if(pin)await call('chronos_personnel_attach',{p_personnel:id,p_serial:pin.serial,p_pin:pin.pin});
   name='';job='';createRate='';createPin='';request=null;await reload();selected='local:'+id;notice='تم إنشاء ملف العامل دون إنشاء حساب دخول.';
  }catch(e){err=(created?'تم إنشاء الملف؛ تعذّر إكمال الأجر أو الربط. يمكن إكمالهما من بطاقة العامل. ':'')+personnelError(e);if(created){const id=request.id;name='';job='';createRate='';createPin='';request=null;await reload();selected='local:'+id;err='تم إنشاء الملف؛ تعذّر إكمال الأجر أو الربط. '+personnelError(e);}}
  finally{busy=false;}
 }
 async function saveRate(){
  if(!person||busy)return;const p=person,c=moneyCents(rate);
  if(!Number.isSafeInteger(c)||c<=0||!rateDay){err='أدخل سعر الساعة وتاريخ السريان.';return;}
  if(!window.confirm(p.kind==='account'?'حفظ سعر الساعة في نظام الأجور الحالي من التاريخ المحدد؟':'حفظ سعر الساعة التقديري من التاريخ المحدد؟'))return;
  busy=true;err='';notice='';
  try{await call('chronos_personnel_rate',{p_kind:p.kind,p_id:p.id,p_effective:rateDay,p_rate:c});rate='';await reload();notice='تم حفظ سعر الساعة.';await preview(p,from,to);}
  catch(e){err=personnelError(e);}finally{busy=false;}
 }
 async function attach(){
  const p=person,pin=selectPin(attachPin);if(!p||p.kind!=='local'||!pin||busy)return;
  if(!window.confirm(pin.link?'ربط الملف بفترة الربط الحالية لهذا الرقم؟ ستُنسب بصمات هذه الفترة لهذا الملف للمعاينة.':'ربط الرقم بهذا العامل ابتداءً من اليوم؟ لن تُنسب البصمات السابقة تلقائياً.'))return;
  busy=true;err='';notice='';
  try{await call('chronos_personnel_attach',{p_personnel:p.id,p_serial:pin.serial,p_pin:pin.pin});attachPin='';await reload();notice='تم ربط العامل بالبصمة.';await preview(p,from,to);}
  catch(e){err=personnelError(e);}finally{busy=false;}
 }
</script>
<section dir="rtl" class="chronos-personnel">
 <div class="card" style="margin-bottom:12px">
  <div class="row between wrap"><div><h2>إدارة العمال · NEXUS CHRONOS PRO</h2><p class="faint small">ملفات مهنية مستقلة عن حساب الدخول · عرض تقديري للبصمات</p></div><button class="btn quiet" disabled={busy||loading} on:click={reload}>تحديث</button></div>
  <p class="small">الوضع الحالي لا يغيّر مصدر الأجور. العمال بدون حساب لديهم ملف مستقل وأجر تقديري فقط؛ لا يتم تسجيل السلف أو الدفعات لهم من هنا. أصحاب الحسابات يستعملون نظام الأجور الحالي.</p>
 </div>
 {#if err}<div class="card red small" role="alert">{err}</div>{/if}
 {#if notice}<div class="card teal small" role="status">{notice}</div>{/if}
 <div class="grid g3" style="margin-bottom:12px">
  <div class="card"><div class="faint tiny">العمال في السجل</div><b>{rows.length}</b></div>
  <div class="card"><div class="faint tiny">لديهم حساب</div><b>{rows.filter(p=>p.kind==='account').length}</b></div>
  <div class="card"><div class="faint tiny">بدون حساب</div><b>{rows.filter(p=>p.kind==='local').length}</b></div>
 </div>
 <details class="card" style="margin-bottom:12px">
  <summary><b>إضافة عامل بدون حساب</b></summary>
  <div class="grid g2" style="margin-top:10px">
   <label>الاسم الكامل<input bind:value={name} maxlength="80" disabled={busy} placeholder="اسم العامل"/></label>
   <label>الوظيفة<input bind:value={job} maxlength="80" disabled={busy} placeholder="مثلاً: الإنتاج"/></label>
   <label>الأجر التقديري بالساعة (دج)<input bind:value={createRate} inputmode="decimal" disabled={busy} placeholder="اختياري"/></label>
   <label>تاريخ سريان الأجر<input type="date" bind:value={effective} disabled={busy}/></label>
   <label>رقم البصمة (اختياري)<select bind:value={createPin} disabled={busy||loading}><option value="">ربط لاحقاً</option>{#each options as p (p.key)}<option value={p.key}>#{p.pin} · {p.link?.name||'غير مربوط'} · {p.serial}</option>{/each}</select></label>
  </div>
  <p class="faint tiny">لا بريد إلكتروني ولا كلمة مرور. عند اختيار رقم مربوط باسم سابق تُستخدم فترة الربط الحالية؛ الرقم غير المربوط يبدأ من اليوم.</p>
  <button class="btn ok" disabled={busy||loading||!name.trim()} on:click={create}>إنشاء ملف العامل</button>
 </details>
 <div class="grid g2">
  <div class="card">
   <div class="row between wrap"><b>دليل العمال</b><a href="#payroll" class="btn quiet tiny">NEXUS PAYROLL</a></div>
   <input placeholder="بحث بالاسم" bind:value={search} aria-label="بحث عن عامل"/>
   <select bind:value={filter} aria-label="تصفية العمال"><option value="all">الجميع</option><option value="account">لديهم حساب</option><option value="local">بدون حساب</option></select>
   {#if loading}<div class="spinner"></div>{:else}
   {#each visible as p (personKey(p))}
    <button class="person-row" class:chosen={selected===personKey(p)} disabled={busy} on:click={()=>choose(p)}>
      <span><b>{p.name}</b><small class="faint">{p.kind==='account'?'حساب موجود':'بدون حساب'} · {ROLE[p.job]||p.job||'—'}{!p.active?' · موقوف':''}</small><small>{p.links?.length?p.links.map(l=>'#'+l.pin).join('، '):'غير مربوط'}</small></span>
      <span>{rateOn(p.rates,today)==null?'بدون أجر':formatDA(rateOn(p.rates,today))+' /س'}</span>
    </button>
   {:else}<div class="faint small">لا توجد نتائج</div>{/each}{/if}
  </div>
  <div class="card">
   {#if person}
    <h3>{person.name}</h3>
    <p class="small">{person.kind==='account'?'عامل بحساب · سعر الساعة من NEXUS PAYROLL':'عامل بدون حساب · تقدير غير مالي'}</p>
    <div class="small">البصمة: {person.links?.length?person.links.map(l=>'#'+l.pin+' منذ '+l.from).join('، '):'غير مربوط'}</div>
    {#if person.kind==='local'&&!person.links?.length&&person.active}
      <label>ربط رقم البصمة<select bind:value={attachPin} disabled={busy}><option value="">اختر الرقم</option>{#each options as p (p.key)}<option value={p.key}>#{p.pin} · {p.link?.name||'غير مربوط'}</option>{/each}</select></label>
      <button class="btn quiet" disabled={busy||!attachPin} on:click={attach}>حفظ الربط</button>
    {:else if person.kind==='account'}<p class="faint tiny">تعديل ارتباط الحساب من تبويب ربط الأرقام بالعمال.</p>{/if}
    <div class="grid g2" style="margin-top:12px">
      <label>سعر الساعة (دج)<input bind:value={rate} inputmode="decimal" disabled={busy||!person.active}/></label>
      <label>يسري من<input type="date" bind:value={rateDay} disabled={busy||!person.active}/></label>
    </div>
    <button class="btn ok" disabled={busy||!person.active||!rate.trim()} on:click={saveRate}>حفظ سعر الساعة</button>
    <details style="margin:12px 0"><summary>تاريخ أسعار الساعة ({person.rates?.length||0})</summary>{#each person.rates||[] as r}<div class="row between small"><span>{r.effective}</span><b>{formatDA(r.rate)} /س</b></div>{:else}<p class="faint small">لم يحدد سعر بعد</p>{/each}</details>
    <hr/>
    <h3>معاينة ساعات وأجر ZKTeco</h3>
    <div class="grid g2"><label>من<input type="date" bind:value={from} max={today}/></label><label>إلى<input type="date" bind:value={to} max={today}/></label></div>
    <button class="btn quiet" disabled={busy||estimateLoading||!from||!to||from>to||to>today} on:click={()=>preview(person,from,to)}>معاينة الفترة</button>
    {#if estimateError}<p class="red small" role="alert">{estimateError}</p>{/if}
    {#if estimateLoading}<div class="spinner"></div>{:else if estimate}
     <div class="grid g2" style="margin:10px 0"><div><small class="faint">ساعات مكتملة</small><h3>{hm(estimate.minutes)}</h3></div><div><small class="faint">تقدير غير معتمد</small><h3 class="teal">{formatDA(estimate.gross_estimate)}</h3></div></div>
     <p class="small">أيام للمراجعة: {estimate.review_days} · أيام بلا تعريفة: {estimate.missing_rate_days}</p>
     <div class="table-wrap"><table><thead><tr><th>اليوم</th><th>الساعات</th><th>الأجر التقديري</th></tr></thead><tbody>{#each estimate.lines as l (l.day)}<tr><td>{l.day}</td><td>{hm(l.minutes)}</td><td>{l.review?'مراجعة':l.amount==null?'بدون أجر':formatDA(l.amount)}</td></tr>{:else}<tr><td colspan="3">لا توجد جلسات مرتبطة</td></tr>{/each}</tbody></table></div>
    {/if}
   {:else}<p class="faint">اختر عاملاً لعرض ملفه وسعر الساعة.</p>{/if}
  </div>
 </div>
</section>
<style>
 .wrap{flex-wrap:wrap}
 .person-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:right;padding:10px;margin-top:6px;border:1px solid var(--faint);border-radius:8px;background:transparent;color:inherit}
 .person-row small{display:block}
 .person-row.chosen{border-color:var(--teal)}
 label{display:block;margin:6px 0}
 label input,label select{width:100%;min-width:0;display:block}
 details summary{cursor:pointer}
</style>
