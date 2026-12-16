<script>
  // Écran unique du poste d'impression : la machine, les commandes (رقم + زبون), les bons/bordereaux et la qualité.
  // Ne fait qu'assembler l'existant : mêmes RPC et mêmes fenêtres que les onglets de Printer.svelte.
  import { rpc } from '../lib/sb.js';
  import { me, workshopTick, openSheet, openModal, machineLive } from '../lib/store.js';
  import { m, num, dur, minsSince } from '../lib/fmt.js';
  import Icon from './Icon.svelte';
  import Thumbs from './Thumbs.svelte';
  import PrinterSlips from './PrinterSlips.svelte';
  import QualityReview from './QualityReview.svelte';
  import OrderSheet from '../views/OrderSheet.svelte';
  import MachineSheet from '../views/MachineSheet.svelte';
  import Waste from '../views/Waste.svelte';
  export let cur, clock, mine = [], claimed = [], queue = [], done = [], doneM = 0, th = {}, busy = '', blocked = false, cutCount = 0;
  export let label = () => '', state = () => 'ready', claim, start, finish, physicalFinish, go;

  $: lv = cur ? machineLive(cur, clock) : null;
  $: pct = lv?.job_name ? Math.min(100, Math.max(0, (+lv.progress > 1 ? +lv.progress : +lv.progress * 100) || 0)) : 0;
  $: rollPct = cur?.roll_code ? Math.min(100, 100 * (+cur.roll_remaining) / Math.max(1, +cur.roll_length || +cur.roll_remaining || 1)) : 0;
  $: rollLow = cur?.roll_code && +cur.roll_remaining <= (+cur.alert_m || 10);
  const R = 52, C = 2 * Math.PI * R;

  // Bons et bordereaux : ceux qui n'ont jamais été imprimés d'abord.
  const KIND = { press: 'إلى محطة الضغط', counter: 'استلام من الكونتوار', box: 'استلام من الصندوق', livreur: 'بون الموزّع', waiting: 'بانتظار الشحنة' };
  const kindName = s => s.kind === 'carrier' ? 'بوردرو ' + (s.carrier || 'التوصيل') : KIND[s.kind] || s.kind;
  let slips = [], slipErr = '';
  async function loadSlips() { try { slips = (await rpc('dtf_printer_slips')) || []; slipErr = ''; } catch (e) { slipErr = 'تعذر تحميل البونات'; } }
  $: $workshopTick, loadSlips();
  $: slipTodo = slips.filter(s => s.kind !== 'waiting' && !(+s.slip_count > 0));
  $: slipShow = [...slipTodo, ...slips.filter(s => s.kind !== 'waiting' && +s.slip_count > 0)].slice(0, 5);

  const client = o => o.client_name || '—';
  const meters = o => o.production?.enabled ? m(o.production.remaining_m, 2) : +o.billed_meters > 0 ? m(o.billed_meters) : 'حسب الطباعة';
  const simple = o => !o.needs_confirmation && !(o.production?.enabled && o.production.pending > 0);
  const open = o => openSheet(OrderSheet, { id: o.id || o.order_id, work: true });
</script>

<div class="sb-counts">
  <button on:click={() => go('queue')}><Icon name="orders" size={17}/> الطابور <b>{queue.length}</b></button>
  <button on:click={() => go('mine')}><Icon name="user" size={17}/> عندي <b>{mine.length + claimed.length}</b></button>
  <button on:click={() => go('slips')}><Icon name="invoice" size={17}/> بونات للطباعة <b>{slipTodo.length}</b></button>
  <button on:click={() => go('cut')}><Icon name="scissors" size={17}/> للقصّ <b>{cutCount}</b></button>
  <button on:click={() => go('history')}><Icon name="check" size={17}/> طبعت اليوم <b>{done.length}</b> <small>{m(doneM, 1)}</small></button>
</div>

