<script>
 import {counterTick} from '../lib/operationSync.js';
 import {normalizeNumericText} from '../lib/numericInput.js';
 import {confirmAction,moneyCents,isEditing} from '../lib/smartInput.js';
 import NexusHeader from '../components/NexusHeader.svelte';
 import NexusMetric from '../components/NexusMetric.svelte';
  import Icon from '../components/Icon.svelte';
 import ThermalSettings from '../components/ThermalSettings.svelte';
 import NexusTreasury from '../components/NexusTreasury.svelte';
 import SmartDrawer from '../components/SmartDrawer.svelte';
 import {openSmartDrawer} from '../lib/smartDrawer.js';
  // Comptoir : le client montre le code de sa commande, on le scanne, on encaisse (en une ou plusieurs fois) et on remet la commande.
  import { onMount } from 'svelte';
  import GroupCounter from '../components/GroupCounter.svelte';
  import BinStatus from '../components/BinStatus.svelte';
  import GreenQueue from '../components/GreenQueue.svelte';
  import ManualOrder from './ManualOrder.svelte';
  import { printManual } from '../lib/manualPrint.js';
  // La carte de l'assistant peut demander l'onglet « الصندوق ».
  function startTab(){try{const t=sessionStorage.getItem('dtf-counter-tab');sessionStorage.removeItem('dtf-counter-tab');return t==='cash'?t:'waiting'}catch{return 'waiting'}}
  let manual=false, due=[],posTab=startTab(),queueSearch='';
  async function loadDue(){try{due=await rpc('dtf_orders_due_soon');}catch(_){due=[];}}
  $: $ordersTick,loadDue();
  async function confirmItems(){try{if(!await confirmAction('هل أعدت جميع سلع الزبون فعلاً؟'))return;await rpc('dtf_counter_confirm_return',{p_order:card.id,p_items:card.items.filter(x=>x.origin==='customer').map(x=>({id:x.id,quantity:x.customer_received}))});show(await rpc('dtf_counter_lookup',{p_code:card.pickup_code}));}catch(e){toast(errMsg(e),true);}}
  async function cancelManual(){if(!await confirmAction('إلغاء الطلبية وإرجاع المخزون؟'))return;try{await rpc('dtf_counter_cancel_order',{p_order:card.id});show(await rpc('dtf_counter_lookup',{p_code:card.pickup_code}));load();}catch(e){toast(errMsg(e),true);}}
  import { rpc, viewRpc, errMsg } from '../lib/sb.js';
  import { me, settings, ordersTick, toast } from '../lib/store.js';
  import { da, m, dt, STATUS } from '../lib/fmt.js';
  import { orderSlips, paymentReceipt, pickupReceipt, getFormat, setFormat, FORMATS, METHOD, normCode, showCode } from '../lib/print.js';

  let code = '', inp, card = null, busy = false, err = '', payRequest=null, groupScan=null;
  let list = [], today = null, amount = '', received = '', method = 'cash', note = '', format = getFormat();
  $: admin = $me?.role === 'admin';
  $: waiting = list.filter(o => o.status === 'ready_pickup');
  $: debts = list.filter(o => o.status === 'delivered');
  $: unprinted = waiting.filter(o => !o.pickup_label_at && o.pickup_code);

  async function load() {
    try {
      [list, today] = await Promise.all([viewRpc('dtf_counter_orders'), viewRpc('dtf_counter_today')]);
      if (card) { const f = list.find(x => x.id === card.id); if (f) card = f; }
    } catch (e) { err = errMsg(e); }
  }
  $: $counterTick, load();
  const focus = () => setTimeout(() => inp?.focus(), 0);
  onMount(focus);

  function show(c) { card = c; amount = c.remaining > 0 ? String(+c.remaining) : ''; note = ''; received=''; method = 'cash'; err = ''; }
  async function lookup() {
    const raw=normalizeNumericText(code).trim().toUpperCase();if(/^(DGBOX:|[RG]:?[0-9]+$)/.test(raw)){err='هذا رمز صندوق — امسح رمز الطلبية أو افتح صفحة الصناديق';code='';return;}if(/^MG[0-9]{1,18}$/.test(raw)){groupScan={code:raw};code='';card=null;focus();return;}
    const c = normCode(code); code = '';
    if (!c) return focus();
    busy = true; err = '';
    try { show(await rpc('dtf_counter_lookup', { p_code: c })); }
    catch (e) { card = null; err = errMsg(e); toast(err, true); }
    busy = false; focus();
  }
  async function pay() {
    if(busy)return;
    const a = moneyCents(amount)/100;
    if (!(a > 0)) { toast('اكتب المبلغ', true); return; }
    if(method==='cash'&&received.trim()&&(!Number.isSafeInteger(moneyCents(received))||moneyCents(received)<moneyCents(amount))){toast('المبلغ المستلم أقل من المطلوب',true);return;}
    busy = true;
    try {
      const args={p_kind:'counter',p_target:card.id,p_amount:a,p_method:method,p_note:note};const key=JSON.stringify(args);if(!payRequest||payRequest.key!==key)payRequest={key,id:crypto.randomUUID()};const requestId=payRequest.id;const r=await rpc('dtf_treasury_customer_pay',{...args,p_request:requestId});payRequest=null;
      if(args.p_method==='cash')await openSmartDrawer('payment',requestId);
      const receipt={ id: r.payment_id, amount: r.payment_amount, method, note, by: $me.full_name, created_at: new Date().toISOString() };
      show(r);toast('سُجّل الدفع');load();
      if(await confirmAction('تم تسجيل الدفع. هل تريد طباعة الوصل؟')){try{await paymentReceipt(r,receipt,$settings,format);}catch(e){toast('الدفع محفوظ؛ تعذرت الطباعة: '+errMsg(e),true);}}
    } catch (e) { toast(errMsg(e), true); }
    busy = false; focus();
  }
  async function deliver() {
    if (card.remaining > 0 && !await confirmAction(`سيأخذ الزبون طلبيته ويبقى عليه ${(+card.remaining).toFixed(2)} دج. متأكد؟`)) return;
    busy = true;
    try { const r = await rpc('dtf_counter_deliver', { p_order: card.id }); show(r); toast('سُلّمت الطلبية للزبون'); if(await confirmAction('تم التسليم. هل تريد طباعة الوصل؟'))pickupReceipt(r, $settings, format).catch(() => toast('التسليم محفوظ؛ تعذرت الطباعة',true)); load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false; focus();
  }
  async function slips(arr) {
    arr=arr.filter(o=>o.pickup_code);
    if (!arr.length) return;
    try {
      const sent=await orderSlips(arr, $settings, format);
      if(sent)await Promise.all(arr.map(o => rpc('dtf_counter_label_printed', { p_order: o.id })));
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
    if(e.defaultPrevented||e.isComposing||isEditing(e.target)||document.querySelector('dialog[open]'))return;
    const t = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1) inp?.focus();
  }
</script>

<svelte:window on:keydown={keys} />

<div class="nx"><NexusHeader title="نقطة البيع الذكية" sub="إدخال الطلبيات، الدفع والتسليم من واجهة واحدة" icon="wallet" code="POS TERMINAL"><button class="btn ok" on:click={()=>manual=!manual}><Icon name={manual?'x':'plus'} size={19}/>{manual?'إغلاق الطلبية اليدوية':'طلبية جديدة'}</button></NexusHeader>
 {#if today}<div class="nx-metrics"><NexusMetric label="المقبوض اليوم" value={da(today.collected)} sub={today.payments+' دفعة'} icon="wallet"/><NexusMetric label="تم التسليم" value={today.delivered} icon="check"/><NexusMetric label="تنتظر الاستلام" value={today.waiting} icon="inbox"/><NexusMetric label="ديون الزبائن" value={da(today.debts_total)} sub={today.debts_count+' طلبية'} icon="coins" tone={today.debts_total>0?'red':'green'}/></div>{/if}
{#if manual}<ManualOrder onClose={()=>manual=false}/>{:else}
<GreenQueue/>
<GroupCounter scan={groupScan} onSelect={async o=>{try{show(await rpc('dtf_counter_lookup',{p_code:String(o.code)}));}catch(e){toast(errMsg(e),true);}}}/>
{#if due.length}<div class="card"><h3>مواعيد الاستلام</h3>{#each due as o}<p class:red={o.late}>MD{o.code} · {dt(o.promised_at)} · {o.late?'متأخرة':'موعد قريب'}</p>{/each}</div>{/if}
<div class="pos-grid">
  <div class="col">
    <form class="card accent" on:submit|preventDefault={lookup}>
      <div class="section-title"><Icon name="search" size={20}/> مسح رمز الاستلام</div>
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
        <BinStatus bins={card.bins} large={true}/>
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
            <input class="grow" type="text" inputmode="decimal" dir="ltr" bind:value={amount} placeholder="المبلغ" />
            <select bind:value={method} style="width:auto">{#each Object.entries(METHOD) as [k, t]}<option value={k}>{t}</option>{/each}</select>
          </div>
          {#if method==='cash'}<label>المبلغ المستلم (اختياري)</label><input inputmode="decimal" dir="ltr" bind:value={received} placeholder="المبلغ المستلم"/>{#if received.trim()&&moneyCents(received)>=moneyCents(amount)}<p class="green">الباقي للزبون: {da((moneyCents(received)-moneyCents(amount))/100)}</p>{/if}{/if}
          <input style="margin-top:8px" bind:value={note} placeholder="ملاحظة (اختياري)" />
          <button class="btn lg block" style="margin-top:10px" disabled={busy} on:click={pay}>تسجيل الدفع وطباعة الوصل</button>
        {/if}

        {#if card.status === 'ready_pickup' && card.pickup_code}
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
    {:else}<div class="card nx-empty"><Icon name="orders" size={44}/><b>محطة الدفع والتسليم</b><span>امسح الرمز أو اختر طلبية من قائمة الانتظار.</span><button class="btn quiet" on:click={()=>manual=true}>+ إدخال طلبية جديدة</button></div>{/if}
  </div>

  <div class="col">
    <div class="nx-tabs">{#each [['waiting','جاهزة',waiting.length],['debts','الديون',debts.length],['cash','الصندوق',''],['print','الطباعة','']] as tab}<button class:on={posTab===tab[0]} on:click={()=>posTab=tab[0]}>{tab[1]} {tab[2]}</button>{/each}</div>
    {#if posTab==='cash'}<NexusTreasury counterOnly={true}/>{/if}
    {#if posTab==='cash'||posTab==='print'}<SmartDrawer control={admin}/>{/if}
    {#if posTab==='cash'&&today}<div class="card"><h3>طرق الدفع اليوم</h3>{#each Object.entries(today.by_method||{}) as [k,v]}<div class="row between"><span>{METHOD[k]||k}</span><b>{da(v)}</b></div><div class="nx-bar"><i style="width:{Math.min(100,100*(+v||0)/Math.max(1,+today.collected||0))}%"></i></div>{:else}<div class="empty">لا توجد دفعات</div>{/each}</div>{/if}
    {#if posTab==='waiting'||posTab==='debts'}<input bind:value={queueSearch} placeholder="بحث في الطلبيات بالاسم أو الرقم"/>{/if}
    {#if posTab==='waiting'}
    <div class="card">
      <div class="row between">
        <div class="section-title">جاهزة للاستلام · {waiting.length}</div>
        {#if unprinted.length}<button class="btn sm" on:click={() => slips(unprinted)}>طباعة الوصلات الجديدة ({unprinted.length})</button>{/if}
      </div>
      {#each waiting.filter(o=>String(o.code).includes(queueSearch)||(o.client_name||'').toLowerCase().includes(queueSearch.toLowerCase())) as o (o.id)}
        <div class="row between item">
          <button class="link grow" style="text-align:start" on:click={() => show(o)}>#{o.code} · {o.client_name} <span class="faint tiny">{da(o.remaining)}</span></button>
          {#if !o.pickup_label_at}<span class="chip c-amber">الوصل لم يُطبع</span>{/if}
          <button class="btn quiet sm" on:click={() => slips([o])}>وصل</button>
        </div>
      {:else}<div class="empty">لا توجد طلبيات تنتظر الاستلام</div>{/each}
    </div>

    {/if}{#if posTab==='debts'}
      <div class="card">
        <div class="section-title">طلبيات سُلّمت وعليها دَين · {debts.length}</div>
        {#each debts.filter(o=>String(o.code).includes(queueSearch)||(o.client_name||'').toLowerCase().includes(queueSearch.toLowerCase())) as o (o.id)}
          <button class="row between item link" style="width:100%" on:click={() => show(o)}>
            <span>#{o.code} · {o.client_name}</span><b class="red">{da(o.remaining)}</b>
          </button>
        {:else}<div class="empty">لا توجد ديون مطابقة</div>{/each}
      </div>
    {/if}

    {#if posTab==='print'}<div class="card flat">
      <div class="section-title">شكل الطباعة في هذا الجهاز</div>
      <ThermalSettings />
    </div>{/if}
  </div>
</div>

{/if}
</div>
<style>
  .scan { font-size: 20px; letter-spacing: 2px; }
  .tile { background: var(--card2); border: 1px solid var(--line2); border-radius: 12px; padding: 10px; }
  .tile b { font-size: 18px; }
  .item { padding: 8px 0; border-bottom: 1px solid var(--line); gap: 8px; }
  .item:last-child { border-bottom: 0; }
  .link { background: none; border: 0; color: inherit; cursor: pointer; padding: 0; font: inherit; }
  .between { justify-content: space-between; }
  .green { color: #34D399; }
.pos-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(300px,1fr);gap:14px;align-items:start}.pos-grid .tile b{font-size:21px}.pos-grid .scan{height:56px}.pos-grid .nx-bar{margin:8px 0 16px}@media(max-width:850px){.pos-grid{grid-template-columns:1fr}}
</style>
