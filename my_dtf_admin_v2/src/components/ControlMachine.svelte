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
    <MachineScene variant={v.variant} state={s} printing={v.moving} paused={v.paused} film={v.film} fit="all" dx={-8}/><span class="veil"></span><span class="line"></span><span class="chip2">{s.chip}</span>
    <span class="col">
      <b class="nm" dir="auto">{x.name}</b><small class="md1"><span>{+x.width_cm} سم{x.model ? '، ' + x.model : ''}</span><span class="svc" dir="ltr">{v.service}</span></small>
      <span class="fl"><b dir="auto">{f.file}</b><small>{#if f.order != null}<span class="md" dir="ltr">MD {f.order}</span>{/if}<span dir="auto">{f.sub}</span></small></span>
      {#if v.printing}<span class="pc">{#if head}<b dir="ltr">{head}</b>{/if}<small>{f.eta}</small></span>{:else}<span class="say">{s.say}</span>{/if}
    </span>
  </button>
  <div class="body">
    <LiquidBar value={f.live || f.last ? f.pct : null} old={f.last} h={16}/>
    {#if f.cells}<div class="cells">{#each f.cells as [, t, val], i}<div class:hi={i === 2}><span>{t}</span><b class:old={f.last}>{val}</b></div>{/each}</div>
    {:else}<div class="none">لا توجد طبعة محفوظة لهذه الآلة</div>{/if}
    {#if v.hint}<div class="hint" class:bad={s.tone === 'red'}><Icon name="alert" size={14}/><span>{v.hint}</span></div>{/if}
    <div class="roll" class:low={!f.roll || f.roll.low}>
      <svg width="26" height="26" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="#0A140E" stroke="#2A3D32" stroke-width="2"/>{#if f.roll}<circle cx="23" cy="23" r={8 + f.roll.p * .12} fill="currentColor"/>{/if}<circle cx="23" cy="23" r="6" fill="#0B120E"/></svg>
      <span>{f.roll ? f.roll.name : 'بلا رولو'}</span><span class="rb"><i style="width:{f.roll ? f.roll.p : 0}%"></i></span><b>{f.roll ? f.roll.text : ''}</b>
      <button type="button" class:warn={!f.roll || f.roll.low} on:click={() => go('roll')}>{f.roll ? 'تبديل' : 'ركّب رولو'}</button>
    </div>
    <div class="meta"><span title="العامل"><Icon name="user" size={13}/><b dir="auto">{x.operator_name || 'لا أحد'}</b></span><span title="السرعة"><Icon name="bolt" size={13}/><b>{f.speed}</b></span><span title="آخر قراءة"><Icon name="clock" size={13}/><b>{f.read}</b></span><span>اليوم <b>{m(x.meters_today, 1)}</b></span><span>هدر <b class:amber={+x.waste_today > 0}>{m(x.waste_today, 1)}</b></span></div>
  </div>
</article>
{/if}
<style>
  .t-green { --ink: #7FE3AB; --edge: #3CA970; --chip: #0F3A24E6; } .t-blue { --ink: #8DBBFF; --edge: #34506F; --chip: #13263DE6; } .t-amber { --ink: #FBBF24; --edge: #8D743E; --chip: #3A2D0BE6; } .t-red { --ink: #FF8E8E; --edge: #844B48; --chip: #3A1515E6; } .t-gray { --ink: #A6B7AD; --edge: #33473C; --chip: #18241DE6; }
  button { text-align: inherit; }
  .mc { container-type: inline-size; position: relative; min-width: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--edge); border-radius: 18px; background: linear-gradient(180deg, #071009, #0F1B14 60%); }
  .mc:hover { filter: brightness(1.06); }
  .stage { position: relative; display: block; flex: none; width: 100%; height: 178px; overflow: hidden; border-radius: 17px 17px 0 0; }
  .stage:focus-visible, .tvm:focus-visible { outline: 2px solid var(--accent3); outline-offset: -3px; }
  .veil { position: absolute; inset: 0; background: linear-gradient(270deg, #071009f2 38%, #07100900 62%), linear-gradient(0deg, #0C160F, #0C160F00 22%); }
  .line { position: absolute; left: 0; right: 0; top: 0; height: 2px; background: linear-gradient(90deg, #0000, var(--ink), #0000); }
  .chip2 { position: absolute; top: 9px; left: 10px; display: flex; align-items: center; gap: 6px; min-height: 22px; padding: 0 9px; border-radius: 11px; background: var(--chip); color: var(--ink); font-size: 12px; font-weight: 600; } .chip2::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .col { position: absolute; top: 10px; right: 14px; bottom: 6px; width: calc(100% - 262px); display: flex; flex-direction: column; gap: 2px; text-align: right; } .col > * { flex: none; }
  .nm { font-size: 16px; line-height: 1.3; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .md1 { display: flex; flex-wrap: wrap; gap: 0 9px; font-size: 12px; line-height: 1.4; color: var(--muted); white-space: nowrap; } .svc { max-width: 100%; overflow: hidden; text-overflow: ellipsis; color: var(--accent2); }
  .fl { display: block; margin-top: 7px; } .fl > b { display: block; font-size: 13.5px; line-height: 1.4; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fl small { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--muted); } .fl small > span:last-child { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .md { flex: none; font-weight: 700; padding: 0 7px; border-radius: 7px; background: #2FA46326; border: 1px solid #2FA46366; color: var(--accent3); }
  .pc { display: flex; align-items: baseline; gap: 10px; margin-top: auto; } .pc b { font-size: 40px; font-weight: 300; line-height: 1.05; letter-spacing: -1px; } .pc small { font-size: 13px; font-weight: 600; color: var(--accent3); }
  .say { margin-top: auto; padding-bottom: 6px; font-size: 14px; font-weight: 600; line-height: 1.4; color: var(--ink); }
  .body { flex: 1; display: flex; flex-direction: column; gap: 8px; padding: 6px 12px 11px; }
  .cells { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; } .cells div { padding: 3px 4px 4px; text-align: center; border-radius: 9px; background: #0F1B14; border: 1px solid #24372B; } .cells .hi { background: #163B27; border-color: #2B6744; }
  .cells span { display: block; font-size: 11.5px; line-height: 1.4; color: var(--muted); white-space: nowrap; } .cells b { display: block; font-size: 14.5px; font-weight: 600; line-height: 1.35; white-space: nowrap; font-variant-numeric: tabular-nums; } .cells b.old { color: #C3D1C9; } .cells .hi b { color: var(--accent3); }
  .none { min-height: 44px; display: grid; place-items: center; border: 1px dashed #3A4D42; border-radius: 9px; color: var(--muted); font-size: 12.5px; }
  .hint { display: flex; align-items: center; gap: 6px; font-size: 12px; line-height: 1.4; color: #E3C479; } .hint :global(svg) { flex: none; } .hint.bad { color: #F9A2A2; }
  .roll { display: flex; align-items: center; gap: 9px; font-size: 12.5px; color: var(--accent2); white-space: nowrap; } .roll.low { color: var(--amber); } .roll svg { flex: none; } .roll > span:not(.rb) { color: #C3D1C9; } .roll > b { font-weight: 600; color: var(--text); } .roll.low > b { color: var(--amber); }
  .rb { flex: 1; min-width: 20px; height: 6px; border-radius: 3px; background: #21332A; overflow: hidden; } .rb i { display: block; height: 100%; border-radius: 3px; background: currentColor; transition: width .5s; }
  .roll button { flex: none; min-height: 28px; padding: 0 12px; border-radius: 9px; background: #1D3A2A; color: var(--accent3); font-weight: 600; } .roll button:hover { filter: brightness(1.2); } .roll .warn { background: var(--amber); color: #1C1402; }
  .meta { display: flex; align-items: center; justify-content: space-between; gap: 4px 10px; flex-wrap: wrap; margin-top: auto; padding-top: 7px; border-top: 1px solid #1F2E25; font-size: 12px; color: var(--muted); } .meta span { display: flex; align-items: center; gap: 4px; white-space: nowrap; } .meta b { font-weight: 600; color: var(--text); } .meta b.amber { color: var(--amber); }
  @container (max-width: 470px) { .stage { height: 152px; } .col { width: calc(100% - 218px); right: 12px; } .nm { font-size: 14.5px; } .fl { margin-top: 5px; } .fl > b { font-size: 12.5px; } .pc { gap: 7px; } .pc b { font-size: 30px; } .pc small { font-size: 12px; } .say { font-size: 13px; } .cells b { font-size: 13.5px; } .meta { font-size: 11.5px; gap: 4px 7px; } }
  @container (max-width: 375px) {
    .stage { height: auto; padding-top: 172px; } .stage :global(.scene) { bottom: auto; height: 172px; } .veil { height: 172px; bottom: auto; background: linear-gradient(0deg, #0B150E, #0B150E00 26%); }
    .col { position: static; width: auto; padding: 4px 12px 0; } .pc b { font-size: 36px; } .pc { margin-top: 4px; } .say { margin-top: 6px; } .roll button { min-height: 40px; }
  }
  .tvm { container-type: size; position: relative; min-width: 0; overflow: hidden; border: 1px solid var(--edge); border-radius: 26px; background: #071009; }
  .tvm .veil { background: linear-gradient(270deg, #071009e6, #07100900 46%), linear-gradient(0deg, #071009, #07100900 34%); }
  .tn { position: absolute; top: 4.5cqh; right: 3.6cqw; width: 36%; } .tn b { display: block; text-align: right; font-size: clamp(16px, 4.1cqw, 34px); line-height: 1.2; white-space: nowrap; } .tn small { display: block; font-size: clamp(13px, 2.9cqw, 24px); line-height: 1.35; color: #C3D1C9; }
  .tp { position: absolute; right: 3.6cqw; bottom: 82px; } .tp b { display: block; font-size: clamp(40px, 14.5cqw, 120px); font-weight: 300; line-height: 1; letter-spacing: -3px; } .tp small { font-size: clamp(14px, 4.1cqw, 34px); font-weight: 600; color: var(--accent3); }
  .tl1 { display: block; text-align: right; }
  .ts { position: absolute; right: 3.6cqw; bottom: 84px; width: 34%; font-size: clamp(14px, 4.1cqw, 34px); font-weight: 600; line-height: 1.35; color: var(--ink); }
  .tb { position: absolute; left: 22px; right: 22px; bottom: 22px; } .tl { position: absolute; inset: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 18px; font-size: 18px; font-weight: 600; text-shadow: 0 1px 3px #0009; }
</style>
