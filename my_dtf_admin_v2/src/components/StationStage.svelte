<script>
  // Scène du poste : la commande que la machine imprime maintenant. Le niveau du liquide suit l'avancement lu sur la machine.
  import { me, openSheet, openModal } from '../lib/store.js';
  import { m, dur } from '../lib/fmt.js';
  import StationArt from './StationArt.svelte';
  import StationGauge from './StationGauge.svelte';
  import LiveTimer from './LiveTimer.svelte';
  import MachineSheet from '../views/MachineSheet.svelte';
  import { openOrder } from '../lib/openOrder.js';
  import Waste from '../views/Waste.svelte';
  export let cur, stage, thumbs = [], need = 0, busy = '', finish, physicalFinish, go, next = null, nextRun = null, blocked = false, queueN = 0, doneN = 0, doneM = 0;
  $: rollLen = +cur.roll_length > 0 ? +cur.roll_length : 100;
  $: rollLv = cur.roll_code ? Math.max(0, Math.min(1, +cur.roll_remaining / rollLen)) : 0;
  $: rollTone = !cur.roll_code || rollLv < .15 ? 'r' : rollLv < .3 ? 'a' : 'g';
  $: o = stage.order;
  $: own = o && o.printer_id === $me.id && o.status === 'printing';
  $: pr = o?.production?.enabled ? o.production : null;
  $: active = ['printing', 'paused', 'preparing', 'started'].includes(stage.mode);
  // Sans pourcentage lisible, un fond bas et calme : on n'invente pas d'avancement.
  $: level = !active ? 112 : stage.pct == null ? 84 : 100 - stage.pct * 0.92;
  $: title = { printing: 'تُطبع الآن على', paused: 'متوقفة مؤقتاً على', preparing: 'في التحضير على', started: 'بدأت على' }[stage.mode] || '';
  $: rollLow = cur.roll_code && (+cur.roll_remaining <= (+cur.alert_m || 10) || need > +cur.roll_remaining);
  const machineSheet = () => openSheet(MachineSheet, { id: cur.id });
</script>

