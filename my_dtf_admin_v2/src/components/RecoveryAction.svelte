<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {closeModal,toast,liveTick} from '../lib/store.js';
 export let run;export let kind;export let onDone=()=>{};
 let target='',unit='m',selected='',confirmed=false,busy=false,error='';
 $: normalized=target.trim().replace(',','.');
 $: n=Number(normalized)/(unit==='cm'?100:1);
 $: valid=confirmed&&(kind==='finish'||(kind==='link'&&!!selected)||(kind==='target'&&/^\d+(?:\.\d{1,3})?$/.test(normalized)&&Number.isFinite(n)&&n>0&&n<=100000&&Math.abs(n*1000-Math.round(n*1000))<0.000001));
 async function save(){if(!valid||busy)return;busy=true;error='';try{
  if(kind==='target')await rpc('dtf_recovery_target',{p_job:run.recovery_job_id,p_target:Math.round(n*1000)/1000});
  else if(kind==='link')await rpc('dtf_recovery_link',{p_job:selected,p_run:run.id});
  else await rpc('dtf_finish_printing',{p_order:run.order_id});
  toast('تم تسجيل العملية');onDone();liveTick.update(x=>x+1);closeModal();
 }catch(e){error=errMsg(e);}finally{busy=false;}}
</script>
<h2>{kind==='target'?'تحديد طول الملف الأصلي':kind==='link'?'ربط طبعة الاستكمال':'تأكيد انتهاء الطلبية'}</h2>
<p><b>MD{run.order_code||''}</b> · {run.job_name}</p>
{#if kind==='target'}
 <p>أدخل الطول الكامل المطلوب لهذا الملف، وليس الأمتار المتبقية.</p>
 <div class="row"><input class="grow" dir="ltr" inputmode="decimal" bind:value={target} placeholder="الطول"><select bind:value={unit} aria-label="وحدة الطول"><option value="m">متر</option><option value="cm">سنتيمتر</option></select></div>
 {#if n>0}<p>الطول المعتمد: <b dir="ltr">{n.toFixed(3)} m</b></p>{/if}
{:else if kind==='link'}
 <p>اختر الملف الذي تكمل طبعته فعلياً. لا تربط ملفاً مختلفاً لمجرد تشابه الاسم.</p>
 <select bind:value={selected} aria-label="ملف الاسترجاع"><option value="">اختر الملف</option>{#each run.recovery_candidates||[] as c}<option value={c.job_id}>{c.job_key} · {c.remaining_m??'—'} م متبقية</option>{/each}</select>
{:else}
 <p>تأكد أن جميع ملفات الطلبية مطبوعة وصالحة فعلياً، وليس فقط الملف المسترجع. سيصبح البون متاحاً بعد التأكيد.</p>
{/if}
<label class="row"><input type="checkbox" bind:checked={confirmed} disabled={busy}>أؤكد صحة المعلومات بعد الفحص الفعلي</label>
{#if error}<p class="red small" role="alert">{error}</p>{/if}
<div class="row"><button class="btn grow" disabled={!valid||busy} on:click={save}>تأكيد</button><button class="btn quiet" disabled={busy} on:click={closeModal}>إلغاء</button></div>
