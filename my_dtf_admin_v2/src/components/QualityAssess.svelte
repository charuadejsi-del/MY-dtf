<script>
  import { rpc, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  export let run;
  export let onDone = () => {};
  export let required=false;
  const cancelled=['cancelled','failed'].includes(run.outcome);
  const reasons=['عطل في الآلة','مشكلة الحبر أو الألوان','مشكلة الرولو','الملف غير صالح','إيقاف اختياري','سبب آخر'];
  let cancelReason='',detail='';
  let accepted = '', reason = '', busy = false, error = '', request = null;
  const reported = Number(run.reported_m);
  const planned = run.planned_m == null ? null : Number(run.planned_m);
  $: normalized = accepted.trim().replace(',', '.');
  $: value = Number(normalized);
  $: reasonText=cancelled?(cancelReason==='سبب آخر'?detail.trim():cancelReason+(detail.trim()?' — '+detail.trim():'')):reason.trim();
  $: valid = /^\d+(?:\.\d{1,3})?$/.test(normalized) && Number.isFinite(value) && value >= 0 && value <= reported && reasonText.length >= 3 && reasonText.length <= 450 && (!cancelled||!!cancelReason) && !run.needs_review;
  function choose(v, why) { accepted = String(v); if(!cancelled)reason = why; }
  async function save() {
    if (!valid || busy) return;
    const key = normalized + ':' + reasonText;
    if (!request || request.key !== key) request = { key, id: crypto.randomUUID() };
    busy = true; error = '';
    try {
      await rpc('dtf_quality_assess', {p_run:run.id,p_accepted:value,p_reason:reasonText,p_request:request.id});
      toast('تم حفظ تقييم الجودة وتحديث المتبقي دون خصم جديد للفيلم'); closeModal(); onDone();
    } catch (e) { error = errMsg(e); }
    finally { busy = false; }
  }
</script>
<h2>{cancelled?'تقييم إلغاء الطباعة':'تأكيد جودة الطباعة'}</h2>
{#if required}<p class="notice warn small">توقف مؤكد من PrintExp — أكمل التقييم قبل متابعة العمل.</p>{/if}
<p><b>{run.job_name || 'ملف الطباعة'}</b> · {run.machine_name || ''}</p>
<p>المطبوع الفعلي: <b dir="ltr">{reported} m</b>{#if planned !== null} · المطلوب: <b dir="ltr">{planned} m</b>{/if}</p>
<p class="muted small">هل الجزء الذي خرج من الآلة صالح للاستعمال؟ افحصه فعلياً. هذا التقييم لا يخصم من الرولو مرة أخرى.</p>
<div class="row wrap">
  <button class="btn ok" disabled={busy} on:click={()=>choose(reported,'الجزء المطبوع صالح بالكامل')}>صالح بالكامل</button>
  <button class="btn quiet" disabled={busy} on:click={()=>choose(0,'الجزء المطبوع تالف بالكامل')}>تالف بالكامل</button>
  <button class="btn quiet" disabled={busy} on:click={()=>{accepted='';reason='';}}>صالح جزئياً</button>
</div>
<label for="quality-accepted">الأمتار الصالحة (0 إلى {reported})</label>
<input id="quality-accepted" dir="ltr" inputmode="decimal" bind:value={accepted} disabled={busy} placeholder="0.000">
{#if cancelled}<label for="cancel-reason">سبب الإلغاء (إجباري)</label><select id="cancel-reason" bind:value={cancelReason} disabled={busy}><option value="">اختر السبب</option>{#each reasons as item}<option value={item}>{item}</option>{/each}</select><label for="cancel-detail">{cancelReason==='سبب آخر'?'اكتب السبب':'تفاصيل إضافية (اختياري)'}</label><input id="cancel-detail" bind:value={detail} maxlength="390" disabled={busy}/>{:else}<label for="quality-reason">سبب التقييم</label><input id="quality-reason" bind:value={reason} maxlength="450" disabled={busy} placeholder="مثال: أول جزء صالح والباقي تالف">{/if}
{#if run.needs_review}<p class="notice warn small">أكد طول الطبعة أولاً من مراجعة قراءة الآلة قبل تقييم الجودة.</p>{/if}
{#if normalized && Number.isFinite(value) && value>=0 && value<=reported}
  <p>الهدر: <b>{(reported-value).toFixed(3)} م</b>{#if planned!==null} · المتبقي لهذه الطبعة: <b>{Math.max(planned-value,0).toFixed(3)} م</b>{/if}</p>
{/if}
{#if run.order_target_m!=null&&normalized&&Number.isFinite(value)&&value>=0&&value<=reported}<p class="notice small">MD{run.order_code} · المطلوب: {Number(run.order_target_m).toFixed(3)} م · الصالح بعد التقييم: {(Number(run.order_accepted_m||0)+value).toFixed(3)} م · المتبقي للزبون: <b>{Math.max(Number(run.order_remaining_m||0)-value,0).toFixed(3)} م</b></p>{/if}
{#if error}<p class="red small" role="alert">{error}</p>{/if}
{#if run.recovery_job_id}<p class="notice small">طول الملف الأصلي: {run.recovery_target_m??'غير محدد'} م · الصالح السابق: {run.recovery_accepted_m??0} م. سيُجمع هذا التقييم مع المحاولات السابقة بعد الحفظ.</p>{/if}
<p class="muted small">التقييم نهائي بعد الحفظ، ولا يغلق الطلبية أو يغيّر ثمنها.</p>
<div class="row"><button class="btn grow" disabled={!valid||busy} on:click={save}>{busy?'جارٍ الحفظ…':'تأكيد التقييم'}</button>{#if !required}<button class="btn quiet" disabled={busy} on:click={closeModal}>لاحقاً</button>{/if}</div>
