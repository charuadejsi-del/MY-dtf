<script>
  import { rpc, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  export let run;
  export let onDone = () => {};
  let accepted = '', reason = '', busy = false, error = '', request = null;
  const reported = Number(run.reported_m);
  const planned = run.planned_m == null ? null : Number(run.planned_m);
  $: normalized = accepted.trim().replace(',', '.');
  $: value = Number(normalized);
  $: valid = /^\d+(?:\.\d{1,3})?$/.test(normalized) && Number.isFinite(value) && value >= 0 && value <= reported && reason.trim().length >= 3 && reason.trim().length <= 450;
  function choose(v, why) { accepted = String(v); reason = why; }
  async function save() {
    if (!valid || busy) return;
    const key = normalized + ':' + reason.trim();
    if (!request || request.key !== key) request = { key, id: crypto.randomUUID() };
    busy = true; error = '';
    try {
      await rpc('dtf_quality_assess', {p_run:run.id,p_accepted:value,p_reason:reason.trim(),p_request:request.id});
      toast('تم حفظ تقييم الجودة دون خصم جديد للفيلم'); onDone(); closeModal();
    } catch (e) { error = errMsg(e); }
    finally { busy = false; }
  }
</script>
<h2>تأكيد جودة الطباعة</h2>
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
<label for="quality-reason">سبب التقييم</label>
<input id="quality-reason" bind:value={reason} maxlength="450" disabled={busy} placeholder="مثال: أول جزء صالح والباقي تالف">
{#if normalized && Number.isFinite(value) && value>=0 && value<=reported}
  <p>الهدر: <b>{(reported-value).toFixed(3)} م</b>{#if planned!==null} · المتبقي لهذه الطبعة: <b>{Math.max(planned-value,0).toFixed(3)} م</b>{/if}</p>
{/if}
{#if error}<p class="red small" role="alert">{error}</p>{/if}
{#if run.recovery_job_id}<p class="notice small">طول الملف الأصلي: {run.recovery_target_m??'غير محدد'} م · الصالح السابق: {run.recovery_accepted_m??0} م. سيُجمع هذا التقييم مع المحاولات السابقة بعد الحفظ.</p>{/if}
<p class="muted small">التقييم نهائي بعد الحفظ، ولا يغلق الطلبية أو يغيّر ثمنها.</p>
<div class="row"><button class="btn grow" disabled={!valid||busy} on:click={save}>{busy?'جارٍ الحفظ…':'تأكيد التقييم'}</button><button class="btn quiet" disabled={busy} on:click={closeModal}>لاحقاً</button></div>
