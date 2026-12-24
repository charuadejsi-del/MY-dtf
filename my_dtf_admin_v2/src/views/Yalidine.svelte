<script>
  // ياليدين — كل الطرود المُنشأة عند ياليدين: تتبّع التوصيل + حالة الأموال (بانتظار الدفع / مدفوعة).
  import { sb, q, errMsg } from '../lib/sb.js';
  import { ordersTick, openModal } from '../lib/store.js';
  import ReceivePayment from './ReceivePayment.svelte';
  import NexusHeader from '../components/NexusHeader.svelte';
  import { openOrder } from '../lib/openOrder.js';
  import { da, dt, num } from '../lib/fmt.js';

  let list = null, err = '', tab = 'all';
  const SEL = 'id,code,tracking_number,ship_status,ship_status_raw,ship_cod,ship_attempts,ship_reason,shipped_at,ship_paid_at,ship_name,ship_commune,status,ship_group,ship_credit';
  const open = o => openOrder(o.id);

  async function load() {
    try {
      list = await q(sb.from('dtf_orders').select(SEL).eq('carrier', 'Yalidine').not('tracking_number', 'is', null).order('shipped_at', { ascending: false }).limit(300));
      err = '';
    } catch (e) { err = errMsg(e); }
  }
  $: $ordersTick, load();

  const YS = {
    created: ['قيد التحضير', 'gray'], pending: ['بانتظار الاستلام', 'gray'], picked: ['استُلم من الورشة', 'blue'],
    transit: ['في الطريق', 'blue'], hub: ['في المركز', 'blue'], out: ['خارج للتوصيل', 'indigo'],
    attempt: ['محاولة توصيل فاشلة', 'amber'], hold: ['معلّق', 'orange'],
    delivered: ['مُسلَّم — بانتظار الدفع', 'teal'], paid: ['مدفوع من ياليدين', 'green'],
    returned: ['مرتجع', 'red'], cancelled: ['ملغى', 'red'], unknown: ['—', 'gray'],
  };
  const ys = s => YS[s] || YS.unknown;

  $: rows = list || [];
  $: paidRows = rows.filter(o => o.ship_status === 'paid');
  $: readyRows = rows.filter(o => o.ship_status === 'delivered');
  $: transitRows = rows.filter(o => !['paid', 'delivered', 'returned', 'cancelled'].includes(o.ship_status));
  $: closedRows = rows.filter(o => ['returned', 'cancelled'].includes(o.ship_status));
  const parcels = arr => new Set(arr.map(o => o.tracking_number)).size; // un colis peut contenir plusieurs commandes
  const sum = arr => arr.reduce((s, o) => s + (+o.ship_cod || 0), 0);
  $: totalPaid = sum(paidRows);
  $: totalReady = sum(readyRows);
  $: totalTransit = sum(transitRows);

  $: visible = tab === 'ready' ? readyRows : tab === 'paid' ? paidRows : tab === 'transit' ? transitRows : tab === 'closed' ? closedRows : rows;
</script>

<NexusHeader title="ياليدين" sub="الطرود المُنشأة عند ياليدين — التتبّع وحالة الأموال" icon="wallet" />

{#if err}<div class="card accent" style="margin-bottom:14px">{err}</div>{/if}

<div class="yal-strip">
  <div class="yal-tile ok">
    <div class="yt-label">مدفوع من ياليدين</div>
    <div class="yt-val">{da(totalPaid)}</div>
    <div class="yt-sub">{num(parcels(paidRows))} طرد</div>
  </div>
  <div class="yal-tile warn">
    <div class="yt-label">مُسلَّم — بانتظار الدفع</div>
    <div class="yt-val">{da(totalReady)}</div>
    <div class="yt-sub">{num(parcels(readyRows))} طرد</div>
  </div>
  <div class="yal-tile">
    <div class="yt-label">قيد التوصيل (غير متاح بعد)</div>
    <div class="yt-val">{da(totalTransit)}</div>
    <div class="yt-sub">{num(parcels(transitRows))} طرد</div>
  </div>
</div>

<div class="nx-tabs" style="margin:16px 0">
  <button class:active={tab === 'all'} on:click={() => tab = 'all'}>الكل · {num(rows.length)}</button>
  <button class:active={tab === 'paid'} on:click={() => tab = 'paid'}>مدفوع · {num(paidRows.length)}</button>
  <button class:active={tab === 'ready'} on:click={() => tab = 'ready'}>بانتظار الدفع · {num(readyRows.length)}</button>
  <button class:active={tab === 'transit'} on:click={() => tab = 'transit'}>قيد التوصيل · {num(transitRows.length)}</button>
  <button class:active={tab === 'closed'} on:click={() => tab = 'closed'}>مرتجع/ملغى · {num(closedRows.length)}</button>
</div>

<div class="card flat table-wrap">
  <table>
    <thead><tr>
      <th>الطلبية</th><th>الزبون</th><th>رقم التتبع</th><th>الحالة</th><th>المحاولات</th><th>المبلغ</th><th>تاريخ الإرسال</th><th>تاريخ الدفع</th><th></th>
    </tr></thead>
    <tbody>
      {#each visible as o (o.id)}
        {@const s = ys(o.ship_status)}
        <tr class="yal-row" on:click={() => open(o)}>
          <td>#{o.code}</td>
          <td>{o.ship_name || '—'}<div class="faint tiny">{o.ship_commune || ''}</div></td>
          <td dir="ltr" class="faint">{o.tracking_number}{#if o.ship_group}<div class="tiny gold" dir="rtl">طرد مشترك</div>{/if}</td>
          <td><span class="chip c-{s[1]}">{s[0]}</span>{#if o.ship_reason}<div class="faint tiny" style="margin-top:4px">{o.ship_reason}</div>{/if}</td>
          <td>{o.ship_attempts > 0 ? num(o.ship_attempts) : '—'}</td>
          <td>{da(o.ship_cod)}{#if o.ship_credit}<div class="tiny red">دين</div>{/if}</td>
          <td>{dt(o.shipped_at)}</td>
          <td>{o.ship_paid_at ? dt(o.ship_paid_at) : '—'}</td>
          <td>{#if o.ship_status === 'delivered' && !o.ship_paid_at}<button class="btn sm" on:click|stopPropagation={() => openModal(ReceivePayment, { order: o, onDone: load })}>استلمت الدفع</button>{/if}</td>
        </tr>
      {:else}
        <tr><td colspan="9" class="empty">لا توجد طرود ياليدين بعد</td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .yal-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
  .yal-tile { background: linear-gradient(180deg, #131C17, #101914); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; }
  .yal-tile.ok { border-color: #34D3994D; background: linear-gradient(180deg, #10201A, #0E1914); }
  .yal-tile.warn { border-color: #2DD4BF4D; }
  .yt-label { font-size: 12.5px; color: var(--muted); margin-bottom: 6px; }
  .yt-val { font-size: 21px; font-weight: 800; }
  .yal-tile.ok .yt-val { color: var(--green); }
  .yal-tile.warn .yt-val { color: var(--teal); }
  .yt-sub { font-size: 12px; color: var(--faint); margin-top: 2px; }
  .tiny { font-size: 11.5px; }
  .nx-tabs button { border: none; background: var(--card2); color: var(--muted); padding: 8px 14px; border-radius: 10px; margin-inline-end: 8px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .nx-tabs button.active { background: var(--accent-soft); color: var(--accent2); border: 1px solid var(--accent-line); }
  .yal-row { cursor: pointer; }
  .yal-row:hover { background: var(--card2); }
</style>
