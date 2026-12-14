<script>
 import {cashboxTick} from '../lib/operationSync.js';
 import {moneyCents,confirmAction} from '../lib/smartInput.js';
 import {rpc,viewRpc,errMsg} from '../lib/sb.js';
 import {ordersTick,toast} from '../lib/store.js';
 import {dateKey,da} from '../lib/nexusPayroll.js';
 import NexusMetric from './NexusMetric.svelte';
 let from=dateKey().slice(0,7)+'-01',to=dateKey(),day=dateKey(),openingDay=dateKey(),openingAmount='',amount='',direction='out',note='',classDay=dateKey();
 let report=null,error='',loading=false,busy=false,seq=0,request=null;
 const cents=moneyCents;
 function valid(v,zero=false){return Number.isSafeInteger(cents(v))&&(zero?cents(v)>=0:cents(v)>0);}
 $: if(from&&to&&from<=to)load(from,to,$cashboxTick);else{seq++;report=null;}
 async function load(a,b,tick){const id=++seq;loading=true;error='';try{const data=await viewRpc('dtf_cashbox_report',{p_from:a,p_to:b});if(id===seq){report=data;error='';}}catch(e){if(id===seq){error=errMsg(e);}}finally{if(id===seq)loading=false;}}
 async function mutate(fn,args,message,withId=false){if(busy)return;const key=JSON.stringify([fn,args]);if(withId&&(!request||request.key!==key))request={key,id:crypto.randomUUID()};busy=true;error='';try{await rpc(fn,withId?{...args,p_request:request.id}:args);request=null;toast(message);await load(from,to);return true;}catch(e){error=errMsg(e);return false;}finally{busy=false;}}
 async function open(){if(!valid(openingAmount,true)||!openingDay||!await confirmAction('هل الرصيد '+da(cents(openingAmount))+' هو النقد الموجود في بداية يوم '+openingDay+'، قبل حركات ذلك اليوم؟ لا يمكن استبدال الرصيد بعد افتتاح الصندوق.'))return;await mutate('dtf_cashbox_open',{p_day:openingDay,p_amount:cents(openingAmount)},'تم افتتاح الصندوق',true);}
 async function add(){if(!valid(amount)||!note.trim()||!await confirmAction('تأكيد تسجيل حركة نقدية '+da(cents(amount))+'؟ لا تكرر دفعة موجودة في سجل الأجور أو المصادر أدناه.'))return;if(await mutate('dtf_cashbox_manual',{p_day:day,p_direction:direction,p_amount:cents(amount),p_note:note.trim()},'حُفظت الحركة',true)){amount='';note='';}}
 async function classify(s,method){if(!classDay||!await confirmAction('تأكيد تصنيف '+s.description+' بمبلغ '+da(s.amount)+' في '+classDay+' على أنه '+(method==='cash'?'نقدي داخل الصندوق أو خارجه':'غير نقدي')+'؟'))return;await mutate('dtf_cashbox_classify',{p_kind:s.kind,p_source_id:s.source_id,p_day:classDay,p_method:method},'حُفظ التصنيف');}
