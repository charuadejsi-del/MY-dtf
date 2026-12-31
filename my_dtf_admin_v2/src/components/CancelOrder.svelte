<script>
  import {purgeCancelledR2} from '../lib/r2Cancelled.js';
  import {liquidConfirm} from '../lib/liquidAsk.js';
  // Rejet / annulation par l'admin, le gérant ou l'imprimeur, jusqu'à « قيد الطباعة ».
  import { rpc, errMsg } from '../lib/sb.js';
  import { toast, liveTick } from '../lib/store.js';
  import { da, m } from '../lib/fmt.js';
  export let o; export let role; export let meId; export let onDone = () => {};
  const REASONS = ['الزبون طلب الإلغاء', 'الصور غير واضحة', 'مشكل في الملف', 'عطل في الآلة', 'نفاد المادة'];
  const EARLY = ['المقاسات غير مناسبة للطباعة', 'الصورة تحتاج خلفية شفافة', 'محتوى غير مسموح بطباعته'];
  let open = false, by = 'workshop', reason = '', pv = null, pvErr = '', busy = false;
  $: mgr = role === 'admin' || role === 'manager';
  $: allowed = ['new', 'in_design', 'ready_to_print', 'printing'].includes(o?.status)
    && (mgr || (role === 'printer' && (!o.printer_id || o.printer_id === meId || o.machine_id)));
  $: if (open && o?.id && !pv && !pvErr) loadPreview();
  async function loadPreview() {
    try { pv = await rpc('dtf_order_cancel_preview', { p_order: o.id }); } catch (e) { pvErr = errMsg(e); }
  }
  $: started = pv?.printing;
  $: fee = by === 'client' ? +(pv?.fee || 0) : 0;
  async function go() {
    if (reason.trim().length < 3) { toast('اكتب سبب الإلغاء', true); return; }
    const msg = started
      ? `إلغاء الطلبية أثناء الطباعة؟\n${by === 'client' ? `يُسجَّل على الزبون ${da(fee)} عن ${m(pv.meters)} مطبوعة.` : 'لا يدفع الزبون شيئاً (الخطأ من الورشة).'}`
      : 'رفض هذه الطلبية؟ يصل السبب إلى الزبون.';
    if (!await liquidConfirm(msg,{danger:true})) return;
    busy = true;
    try {
      const r = await rpc('dtf_order_cancel', { p_order: o.id, p_reason: reason.trim(), p_by: by });
      toast(r?.status === 'cancelled' ? (+r.fee > 0 ? `أُلغيت — مستحق ${da(r.fee)}` : 'أُلغيت الطلبية') : 'رُفضت الطلبية');
      open = false; pv = null; purgeCancelledR2({force:true}); liveTick.update(n => n + 1); onDone();
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>

{#if o?.cancel_by && ['cancelled', 'rejected'].includes(o.status)}
  <div class="notice {+o.cancel_fee > 0 ? 'warn' : ''} small" style="margin-top:12px">
    <b>{o.status === 'cancelled' ? 'أُلغيت' : 'رُفضت'} — {o.cancel_by === 'client' ? 'بطلب الزبون' : 'من الورشة'}</b>
    <div>{o.cancel_reason}</div>
    {#if +o.cancel_meters > 0}<div>المطبوع قبل الإلغاء: {m(o.cancel_meters)}{#if +o.cancel_fee > 0} · على الزبون {da(o.cancel_fee)}{/if}</div>{/if}
  </div>
{:else if allowed}
  <div class="card" style="margin-top:12px">
    {#if !open}
      <button class="btn quiet block danger-text" on:click={() => (open = true)}>رفض / إلغاء الطلبية</button>
    {:else}
      <div class="section-title">{o.status === 'printing' ? 'إلغاء أثناء الطباعة' : 'رفض / إلغاء الطلبية'}</div>
      {#if pvErr}<p class="red small">{pvErr}</p>{:else if !pv}<p class="small muted">جارٍ حساب الأمتار المطبوعة…</p>{/if}
      {#if pv}
        {#if started}<p class="small">طُبع حتى الآن: <b>{m(pv.meters)}</b> · سعر الزبون {da(pv.price_per_meter)}/م</p>{/if}
        <label>من طلب الإلغاء؟</label>
        <div class="row wrap" style="gap:8px;margin-bottom:8px">
          <button class="btn sm {by === 'workshop' ? '' : 'quiet'}" on:click={() => (by = 'workshop')}>الورشة (لا يدفع الزبون)</button>
          <button class="btn sm {by === 'client' ? '' : 'quiet'}" on:click={() => (by = 'client')}>الزبون{started ? ' (يدفع المطبوع)' : ''}</button>
        </div>
        {#if started}
          <div class="notice small {fee > 0 ? 'warn' : ''}">المبلغ على الزبون: <b>{da(fee)}</b>{#if by === 'client' && fee > 0} — يُضاف إلى دينه حتى يدفعه{/if}</div>
        {/if}
        <label for="cr">السبب (يظهر للزبون)</label>
        <div class="row wrap" style="margin-bottom:8px">{#each o.status === 'new' ? [...REASONS.slice(0, 3), ...EARLY] : REASONS as r}<button class="btn quiet sm" on:click={() => (reason = r)}>{r}</button>{/each}</div>
        <input id="cr" bind:value={reason} placeholder="اكتب السبب" />
        <div class="row" style="gap:8px;margin-top:10px">
          <button class="btn danger" disabled={busy} on:click={go}>{started ? 'تأكيد الإلغاء' : 'تأكيد الرفض'}</button>
          <button class="btn quiet" disabled={busy} on:click={() => { open = false; pv = null; pvErr = ''; }}>تراجع</button>
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>.danger-text{color:var(--bad,#c0392b)}</style>