<section class="stage" class:paused={stage.mode === 'paused' || !active} aria-label="الآلة {cur.name}">
  <div class="liquid" style="transform:translateY({level}%)" aria-hidden="true">
    <svg class="w back" viewBox="0 0 2400 60" preserveAspectRatio="none"><path d="M0 30Q150 0 300 30T600 30T900 30T1200 30T1500 30T1800 30T2100 30T2400 30V60H0z"/></svg>
    <svg class="w front" viewBox="0 0 2400 60" preserveAspectRatio="none"><path d="M0 30Q150 2 300 30T600 30T900 30T1200 30T1500 30T1800 30T2100 30T2400 30V60H0z"/></svg>
    <div class="body"></div>
  </div>

  {#if active}
    <div class="in">
      <div class="top">
        <div class="who">
          {#if o}<button class="art" aria-label="تفاصيل الطلبية" on:click={() => openOrder(o.id, { work: true })}><StationArt list={thumbs} size={104}/></button>{/if}
          <div class="txt">
            <div class="kick">{title} <bdi>{cur.name}</bdi></div>
            {#if o}<h2><bdi>MD {o.code}</bdi></h2><div class="client">{o.client_name || '—'}</div>
            {:else if stage.code}<h2><bdi>MD {stage.code}</bdi></h2><div class="client file" dir="ltr">{stage.job}</div>
            {:else}<h2 class="file" dir="ltr">{stage.job}</h2><div class="client">{stage.lost ? 'هذا الملف غير مربوط بأي طلبية' : 'نتعرّف على الملف…'}</div>{/if}
          </div>
        </div>
        {#if stage.pct != null}<bdi class="pct">{Math.round(stage.pct)}%</bdi>{:else if o?.print_started_at}<div class="pct time"><LiveTimer since={o.print_started_at}/></div>{/if}
      </div>
      <div class="foot">
        <dl>
          {#if stage.printed != null}<div><dt>المطبوع</dt><dd>{m(stage.printed)}{#if stage.planned}{' '}<span>من {m(stage.planned)}</span>{/if}</dd></div>
          {:else if o && +o.billed_meters > 0}<div><dt>الطول</dt><dd>{m(o.billed_meters)}</dd></div>{/if}
          {#if stage.remaining != null}<div><dt>يبقى تقريباً</dt><dd>{dur(stage.remaining / 60)}</dd></div>{/if}
          {#if pr && stage.job}<div><dt>من كل الطلبية</dt><dd>{m(pr.accepted_m)}{' '}<span>من {m(pr.target_m)}</span></dd></div>{/if}
          <div class:low={rollLow || !cur.roll_code}><dt>الرولو</dt><dd>{cur.roll_code ? m(cur.roll_remaining, 1) : 'لا يوجد'}</dd></div>
        </dl>
        <div class="acts">
          <button class="glass" on:click={machineSheet}>الرولو</button>
          <button class="glass" on:click={() => openModal(Waste, { machine: cur.id })}>هدر</button>
          <button class="glass bad" on:click={machineSheet}>عطل</button>
          {#if own && pr && !pr.ready && +pr.pending === 0 && +pr.remaining_m > 0}<button class="glass" disabled={busy === o.id} on:click={() => physicalFinish(o)}>تأكيد يدوي</button>{/if}
          {#if own}<button class="main" disabled={busy === o.id || (pr && !pr.ready)} title={pr && !pr.ready ? 'يُفعَّل عند اكتمال الأمتار الصالحة وتقييم الطبعات' : ''} on:click={() => finish(o)}>انتهت الطباعة</button>{/if}
        </div>
      </div>
      {#if pr && +pr.pending > 0}<button class="note" on:click={() => go('quality')}>طبعات تنتظر تقييم الجودة: {pr.pending}</button>{/if}
    </div>
  {:else}
    <div class="idle">
      <div><h2 dir="auto">{cur.name}</h2>
        <p>{stage.mode === 'down' ? 'الآلة في عطل. أعدها للعمل بعد الإصلاح.' : stage.mode === 'maintenance' ? 'الآلة في الصيانة.' : stage.mode === 'offline' ? 'لا توجد قراءة حديثة من الآلة. تأكد أن برنامج الطباعة مفتوح.' : 'جاهزة. عندما تنطلق الطباعة تظهر الطلبية هنا.'}</p></div>
      <dl><div><dt>اليوم</dt><dd>{m(cur.meters_today, 1)}</dd></div><div><dt>هدر اليوم</dt><dd>{m(cur.waste_today, 1)}</dd></div><div class:low={rollLow || !cur.roll_code}><dt>الرولو</dt><dd>{cur.roll_code ? m(cur.roll_remaining, 1) : 'لا يوجد'}</dd></div></dl>
      {#if next && nextRun && stage.mode !== 'down' && stage.mode !== 'maintenance' && stage.mode !== 'offline'}<button class="cta" disabled={blocked || busy === next.id} on:click={() => nextRun(next)}><span class="pl"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg></span><span class="ct"><small>{next.printer_id === $me.id ? 'ابدأ بالأقدم' : 'خذ الأقدم'}</small><b><bdi dir="ltr">MD {next.code}</bdi> {next.client_name || ''}</b></span></button>{/if}
      <div class="acts"><button class="glass" on:click={machineSheet}>تبديل الرولو</button><button class="glass" on:click={() => openModal(Waste, { machine: cur.id })}>هدر</button><button class="glass bad" on:click={machineSheet}>عطل</button></div>
    </div>
  {/if}
  <div class="gs">
    <StationGauge t="الرولو" n={cur.roll_code ? Math.round(+cur.roll_remaining) : '—'} s={cur.roll_code ? 'من ' + Math.round(rollLen) + ' م' : 'لا يوجد'} level={rollLv} tone={rollTone} on:click={machineSheet}/>
    <StationGauge t="في الطابور" n={queueN} s="طلبية" level={queueN / 8} tone={queueN > 8 ? 'a' : 'g'} on:click={() => go('work')}/>
    <StationGauge t="طبعت اليوم" n={(+doneM || 0).toFixed(1)} s="{doneN} طلبيات" level={doneM / 60} on:click={() => go('history')}/>
  </div>
</section>

<style>
  .stage { position: relative; overflow: hidden; isolation: isolate; min-height: 270px; display: flex; flex-wrap: wrap; border-radius: 28px; background: var(--card); box-shadow: inset 0 0 0 1px #ffffff17, inset 0 1px 0 #ffffff26; }
  .liquid { position: absolute; inset: 0; z-index: -1; transition: transform 2.8s linear; }
  .w { position: absolute; left: 0; width: 200%; will-change: transform; }
  .back { top: -33px; height: 36px; animation: drift 13s linear infinite reverse; } .back path { fill: #174B31; }
  .front { top: -24px; height: 26px; animation: drift 8s linear infinite; } .front path { fill: #1B6540; }
  .paused .w { animation-play-state: paused; }
  .body { position: absolute; inset: 0; background: linear-gradient(#1B6540, #134A2F); }
  @keyframes drift { to { transform: translateX(-50%); } }
  .in { flex: 1 1 560px; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 18px; padding: 24px 28px; }
  .top, .foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px 26px; } .foot { align-items: flex-end; }
  .who { display: flex; align-items: center; gap: 20px; min-width: 0; flex: 1 1 320px; } .txt { min-width: 0; }
  .art { flex: none; padding: 9px; border-radius: 22px; background: #0B120EB3; box-shadow: inset 0 1px 0 #ffffff2e; }
  .kick { font-size: 16px; font-weight: 600; color: var(--accent3); }
  h2 { font-size: 64px; font-weight: 700; line-height: 1.1; letter-spacing: -1.5px; font-variant-numeric: tabular-nums; }
  .client { font-size: 24px; font-weight: 600; line-height: 1.35; } .file { overflow-wrap: anywhere; text-align: right; } h2.file { font-size: 34px; letter-spacing: 0; } .client.file { font-size: 16px; font-weight: 400; }
  .pct { font-size: 68px; font-weight: 300; line-height: 1; letter-spacing: -2px; font-variant-numeric: tabular-nums; } .pct.time { font-size: 40px; letter-spacing: 0; }
  dl { display: flex; flex-wrap: wrap; gap: 10px 32px; } dt { font-size: 14px; color: #D3E6DB; } dd { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; } dd span { font-weight: 400; }
  .low dd { color: #FFC2C2; }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; }
  .acts button { min-height: 46px; padding: 0 18px; border-radius: 23px; font-weight: 600; transition: background .15s, transform .1s; } .acts button:active { transform: scale(.97); }
  .glass { background: #0B120E8C; box-shadow: inset 0 1px 0 #ffffff33; } .glass:hover { background: #0B120EC0; } .glass.bad { color: #FFB0B0; }
  .acts .main { padding: 0 26px; background: var(--text); color: #0B2416; font-weight: 700; font-size: 16px; } .acts .main:hover { background: #fff; } .acts button:disabled { opacity: .5; cursor: not-allowed; }
  .note { align-self: flex-start; color: #FFE2A0; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
  .gs { flex: none; align-self: center; display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; padding: 18px 26px; }
  .cta { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 0 28px 0 16px; border-radius: 32px; background: var(--accent2); color: var(--accent-ink); font-weight: 700; box-shadow: 0 12px 30px -12px var(--accent2); transition: transform .12s; } .cta:hover:not(:disabled) { transform: translateY(-1px); } .cta:active:not(:disabled) { transform: scale(.98); } .cta:disabled { opacity: .5; cursor: not-allowed; }
  .cta .pl { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: #04140B22; } .cta .ct { text-align: start; line-height: 1.25; } .cta small { display: block; font-size: 14px; font-weight: 600; } .cta b { font-size: 18px; }
  .idle { flex: 1 1 520px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 22px 32px; padding: 28px; } .idle h2 { font-size: 36px; letter-spacing: 0; } .idle p { font-size: 16px; color: #C3D1C9; margin-top: 4px; max-width: 46ch; }
  .stage button:focus-visible { outline: 2px solid var(--accent3); outline-offset: 2px; }
  @media (max-width: 700px) { .gs { padding: 0 14px 16px; } .stage { border-radius: 22px; } .in, .idle { padding: 18px; } h2 { font-size: 46px; } .pct { font-size: 48px; } .acts { width: 100%; } .acts .main { flex: 1 1 100%; } }
  @media (prefers-reduced-motion: reduce) { .w { animation: none; } .liquid { transition: none; } }
</style>