</script>
<section class="cashbox" dir="rtl">
 <div class="card cash-hero">
  <div class="row between wrap"><div><h2>NEXUS CASHBOX</h2><p class="muted small">حركة النقد الفعلية · الدينار الجزائري</p></div><button class="btn quiet" disabled={busy||loading} on:click={()=>load(from,to)}>تحديث</button></div>
  <div class="grid g2"><div><label>من</label><input type="date" bind:value={from} max={dateKey()} disabled={busy}/></div><div><label>إلى</label><input type="date" bind:value={to} max={dateKey()} disabled={busy}/></div></div>
  {#if error}<p class="notice red" role="alert">{error}</p>{/if}
  {#if loading}<p class="muted small">جارٍ تحميل الصندوق...</p>{/if}
  {#if report&&!report.configured}
    <div class="notice small">لا يوجد رصيد افتتاحي مسجل. أدخل النقد الموجود في بداية التاريخ المختار، قبل أي حركات في ذلك اليوم. لا يتم اختراع رصيد أو تحويل الأموال.</div>
    <div class="grid g2"><div><label>تاريخ الافتتاح</label><input type="date" bind:value={openingDay} max={dateKey()}/></div><div><label>الرصيد الافتتاحي (دج)</label><input type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={openingAmount}/></div></div>
    <button class="btn ok" disabled={busy||!valid(openingAmount,true)||!openingDay} on:click={open}>افتتاح الصندوق</button>
  {:else if report?.beforeOpening}<p class="notice small">هذه الفترة تسبق افتتاح الصندوق في {report.openingDay}.</p>
  {:else if report?.configured}
    <div class="cash-kpis">
     <NexusMetric label="رصيد بداية الفترة" value={da(report.balanceBefore)} icon="wallet"/>
     <NexusMetric label="المداخيل المؤكدة" value={da(report.income)} icon="coins"/>
     <NexusMetric label="المصروفات المؤكدة" value={da(report.outflow)} icon="wallet"/>
     <NexusMetric label="منها نقد الأجور والتسبيقات" value={da(report.payrollOut)} icon="team"/>
    </div>
    <div class="cash-balance"><span>الرصيد النقدي المسجل</span><strong>{da(report.closing)}</strong><small>افتتاح {report.openingDay} · {report.pendingCount} عملية مصدر غير مصنفة</small></div>
    {#if report.pendingCount>0}<p class="notice small">الرصيد غير مكتمل حتى تصنيف المبالغ المستلمة أو المدفوعة فعلاً. قارنه بالنقد الموجود قبل اعتماد الإغلاق.</p>{/if}
  {/if}
 </div>
 {#if report?.configured&&!report.beforeOpening}
 <div class="card cash-panel"><h3>إضافة حركة نقدية أخرى</h3><p class="muted small">للإيداعات والمصاريف التي لا تظهر في الأجور أو المصادر المسجلة. لا تسجل الأجر أو التسبيق مرتين.</p>
  <div class="grid g2"><div><label>التاريخ الفعلي</label><input type="date" bind:value={day} min={report.openingDay} max={dateKey()}/></div><div><label>الاتجاه</label><select bind:value={direction}><option value="in">دخول نقدي</option><option value="out">خروج نقدي</option></select></div><div><label>المبلغ (دج)</label><input type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={amount}/></div><div><label>سبب الحركة</label><input bind:value={note} maxlength="250"/></div></div>
  <button class="btn" disabled={busy||!valid(amount)||!note.trim()} on:click={add}>تأكيد تسجيل الحركة</button>
 </div>
 <div class="card cash-panel"><h3>تسوية المداخيل والموردين والموزعين</h3><p class="muted small">المبلغ الأصلي يؤخذ من سجل العملية. اختر نقدي فقط إذا وصل إلى الصندوق أو خرج منه فعلاً. كل مصدر يُصنف مرة واحدة.</p>
  <label>تاريخ الحركة النقدية الفعلي</label><input type="date" bind:value={classDay} min={report.openingDay} max={dateKey()}/>
  {#each report.pending as s (s.kind+':'+s.source_id)}
   <div class="row between wrap cash-line"><div><b>{s.description} #{s.source_id}</b><div class="muted small">{s.day} · {da(s.amount)}</div></div><div class="row wrap"><button class="btn ok sm" disabled={busy} on:click={()=>classify(s,'cash')}>نقدي</button><button class="btn quiet sm" disabled={busy} on:click={()=>classify(s,'transfer')}>تحويل</button><button class="btn quiet sm" disabled={busy} on:click={()=>classify(s,'other')}>غير نقدي</button></div></div>
  {:else}<p class="muted small">لا توجد مصادر معلقة حتى نهاية الفترة.</p>{/each}
  {#if report.pendingCount>report.pending.length}<p class="muted small">تظهر أول {report.pending.length} عملية من {report.pendingCount}. صنّفها ثم حدّث القائمة.</p>{/if}
 </div>
 <div class="card cash-panel"><h3>سجل النقد</h3><div class="cash-table"><table><thead><tr><th>التاريخ</th><th>العملية</th><th>دخول</th><th>خروج</th></tr></thead><tbody>{#each report.movements as m (m.kind+':'+m.id)}<tr><td>{m.day}</td><td>{m.description}</td><td>{m.direction==='in'?da(m.amount):'—'}</td><td>{m.direction==='out'?da(m.amount):'—'}</td></tr>{/each}</tbody></table></div>{#if report.entries>report.movements.length}<p class="muted small">آخر {report.movements.length} حركة؛ الإجماليات تشمل كل الحركات.</p>{/if}</div>
 {/if}
</section>
<style>
.cashbox{display:grid;gap:14px}.cash-hero,.cash-panel{padding:18px;display:grid;gap:12px}.cash-hero{background:linear-gradient(135deg,#193b2c,#14251e)}.cash-hero h2,.cash-panel h3{margin:0}.cash-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}.cash-balance{display:grid;gap:5px;padding:16px;background:#1c392c;border:1px solid #38664d;border-radius:10px}.cash-balance strong{font-size:30px;color:#8ae3ad}.cash-line{border-bottom:1px solid #2d493b;padding:10px 0}.cash-table{overflow:auto}
</style>
