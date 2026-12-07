<script>
  // Comptoir : le client montre le code de sa commande, on le scanne, on encaisse (en une ou plusieurs fois) et on remet la commande.
  import { onMount } from 'svelte';
  import ManualOrder from './ManualOrder.svelte';
  import { printManual } from '../lib/manualPrint.js';
  let manual=false, due=[];
  async function loadDue(){try{due=await rpc('dtf_orders_due_soon');}catch(_){due=[];}}
  $: $liveTick,loadDue();
  async function confirmItems(){try{if(!confirm('هل أعدت جميع سلع الزبون فعلاً؟'))return;await rpc('dtf_counter_confirm_return',{p_order:card.id,p_items:card.items.filter(x=>x.origin==='customer').map(x=>({id:x.id,quantity:x.customer_received}))});show(await rpc('dtf_counter_lookup',{p_code:card.pickup_code}));}catch(e){toast(errMsg(e),true);}}
  async function cancelManual(){if(!confirm('إلغاء الطلبية وإرجاع المخزون؟'))return;try{await rpc('dtf_counter_cancel_order',{p_order:card.id});show(await rpc('dtf_counter_lookup',{p_code:card.pickup_code}));load();}catch(e){toast(errMsg(e),true);}}
  import { rpc, errMsg } from '../lib/sb.js';
  import { me, settings, liveTick, toast } from '../lib/store.js';
  import { da, m, dt, STATUS } from '../lib/fmt.js';
  import { orderSlips, paymentReceipt, pickupReceipt, getFormat, setFormat, FORMATS, METHOD, normCode, showCode } from '../lib/print.js';

  let code = '', inp, card = null, busy = false, err = '';
  let list = [], today = null, amount = '', method = 'cash', note = '', format = getFormat();
  $: admin = $me?.role === 'admin';
  $: waiting = list.filter(o => o.status === 'ready_pickup');
  $: debts = list.filter(o => o.status === 'delivered');
  $: unprinted = waiting.filter(o => !o.pickup_label_at);

  async function load() {
    try {
      [list, today] = await Promise.all([rpc('dtf_counter_orders'), rpc('dtf_counter_today')]);
      if (card) { const f = list.find(x => x.id === card.id); if (f) card = f; }
    } catch (e) { err = errMsg(e); }
  }
  $: $liveTick, load();
  const focus = () => setTimeout(() => inp?.focus(), 0);
  onMount(focus);

  function show(c) { card = c; amount = c.remaining > 0 ? String(+c.remaining) : ''; note = ''; method = 'cash'; err = ''; }
  async function lookup() {
    const c = normCode(code); code = '';
    if (!c) return focus();
    busy = true; err = '';
    try { show(await rpc('dtf_counter_lookup', { p_code: c })); }
    catch (e) { card = null; err = errMsg(e); toast(err, true); }
    busy = false; focus();
  }
  async function pay() {
    const a = parseFloat(String(amount).replace(',', '.'));
    if (!(a > 0)) { toast('اكتب المبلغ', true); return; }
    busy = true;
    try {
      const r = await rpc('dtf_counter_pay', { p_order: card.id, p_amount: a, p_method: method, p_note: note });
      show(r);
      toast('سُجّل الدفع');
      await paymentReceipt(r, { id: r.payment_id, amount: r.payment_amount, method, note, by: $me.full_name, created_at: new Date().toISOString() }, $settings, format);
      load();
    } catch (e) { toast(errMsg(e), true); }
    busy = false; focus();
  }
  async function deliver() {
    if (card.remaining > 0 && !confirm(`سيأخذ الزبون طلبيته ويبقى عليه ${(+card.remaining).toFixed(2)} دج. متأكد؟`)) return;
    busy = true;
    try { const r = await rpc('dtf_counter_deliver', { p_order: card.id }); show(r); toast('سُلّمت الطلبية للزبون'); pickupReceipt(r, $settings, format).catch(() => {}); load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false; focus();
  }
  async function slips(arr) {
    if (!arr.length) return;
    try {
      await orderSlips(arr, $settings, format);
      await Promise.all(arr.map(o => rpc('dtf_counter_label_printed', { p_order: o.id })));
      load();
    } catch (e) { toast(errMsg(e), true); }
    focus();
  }
  async function credit(v) {
    try { await rpc('dtf_set_credit_allowed', { p_client: card.client_id, p_allowed: v }); card = { ...card, credit_allowed: v }; toast(v ? 'سُمح لهذا الزبون بالدَّين' : 'أُلغي إذن الدَّين'); load(); }
    catch (e) { toast(errMsg(e), true); }
  }
  function reprint(p) { paymentReceipt({ ...card }, p, $settings, format); }
  function chooseFormat(f) { format = f; setFormat(f); }
  // Douchette : si la saisie part ailleurs (aucun champ actif), on la ramène dans la case de scan.
  function keys(e) {
    const t = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1) inp?.focus();
  }
