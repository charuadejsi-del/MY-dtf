<script>
  // Une machine du centre de contrôle : la machine en 3D, puis toutes ses informations. big = mode écran de l'atelier.
  import { createEventDispatcher } from 'svelte';
  import { m } from '../lib/fmt.js';
  import Icon from './Icon.svelte';
  import MachineScene from './MachineScene.svelte';
  import LiquidBar from './LiquidBar.svelte';
  export let v; export let tv = false;
  const go = createEventDispatcher();
  $: x = v.x; $: s = v.state; $: f = v.facts;
  $: head = f.pct == null ? null : Math.floor(f.pct) + '%';
</script>
{#if tv}
  <button type="button" class="tvm t-{s.tone}" on:click={() => go('open')} aria-label={'فتح تفاصيل ' + x.name}>
    <MachineScene variant={v.variant} state={s} printing={v.moving} paused={v.paused} film={v.film} fit/><span class="veil"></span>
    <span class="tn"><b dir="auto">{x.name}</b><small>{#if v.printing}{#if f.order != null}<span class="tl1" dir="ltr">MD {f.order}</span>{/if}<span dir="auto">{f.client || (f.order != null ? '' : f.file)}</span>{:else}{s.chip}{/if}</small></span>
    {#if v.printing && head}<span class="tp"><b dir="ltr">{head}</b><small>{f.eta}</small></span>{:else}<span class="ts">{v.printing ? f.eta : s.say}</span>{/if}
    <span class="tb"><LiquidBar value={v.printing || v.paused ? f.pct : 0} h={42}><span class="tl"><span>{v.printing && f.cells ? `${f.cells[1][2]} من ${f.cells[0][2]}` : `اليوم ${m(x.meters_today, 1)}`}</span><span>{f.roll ? 'الفيلم ' + m(x.roll_remaining, 1) : 'بلا رولو'}</span></span></LiquidBar></span>
  </button>
{:else}
<article class="mc t-{s.tone}">
  <button type="button" class="stage" on:click={() => go('open')} aria-label={'فتح تفاصيل ' + x.name}>
    <MachineScene variant={v.variant} state={s} printing={v.moving} paused={v.paused} film={v.film}/><span class="veil"></span><span class="line"></span>
    <span class="hd"><span class="nm"><b dir="auto">{x.name}</b><small>{+x.width_cm} سم{x.model ? '، ' + x.model : ''}</small></span><span class="chip2">{s.chip}</span></span>
    {#if v.printing}<span class="pc">{#if head}<b dir="ltr">{head}</b>{/if}<small>{f.eta}</small></span>{:else}<span class="say">{s.say}</span>{/if}
  </button>
  <div class="body">
    <div class="file"><Icon name="file" size={19}/><div class="grow"><b dir="auto">{f.file}</b><small dir="auto">{f.sub}</small></div>{#if f.order != null}<span class="md" dir="ltr">MD {f.order}</span>{/if}</div>
    <LiquidBar value={f.live || f.last ? f.pct : null} old={f.last}/>
    {#if f.cells}<div class="cells">{#each f.cells as [icon, t, val], i}<div class:hi={i === 2}><span><Icon name={icon} size={13}/>{t}</span><b class:old={f.last}>{val}</b></div>{/each}</div>
    {:else}<div class="none">لا توجد طبعة محفوظة لهذه الآلة</div>{/if}
    {#if v.hint}<div class="hint" class:bad={s.tone === 'red'}><Icon name="alert" size={15}/><span>{v.hint}</span></div>{/if}
    <div class="roll" class:low={f.roll?.low}>
      <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="#0A140E" stroke="#2A3D32"/>{#if f.roll}<circle cx="23" cy="23" r={7 + f.roll.p * .13} fill="currentColor"/><circle cx="23" cy="23" r={6.5 + f.roll.p * .065} fill="none" stroke="#0B120E" stroke-opacity=".28"/>{/if}<circle cx="23" cy="23" r="6" fill="#0B120E"/></svg>
      <div class="grow"><div class="rt"><span>{f.roll ? f.roll.name : 'لا يوجد رولو مركّب'}</span><b>{f.roll ? f.roll.text : ''}</b></div><div class="rb"><i style="width:{f.roll ? f.roll.p : 0}%"></i></div></div>
    </div>
    <div class="meta"><div><span><Icon name="user" size={13}/>العامل</span><b dir="auto">{x.operator_name || 'لا أحد'}</b></div><div><span><Icon name="bolt" size={13}/>السرعة</span><b>{f.speed}</b></div><div><span><Icon name="clock" size={13}/>آخر قراءة</span><b>{f.read}</b></div></div>
    <div class="day"><span>اليوم <b>{m(x.meters_today, 1)}</b></span><span>الهدر <b class:amber={+x.waste_today > 0}>{m(x.waste_today, 1)}</b></span><span class="svc" dir="auto">{v.service}</span></div>
    <div class="acts"><button type="button" class="more" on:click={() => go('open')}>تفاصيل الآلة</button><button type="button" class="swap" class:warn={!f.roll || f.roll.low} on:click={() => go('roll')}>{f.roll ? 'تبديل الرولو' : 'ركّب رولو'}</button></div>
  </div>
</article>
{/if}
<style>
  .t-green { --ink: #7FE3AB; --edge: #3CA970; --chip: #0F3A24E6; } .t-blue { --ink: #8DBBFF; --edge: #34506F; --chip: #13263DE6; } .t-amber { --ink: #FBBF24; --edge: #8D743E; --chip: #3A2D0BE6; } .t-red { --ink: #FF8E8E; --edge: #844B48; --chip: #3A1515E6; } .t-gray { --ink: #A6B7AD; --edge: #33473C; --chip: #18241DE6; }
  button { text-align: inherit; }
  .mc { container-type: inline-size; position: relative; min-width: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--edge); border-radius: 22px; background: linear-gradient(180deg, #071009, #0F1B14 55%); transition: transform .25s; }
  .mc:hover { transform: translateY(-3px); }
  .stage { position: relative; display: block; width: 100%; aspect-ratio: 525 / 310; overflow: hidden; border-radius: 21px 21px 0 0; }
  .stage:focus-visible, .tvm:focus-visible { outline: 2px solid var(--accent3); outline-offset: -3px; }
  .veil { position: absolute; inset: 0; background: linear-gradient(270deg, #071009e6, #07100900 44%), linear-gradient(0deg, #0D1811, #0D181100 30%); }
  .line { position: absolute; left: 0; right: 0; top: 0; height: 3px; background: linear-gradient(90deg, #0000, var(--ink), #0000); }
  .hd { position: absolute; top: 15px; left: 16px; right: 18px; display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .nm b { display: block; text-align: right; font-size: 20px; line-height: 1.25; } .nm small { font-size: 13px; color: var(--muted); }
  .chip2 { display: flex; align-items: center; gap: 7px; flex: none; min-height: 28px; padding: 0 12px; border-radius: 14px; background: var(--chip); color: var(--ink); font-size: 13px; font-weight: 600; } .chip2::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .pc { position: absolute; bottom: 12px; right: 18px; display: flex; flex-direction: column; } .pc b { font-size: 58px; font-weight: 300; line-height: 1; letter-spacing: -2px; } .pc small { font-size: 15px; font-weight: 600; color: var(--accent3); }
  .say { position: absolute; bottom: 16px; right: 18px; width: 30%; font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--ink); }
  .body { flex: 1; display: flex; flex-direction: column; gap: 12px; padding: 4px 16px 14px; }
  .grow { flex: 1; min-width: 0; }
  .file { display: flex; align-items: center; gap: 10px; min-height: 44px; } .file > :global(svg) { color: var(--accent2); flex: none; } .file b { display: block; font-size: 16px; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .file small { display: block; font-size: 13px; color: var(--muted); text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .md { flex: none; font-size: 15px; font-weight: 700; padding: 4px 11px; border-radius: 10px; background: #2FA46326; border: 1px solid #2FA46366; color: var(--accent3); }
  .cells { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; } .cells div { padding: 8px 4px; text-align: center; border-radius: 12px; background: #0F1B14; border: 1px solid #24372B; } .cells .hi { background: #163B27; border-color: #2B6744; }
  .cells span, .meta span { display: flex; justify-content: center; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); } .cells b { display: block; font-size: 18px; font-weight: 600; line-height: 1.4; white-space: nowrap; font-variant-numeric: tabular-nums; } .cells b.old { color: var(--muted); } .cells .hi b { color: var(--accent3); }
  .none { min-height: 61px; display: grid; place-items: center; border: 1px dashed #3A4D42; border-radius: 12px; color: var(--muted); font-size: 14px; }
  .hint { display: flex; align-items: center; gap: 7px; font-size: 13px; color: #E3C479; } .hint :global(svg) { flex: none; } .hint.bad { color: #F9A2A2; }
  .roll { display: flex; align-items: center; gap: 12px; color: var(--accent2); } .roll.low { color: var(--amber); } .roll > svg { flex: none; }
  .rt { display: flex; justify-content: space-between; align-items: baseline; } .rt span { font-size: 14px; color: #C3D1C9; } .rt b { font-size: 16px; color: var(--text); } .low .rt b { color: var(--amber); }
  .rb { height: 7px; margin-top: 6px; border-radius: 4px; background: #21332A; overflow: hidden; } .rb i { display: block; height: 100%; border-radius: 4px; background: currentColor; transition: width .5s; }
  .meta { display: flex; border-top: 1px solid #22332A; padding-top: 11px; } .meta div { flex: 1; min-width: 0; text-align: center; } .meta b { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .day { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 13px; color: var(--muted); } .day b { color: var(--text); } .day b.amber { color: var(--amber); }
  .svc { max-width: 100%; padding: 4px 10px; border-radius: 9px; background: #2FA4631a; border: 1px solid #2FA46344; color: var(--accent3); overflow-wrap: anywhere; }
  .acts { display: flex; gap: 8px; margin-top: auto; } .acts button { flex: 1; min-height: 44px; border-radius: 13px; font-weight: 600; text-align: center; transition: filter .15s, transform .1s; } .acts button:hover { filter: brightness(1.14); } .acts button:active { transform: scale(.97); }
  .more { background: #1D3A2A; color: var(--accent3); } .swap { background: #1A2A21; } .swap.warn { background: var(--amber); color: #1C1402; }
  @container (max-width: 450px) {
    .stage { aspect-ratio: auto; padding-top: 58px; } .stage::after { content: ''; display: block; padding-top: 58%; }
    .stage :global(.scene) { top: 44px; } .hd { top: 12px; } .nm b { font-size: 18px; } .pc b { font-size: 42px; } .say { font-size: 14px; }
    .cells { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .tvm { container-type: size; position: relative; min-width: 0; overflow: hidden; border: 1px solid var(--edge); border-radius: 26px; background: #071009; }
  .tvm .veil { background: linear-gradient(270deg, #071009e6, #07100900 46%), linear-gradient(0deg, #071009, #07100900 34%); }
  .tn { position: absolute; top: 4.5cqh; right: 3.6cqw; width: 36%; } .tn b { display: block; text-align: right; font-size: clamp(16px, 4.1cqw, 34px); line-height: 1.2; white-space: nowrap; } .tn small { display: block; font-size: clamp(13px, 2.9cqw, 24px); line-height: 1.35; color: #C3D1C9; }
  .tp { position: absolute; right: 3.6cqw; bottom: 82px; } .tp b { display: block; font-size: clamp(40px, 14.5cqw, 120px); font-weight: 300; line-height: 1; letter-spacing: -3px; } .tp small { font-size: clamp(14px, 4.1cqw, 34px); font-weight: 600; color: var(--accent3); }
  .tl1 { display: block; text-align: right; }
  .ts { position: absolute; right: 3.6cqw; bottom: 84px; width: 34%; font-size: clamp(14px, 4.1cqw, 34px); font-weight: 600; line-height: 1.35; color: var(--ink); }
  .tb { position: absolute; left: 22px; right: 22px; bottom: 22px; } .tl { position: absolute; inset: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 18px; font-size: 18px; font-weight: 600; text-shadow: 0 1px 3px #0009; }
</style>
