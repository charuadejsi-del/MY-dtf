<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  // Boîte de retrait : commandes retirées la nuit par les clients (scan du QR). Confirmation du matin après comptage.
  import { rpc, errMsg } from '../lib/sb.js';
  import { ordersTick, toast } from '../lib/store.js';
  import { da, dt } from '../lib/fmt.js';

  let list = null, err = '', busy = false, got = {};
  async function load() {
    try { list = await rpc('dtf_box_pending'); err = ''; list.forEach(x => { if (got[x.order_id] == null) got[x.order_id] = String(+x.declared || 0); }); }
    catch (e) { err = errMsg(e); }
  }
  $: $ordersTick, load();
  const num = v => parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, ''));
  $: declared = (list || []).filter(x => x.state === 'declared');
  $: sum = declared.reduce((s, x) => s + (+x.declared || 0), 0);
  async function confirm1(x, amount) {
    busy = true;
    try {
      await rpc('dtf_box_confirm', { p_order: x.order_id, p_received: x.state === 'credit' ? null : amount });
      toast(x.state === 'credit' ? 'أُكّد الدَّين' : amount >= +x.declared ? 'أُكّد الدفع' : 'سُجّل المبلغ الناقص دَيناً على الزبون');
      delete got[x.order_id]; await load();
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function confirmAll() {
    if (!await liquidConfirm(`تأكيد كل المبالغ المصرّح بها (${declared.length} طلبية — ${da(sum)}) والديون؟`)) return;
    busy = true;
    for (const x of list || []) { try { await rpc('dtf_box_confirm', { p_order: x.order_id, p_received: null }); } catch (e) { toast(errMsg(e), true); } }
    got = {}; toast('أُكّد الكل'); await load(); busy = false;
  }
</script>

{#if err}<div class="card"><p class="red">{err}</p></div>{/if}
<div class="card">
  <div class="row between wrap">
    <div><div class="section-title">صندوق الاستلام</div>
      <div class="faint small">طلبيات استلمها الزبائن من الصندوق ولم تُؤكَّد بعد. عُدّ المال وراجع الكاميرا، ثم أكّد.</div></div>
    {#if list?.length}<div style="text-align:left"><div class="faint tiny">المجموع المصرّح به</div><b style="font-size:22px">{da(sum)}</b></div>{/if}
  </div>
  {#if list?.length}<button class="btn sm" style="margin-top:10px" disabled={busy} on:click={confirmAll}>تأكيد الكل كما صُرّح</button>{/if}
</div>

{#if !list && !err}<div class="spinner"></div>
{:else if list && !list.length}<div class="card"><div class="empty">لا شيء بانتظار التأكيد</div></div>
{:else if list}
  {#each list as x (x.order_id)}
    <div class="card">
      <div class="row between wrap" style="gap:8px">
        <div><b class="ltr">MD{x.code}</b> · {#if x.client_code}<span class="ltr">{x.client_code}</span> · {/if}{x.client} <a class="ltr faint small" href="tel:{x.phone}">{x.phone || ''}</a>
          <div class="faint tiny">استُلمت {dt(x.at)} · مبلغ الطلبية {da(x.total)}</div></div>
        {#if x.state === 'credit'}<span class="chip c-orange">دَين — لم يدفع</span>{:else}<span class="chip c-blue">صرّح بدفع {da(x.declared)}</span>{/if}
      </div>
      {#if x.state === 'credit'}
        <button class="btn quiet sm" style="margin-top:8px" disabled={busy} on:click={() => confirm1(x, null)}>تأكيد (يبقى دَيناً)</button>
      {:else}
        <div class="row wrap" style="margin-top:8px;gap:6px;align-items:center">
          <span class="small">وُجد في الصندوق</span>
          <input style="width:120px" dir="ltr" inputmode="decimal" bind:value={got[x.order_id]} />
          <button class="btn sm" disabled={busy} on:click={() => confirm1(x, Math.max(0, num(got[x.order_id]) || 0))}>تأكيد</button>
          <button class="btn quiet sm red" disabled={busy} on:click={() => confirm1(x, 0)}>لم يدفع</button>
        </div>
      {/if}
    </div>
  {/each}
{/if}