</script>

<svelte:window on:keydown={keys} />

<button class="btn ok lg block" on:click={()=>manual=!manual}>{manual?'إغلاق الطلبية اليدوية':'إدخال طلبية يدوية'}</button>
{#if manual}<ManualOrder onClose={()=>manual=false}/>{:else}
{#if due.length}<div class="card"><h3>مواعيد الاستلام</h3>{#each due as o}<p class:red={o.late}>MD{o.code} · {dt(o.promised_at)} · {o.late?'متأخرة':'موعد قريب'}</p>{/each}</div>{/if}
<div class="grid g2 stack">
  <div class="col">
    <form class="card accent" on:submit|preventDefault={lookup}>
      <div class="section-title">امسح كود الزبون</div>
      <div class="row">
        <input class="grow scan" dir="ltr" bind:this={inp} bind:value={code} placeholder="امسح أو اكتب الرمز" autocomplete="off" />
        <button class="btn" disabled={busy}>بحث</button>
      </div>
      {#if err}<p class="red small" style="margin-top:8px">{err}</p>{/if}
    </form>

    {#if card}
      <div class="card">
        <div class="row between">
          <h2>طلبية #{card.code}</h2>
          <span class="chip c-{STATUS[card.status]?.[1] || 'gray'}">{STATUS[card.status]?.[0] || card.status}</span>
        </div>
        <p class="muted" style="margin:4px 0 10px">{#if card.client_code}<b class="ltr">{card.client_code}</b> · {/if}{card.client_name} · <span dir="ltr">{card.client_phone}</span></p>
        <div class="grid g3">
          <div class="tile"><div class="faint tiny">المبلغ</div><b>{da(card.total)}</b></div>
          <div class="tile"><div class="faint tiny">مدفوع</div><b class="green">{da(card.paid)}</b></div>
          <div class="tile"><div class="faint tiny">المتبقي</div><b class:red={card.remaining > 0}>{da(card.remaining)}</b></div>
        </div>
        <p class="small" style="margin-top:8px">{m(card.billed_meters)} · رمز الاستلام <b dir="ltr">{showCode(card.pickup_code)}</b></p>
        {#if card.order_source==='counter'}
          {#if card.promised_at}<p class:red={Date.parse(card.promised_at)<Date.now()&& !['ready_pickup','delivered','cancelled'].includes(card.status)}>موعد الاستلام: {dt(card.promised_at)}</p>{/if}
          {#each card.items||[] as x}<p>{x.product_name} · {x.variant_name} · {x.quantity} · {x.origin==='customer'?'سلعة الزبون — تم إرجاع '+x.customer_returned+' / '+x.customer_received:'سلعة الورشة'}</p>{/each}
          {#if card.press_qty_total>0}<p>الضغط: {card.press_qty_done}/{card.press_qty_total}</p>{/if}
          {#if ['ready_pickup','cancelled'].includes(card.status)&&(card.items||[]).some(x=>x.customer_received>x.customer_returned)}<button class="btn quiet block" on:click={confirmItems}>تأكيد إرجاع سلع الزبون</button>{/if}
          {#if ['new','in_design','ready_to_print'].includes(card.status)&&+card.paid===0}<button class="btn danger sm" on:click={cancelManual}>إلغاء الطلبية</button>{/if}
          <button class="btn quiet block" on:click={()=>printManual(card).catch(e=>toast(errMsg(e),true))}>طباعة وصل 10 × 15</button>
        {/if}
        {#if card.client_note}<p class="small muted">ملاحظة: {card.client_note}</p>{/if}

        <div class="row wrap" style="margin-top:10px;gap:8px">
          <span class="chip {card.credit_allowed ? 'c-teal' : 'c-gray'}">{card.credit_allowed ? 'مسموح له بالدَّين' : 'غير مسموح له بالدَّين'}</span>
          {#if admin}<button class="btn quiet sm" on:click={() => credit(!card.credit_allowed)}>{card.credit_allowed ? 'إلغاء إذن الدَّين' : 'السماح بالدَّين'}</button>{/if}
        </div>

        {#if card.remaining > 0 && ['ready_pickup', 'delivered'].includes(card.status)}
          <div class="section-title" style="margin-top:14px">تسجيل دفعة</div>
          <div class="row wrap">
            <input class="grow" type="number" min="0" step="0.01" dir="ltr" bind:value={amount} placeholder="المبلغ" />
            <select bind:value={method} style="width:auto">{#each Object.entries(METHOD) as [k, t]}<option value={k}>{t}</option>{/each}</select>
          </div>
          <input style="margin-top:8px" bind:value={note} placeholder="ملاحظة (اختياري)" />
          <button class="btn lg block" style="margin-top:10px" disabled={busy} on:click={pay}>تسجيل الدفع وطباعة الوصل</button>
        {/if}

        {#if card.status === 'ready_pickup'}
          <button class="btn ok lg block" style="margin-top:10px" disabled={busy || (card.remaining > 0 && !card.credit_allowed)} on:click={deliver}>
            {card.remaining > 0 ? 'تسليم الطلبية (بالدَّين)' : 'تسليم الطلبية للزبون'}
          </button>
          {#if card.remaining > 0 && !card.credit_allowed}<p class="faint tiny" style="margin-top:6px">لا يمكن التسليم قبل الدفع الكامل إلا إذا سمح المدير لهذا الزبون بالدَّين.</p>{/if}
          <button class="btn quiet block" style="margin-top:8px" on:click={() => slips([card])}>طباعة وصل الطلبية</button>
        {/if}

        {#if card.payments?.length}
          <div class="section-title" style="margin-top:14px">الدفعات</div>
          {#each card.payments as p}
            <div class="row between small" style="padding:4px 0">
              <span>{dt(p.created_at)} · {METHOD[p.method] || p.method}{p.by ? ' · ' + p.by : ''}</span>
              <span class="row"><b>{da(p.amount)}</b><button class="btn quiet sm" on:click={() => reprint(p)}>وصل</button></span>
            </div>
          {/each}
        {/if}
      </div>
    {/if}
  </div>

  <div class="col">
    {#if today}
      <div class="card">
        <div class="section-title">صندوق اليوم</div>
        <div class="grid g2">
          <div class="tile"><div class="faint tiny">المقبوض</div><b class="gold">{da(today.collected)}</b><div class="faint tiny">{today.payments} دفعة</div></div>
          <div class="tile"><div class="faint tiny">طلبيات سُلّمت</div><b>{today.delivered}</b></div>
          <div class="tile"><div class="faint tiny">تنتظر الاستلام</div><b>{today.waiting}</b></div>
          <div class="tile"><div class="faint tiny">ديون الزبائن</div><b class:red={today.debts_total > 0}>{da(today.debts_total)}</b><div class="faint tiny">{today.debts_count} طلبية</div></div>
        </div>
        {#if Object.keys(today.by_method || {}).length}
          <p class="small muted" style="margin-top:8px">{Object.entries(today.by_method).map(([k, v]) => (METHOD[k] || k) + ': ' + (+v).toFixed(2) + ' دج').join(' · ')}</p>
        {/if}
      </div>
    {/if}

    <div class="card">
      <div class="row between">
        <div class="section-title">جاهزة للاستلام · {waiting.length}</div>
        {#if unprinted.length}<button class="btn sm" on:click={() => slips(unprinted)}>طباعة الوصلات الجديدة ({unprinted.length})</button>{/if}
      </div>
      {#each waiting as o (o.id)}
        <div class="row between item">
          <button class="link grow" style="text-align:start" on:click={() => show(o)}>#{o.code} · {o.client_name} <span class="faint tiny">{da(o.remaining)}</span></button>
          {#if !o.pickup_label_at}<span class="chip c-amber">الوصل لم يُطبع</span>{/if}
          <button class="btn quiet sm" on:click={() => slips([o])}>وصل</button>
        </div>
      {:else}<div class="empty">لا توجد طلبيات تنتظر الاستلام</div>{/each}
    </div>

    {#if debts.length}
      <div class="card">
        <div class="section-title">طلبيات سُلّمت وعليها دَين · {debts.length}</div>
        {#each debts as o (o.id)}
          <button class="row between item link" style="width:100%" on:click={() => show(o)}>
            <span>#{o.code} · {o.client_name}</span><b class="red">{da(o.remaining)}</b>
          </button>
        {/each}
      </div>
    {/if}

    <div class="card flat">
      <div class="section-title">شكل الطباعة في هذا الجهاز</div>
      <div class="seg">{#each Object.entries(FORMATS) as [k, t]}<button class:on={format === k} on:click={() => chooseFormat(k)}>{t}</button>{/each}</div>
    </div>
  </div>
</div>

{/if}
<style>
  .scan { font-size: 20px; letter-spacing: 2px; }
  .tile { background: var(--card2); border: 1px solid var(--line2); border-radius: 12px; padding: 10px; }
  .tile b { font-size: 18px; }
  .item { padding: 8px 0; border-bottom: 1px solid var(--line); gap: 8px; }
  .item:last-child { border-bottom: 0; }
  .link { background: none; border: 0; color: inherit; cursor: pointer; padding: 0; font: inherit; }
  .between { justify-content: space-between; }
  .green { color: #34D399; }
</style>