<div class="sb">
  <!-- Machine -->
  <section class="card sb-mac st-{state(cur, clock)}">
    <div class="row between"><span class="pill"><i></i>{label(cur, clock)}</span><button class="btn quiet sm" on:click={() => openSheet(MachineSheet, { id: cur.id })}>التفاصيل</button></div>
    <h3 dir="auto">{cur.name}</h3>
    {#if lv?.job_name}
      <div class="job" dir="auto"><Icon name="file" size={16}/> {lv.job_name}</div>
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r={R} class="trk"/><circle cx="60" cy="60" r={R} class="val" style="stroke-dasharray:{C};stroke-dashoffset:{C * (1 - pct / 100)}"/></svg><b>{Math.round(pct)}%</b></div>
      <div class="kv"><div><span>المطبوع</span><b>{lv.printed_m != null ? m(lv.printed_m, 2) : '—'}{lv.planned_m ? ' / ' + m(lv.planned_m, 2) : ''}</b></div><div><span>اليوم</span><b>{m(cur.meters_today, 1)}</b></div></div>
    {:else}
      <div class="idle"><Icon name="machine" size={34}/><span>لا توجد طباعة الآن</span></div>
      <div class="kv"><div><span>اليوم</span><b>{m(cur.meters_today, 1)}</b></div><div><span>هدر اليوم</span><b>{m(cur.waste_today, 1)}</b></div></div>
    {/if}
    <div class="roll" class:low={rollLow}>
      {#if cur.roll_code}<div class="row between"><span>الرولو {cur.roll_code}</span><b>{m(cur.roll_remaining, 1)}</b></div><div class="bar"><i style="width:{rollPct}%"></i></div>
      {:else}<b class="red">لا يوجد رولو مركّب</b>{/if}
    </div>
    <div class="grid3">
      <button class="btn quiet sm" on:click={() => openSheet(MachineSheet, { id: cur.id })}><Icon name="roll" size={16}/>تبديل الرولو</button>
      <button class="btn quiet sm" on:click={() => openModal(Waste, { machine: cur.id })}><Icon name="scissors" size={16}/>هدر</button>
      <button class="btn danger sm" on:click={() => openSheet(MachineSheet, { id: cur.id })}><Icon name="alert" size={16}/>عطل</button>
    </div>
    {#if blocked}<div class="notice bad small">{cur.status === 'down' ? 'الآلة في عطل' : 'الآلة في صيانة'}</div>{/if}
  </section>

  <!-- Commandes -->
  <section class="sb-col">
    {#each mine as o (o.id)}{@const pr = o.production?.enabled ? o.production : null}
      <div class="card now">
        <div class="kick">● قيد الطباعة الآن</div>
        <div class="orow">
          <button class="tb" on:click={() => open(o)}><Thumbs list={th[o.id]} max={1} h={58}/></button>
          <div class="grow"><b class="code">طلبية {num(o.code)}</b><div class="cl">{client(o)}</div><div class="faint tiny">{meters(o)}{pr ? ' متبقية من ' + m(pr.target_m, 1) : ''}</div></div>
          <button class="btn ok" disabled={busy === o.id || (pr && !pr.ready)} on:click={() => finish(o)}><Icon name="check" size={17}/>انتهت</button>
        </div>
        {#if pr && !pr.ready && +pr.pending===0 && +pr.remaining_m>0}<button class="btn quiet sm" disabled={busy===o.id} on:click={()=>physicalFinish(o)}>تأكيد الانتهاء يدوياً</button>{/if}
        {#if pr}<div class="bar"><i style="width:{Math.min(100, 100 * (+pr.accepted_m) / Math.max(0.001, +pr.target_m))}%"></i></div>{/if}
      </div>
    {/each}
    <div class="card">
      <div class="row between"><h4><Icon name="orders" size={18}/> {claimed.length ? 'حجزتها + الطابور' : 'الطابور'}</h4><button class="btn quiet sm" on:click={() => go('queue')}>الكل ({queue.length})</button></div>
      {#each [...claimed, ...queue.filter(o => o.printer_id !== $me.id)].slice(0, 6) as o (o.id)}
        <div class="orow line">
          <button class="tb" on:click={() => open(o)}><Thumbs list={th[o.id]} max={1} h={48}/></button>
          <div class="grow"><b class="code">طلبية {num(o.code)}</b><div class="cl">{client(o)}</div><div class="faint tiny">{meters(o)} · ينتظر {dur(minsSince(o.updated_at))}</div></div>
          {#if !simple(o)}<button class="btn quiet sm" on:click={() => go('queue')}>{o.needs_confirmation ? 'تحتاج تأكيداً' : 'راجع الجودة'}</button>
          {:else if o.printer_id !== $me.id}<button class="btn" disabled={busy === o.id || blocked} on:click={() => claim(o)}>خذها</button>
          {:else}<button class="btn ok" disabled={busy === o.id || blocked} on:click={() => start(o)}><Icon name="play" size={16}/>اطبع</button>{/if}
        </div>
      {:else}<p class="muted small">الطابور فارغ</p>{/each}
    </div>
  </section>

  <!-- Bons + qualité -->
  <section class="sb-col">
    <div class="card">
      <div class="row between"><h4><Icon name="invoice" size={18}/> البونات والبوردرو</h4><button class="btn quiet sm" on:click={() => go('slips')}>الكل</button></div>
      {#if slipErr}<p class="small orange">{slipErr}</p>{/if}
      {#each slipShow as s (s.order_id)}
        <div class="orow line">
          <div class="grow"><b class="code">طلبية {num(s.code)}</b><div class="cl">{s.client_name || s.ship_name || '—'}</div><span class="chip {s.kind === 'carrier' ? 'c-blue' : 'c-gray'} tiny">{kindName(s)}</span>{#if +s.slip_count > 0}<span class="faint tiny"> · طُبع {s.slip_count}</span>{/if}</div>
          <button class="btn {+s.slip_count > 0 ? 'quiet' : ''} sm" on:click={() => openModal(PrinterSlips, { orderId: s.order_id })}><Icon name="invoice" size={15}/>طباعة</button>
        </div>
      {:else}<p class="muted small">لا توجد بونات الآن</p>{/each}
    </div>
    <QualityReview machine={cur.id} compact={true}/>
  </section>
</div>

<style>
  .sb-counts { display: flex; gap: 8px; flex-wrap: wrap; }
  .sb-counts button { display: inline-flex; align-items: center; gap: 7px; padding: 9px 14px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); font-weight: 700; color: var(--muted); }
  .sb-counts b { color: var(--accent3, #a2eac0); font-size: 18px; } .sb-counts small { color: var(--muted); }
  .sb { display: grid; grid-template-columns: minmax(270px, 1fr) minmax(320px, 1.35fr) minmax(290px, 1.1fr); gap: 12px; align-items: start; }
  .sb-col { display: grid; gap: 12px; }
  .sb-mac { display: grid; gap: 10px; }
  .sb-mac h3 { margin: 0; font-size: 22px; }
  .pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px; font-weight: 800; background: #ffffff10; }
  .pill i { width: 9px; height: 9px; border-radius: 50%; background: #a2eac0; }
  .st-printing { border-color: #4ade8066; } .st-printing .pill { background: #22c55e22; color: #4ade80; } .st-printing .pill i { background: #4ade80; }
  .st-down .pill { background: #ef444422; color: #f87171; } .st-down .pill i { background: #ef4444; } .st-stale .pill i { background: #fbbf24; }
  .job { font-weight: 700; overflow-wrap: anywhere; display: flex; gap: 6px; align-items: center; }
  .ring { position: relative; width: 150px; height: 150px; justify-self: center; } .ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
  .ring b { position: absolute; inset: 0; display: grid; place-content: center; font-size: 32px; }
  .trk { fill: none; stroke: #ffffff1a; stroke-width: 10; } .val { fill: none; stroke: #4ade80; stroke-width: 10; stroke-linecap: round; transition: stroke-dashoffset .8s; }
  .idle { display: grid; justify-items: center; gap: 6px; padding: 18px 0; color: var(--muted); }
  .kv { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .kv div { display: grid; gap: 2px; padding: 10px; border-radius: 12px; background: #0003; text-align: center; }
  .kv span { color: var(--muted); font-size: 12px; } .kv b { font-size: 17px; }
  .roll { display: grid; gap: 6px; padding: 10px; border-radius: 12px; background: #0002; } .roll.low b { color: #f87171; } .roll.low .bar i { background: #ef4444; }
  .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .bar { height: 6px; border-radius: 99px; background: #ffffff1a; overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 99px; background: var(--accent, #2fa463); transition: width .5s; }
  h4 { margin: 0 0 6px; display: flex; gap: 6px; align-items: center; }
  .now { display: grid; gap: 8px; border-color: #4ade8066; background: radial-gradient(120% 120% at 0 0, #1b4a2f, var(--card) 65%); }
  .kick { color: #4ade80; font-weight: 800; font-size: 13px; }
  .orow { display: flex; gap: 10px; align-items: center; } .orow.line { padding: 9px 0; border-top: 1px solid var(--line); }
  .code { font-size: 16px; } .cl { font-weight: 700; color: var(--accent3, #a2eac0); overflow-wrap: anywhere; }
  .tb { padding: 0; background: none; border: 0; flex: none; }
  .grow { flex: 1; min-width: 0; } .red { color: #f87171; } .orange { color: #fdba74; }
  @media (max-width: 1150px) { .sb { grid-template-columns: 1fr 1fr; } .sb-mac { grid-column: 1 / -1; } }
  @media (max-width: 720px) { .sb { grid-template-columns: 1fr; } }
</style>
