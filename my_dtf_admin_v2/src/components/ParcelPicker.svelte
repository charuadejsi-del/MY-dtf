<script>
  // Commandes du même client à la même adresse : un seul colis Yalidine, et « سماح بالدين » si le client y a droit.
  import { rpc, errMsg } from '../lib/sb.js';
  import { da } from '../lib/fmt.js';
  import { STATUS } from '../lib/fmt.js';
  import { readyOrders, waitingOrders, chosenOrders, parcelTotals } from '../lib/parcel.js';
  export let orderId, fee = null, orders = [orderId], credit = false, loaded = false;
  let data = null, sel = {}, err = '';
  async function load() {
    err = ''; loaded = false;
    try { const d = await rpc('dtf_ship_siblings', { p_order: orderId }); sel = Object.fromEntries(readyOrders(d).map(x => [x.id, true])); data = d; loaded = true; }
    catch (e) { err = errMsg(e); }
  }
  load();
  $: orders = data ? chosenOrders(data, sel).map(x => x.id) : [orderId];
  $: totals = parcelTotals(data, sel, credit);
  $: ready = readyOrders(data); $: waiting = waitingOrders(data);
  $: price = fee ?? data?.fee ?? null;
</script>
<div class="pp" dir="rtl">
  {#if err}<p class="red small">{err} <button type="button" class="btn quiet sm" on:click={load}>إعادة المحاولة</button></p>
  {:else if !data}<p class="muted small">جارٍ البحث عن طلبيات الزبون الأخرى…</p>
  {:else}
    {#if ready.length > 1}<b class="gold">لهذا الزبون {ready.length} طلبيات جاهزة لنفس العنوان — طرد واحد</b>{/if}
    {#each data.orders.filter(x => x.id === data.lead || !x.blocker) as x (x.id)}
      <label class="pp-row"><input type="checkbox" checked={x.id === data.lead || !!sel[x.id]} disabled={x.id === data.lead} on:change={e => (sel = { ...sel, [x.id]: e.currentTarget.checked })} />
        <span class="grow"><b class="ltr">MD{x.code}</b> <span class="muted small">{x.service || ''}</span></span><b>{da(x.amount)}</b></label>
    {/each}
    {#if waiting.length}<div class="notice warn small">طلبيات أخرى لنفس العنوان لم تجهز بعد، يمكنك انتظارها:
      {#each waiting as x (x.id)}<div><b class="ltr">MD{x.code}</b> — {x.blocker} ({STATUS[x.status]?.[0] || x.status}) · {da(x.amount)}</div>{/each}</div>{/if}
    {#if data.credit_allowed}<label class="pp-credit" class:on={credit}><input type="checkbox" bind:checked={credit} />
      <span><b>سماح بالدين</b><div class="small muted">الزبون يدفع حق التوصيل فقط، و{da(totals.goods)} تُسجَّل ديناً عليه.</div></span></label>{/if}
    <div class="pp-sum"><div><span class="muted">تحصّل لك Yalidine</span><b class="gold">{da(totals.collect)}</b></div>
      {#if price != null}<div><span class="muted">التوصيل (يدفعه الزبون)</span><b>{da(price)}</b></div><div><span class="muted">يدفع الزبون للموزّع تقريباً</span><b>{da(totals.collect + +price)}</b></div>{/if}
      {#if credit}<div><span class="muted">دين على الزبون بعد التسليم</span><b class="red">{da(totals.debt)}</b></div>{/if}</div>
  {/if}
</div>
<style>
  .pp { display: grid; gap: 8px; margin: 8px 0; }
  .pp-row { display: flex; align-items: center; gap: 10px; margin: 0; padding: 9px 10px; min-height: 44px; border: 1px solid var(--line2, #ffffff1f); border-radius: 10px; cursor: pointer; }
  .pp-row input, .pp-credit input { width: 20px; height: 20px; flex: none; margin: 0; }
  .grow { flex: 1; min-width: 0; }
  .pp-credit { display: flex; gap: 10px; align-items: center; margin: 0; padding: 10px; border: 1px dashed #f8717188; border-radius: 10px; cursor: pointer; }
  .pp-credit.on { background: #f871711f; border-style: solid; }
  .pp-sum { display: grid; gap: 4px; padding: 10px; border-radius: 10px; background: var(--card2, #ffffff0a); }
  .pp-sum > div { display: flex; justify-content: space-between; gap: 10px; }
</style>
