<script>
  // Fiche en grand d'une machine : la machine en 3D, ses chiffres et les actions ; le reste s'ouvre dans la fiche complète.
  import { onMount, createEventDispatcher } from 'svelte';
  import { get } from 'svelte/store';
  import { sheet, modal, openSheet, openModal, closeSheet } from '../lib/store.js';
  import { m } from '../lib/fmt.js';
  import Icon from './Icon.svelte';
  import MachineScene from './MachineScene.svelte';
  import LiquidBar from './LiquidBar.svelte';
  import MachineServices from './MachineServices.svelte';
  import MachineSheet from '../views/MachineSheet.svelte';
  import Waste from '../views/Waste.svelte';
  export let v;
  const go = createEventDispatcher(), close = () => go('close');
  let svc = false, btn;
  $: x = v.x; $: s = v.state; $: f = v.facts;
  // Attachée au corps de la page : la transition des pages ne doit pas déplacer la fenêtre.
  const portal = n => { document.body.appendChild(n); return { destroy: () => n.remove() }; };
  const key = e => { if (e.key === 'Escape' && !get(sheet) && !get(modal)) { e.stopPropagation(); close(); } };
  const more = mode => openSheet(MachineSheet, { id: x.id, mode, brief: true });
  onMount(() => { btn?.focus(); return closeSheet; });
</script>
<svelte:window on:keydown|capture={key}/>
<div class="mv" use:portal role="dialog" aria-modal="true" aria-label={x.name}>
  <button type="button" class="back" aria-label="إغلاق" on:click={close}></button>
  <div class="win t-{s.tone}">
    <div class="side">
      <h2 dir="auto">{x.name}</h2><p class="sub">{+x.width_cm} سم{x.model ? '، ' + x.model : ''}</p>
      <div class="file"><div><b dir="auto">{f.file}</b><small dir="auto">{f.sub}</small></div>{#if f.order != null}<span dir="ltr">MD {f.order}</span>{/if}</div>
      {#if svc}<MachineServices id={x.id}/><button type="button" class="bk" on:click={() => (svc = false)}>رجوع إلى الأرقام</button>
      {:else}<dl>
        {#each f.cells || [] as [, t, val]}<div><dt>{t}</dt><dd>{val}</dd></div>{/each}
        <div><dt>{f.roll ? f.roll.name : 'الرولو'}</dt><dd class:low={!f.roll || f.roll.low}>{f.roll ? f.roll.text : 'غير مركّب'}</dd></div>
        <div><dt>الخدمة</dt><dd dir="auto">{v.service}</dd></div>
        <div><dt>العامل</dt><dd dir="auto">{x.operator_name || 'لا أحد'}</dd></div>
        <div><dt>السرعة المقدّرة</dt><dd>{f.speed}</dd></div>
        <div><dt>آخر قراءة من {v.live.source === 'printermanager' ? 'PrinterManager' : 'PrintExp'}</dt><dd>{f.read}</dd></div>
        <div><dt>اليوم، والهدر</dt><dd>{m(x.meters_today, 1)}، {m(x.waste_today, 1)}</dd></div>
      </dl>{/if}
      <div class="acts">
        <button type="button" class="go" on:click={() => more('roll')}>{f.roll ? 'تبديل الرولو' : 'ركّب رولو'}</button><button type="button" on:click={() => openModal(Waste, { machine: x.id })}>تسجيل هدر</button>
        <button type="button" aria-pressed={svc} on:click={() => (svc = !svc)}>الخدمات والطابعة</button>
        {#if x.status === 'down' || x.status === 'maintenance'}<button type="button" class="go" on:click={() => more('')}>أعدها للعمل</button>{:else}<button type="button" class="bad" on:click={() => more('down')}>تبليغ عن عطل</button>{/if}
        <button type="button" class="wide" on:click={() => more('')}>الصيانة والسجلّ والإنتاج</button>
      </div>
    </div>
    <div class="pic"><MachineScene variant={v.variant} state={s} printing={v.moving} paused={v.paused} film={v.film} zoom={1.33} dx={-20}/><span class="veil"></span>
      <button type="button" class="x" bind:this={btn} aria-label="إغلاق" on:click={close}><Icon name="x" size={20}/></button>
      <div class="foot"><div class="say">{#if v.printing && f.pct != null}<b dir="ltr">{Math.floor(f.pct)}%</b>{:else}<span></span>{/if}<span>{v.printing ? f.eta : s.say}</span></div>
        <LiquidBar value={f.live || f.last ? f.pct : null} old={f.last} h={32}/></div>
    </div>
  </div>
</div>
<style>
  .mv { position: fixed; inset: 0; z-index: 97; display: grid; place-items: center; padding: 24px; direction: rtl; } .back { position: absolute; inset: 0; background: #040806D9; cursor: default; }
  .t-green { --ink: #7FE3AB; } .t-blue { --ink: #8DBBFF; } .t-amber { --ink: #FBBF24; } .t-red { --ink: #FF8E8E; } .t-gray { --ink: #A6B7AD; }
  .win { position: relative; display: flex; width: min(1240px, 100%); height: min(690px, 100%); overflow: hidden; border: 1px solid #2C4B3A; border-radius: 24px; background: #0C1610; box-shadow: 0 40px 120px #000c; animation: up .28s cubic-bezier(.2, .8, .2, 1); }
  @keyframes up { from { transform: translateY(26px); opacity: 0; } }
  .side { width: 372px; flex: none; display: flex; flex-direction: column; padding: 18px 20px; font-size: 13.5px; overflow-y: auto; } h2 { font-size: 24px; line-height: 1.2; text-align: right; } .sub { color: var(--muted); }
  .file { display: flex; align-items: center; gap: 12px; margin: 10px 0 6px; padding: 9px 13px; border-radius: 14px; background: #13231A; } .file div { flex: 1; min-width: 0; } .file b { display: block; font-size: 15px; text-align: right; overflow-wrap: anywhere; } .file small { font-size: 12.5px; color: var(--muted); } .file span { flex: none; font-weight: 700; padding: 5px 12px; border-radius: 10px; background: #2FA46326; border: 1px solid #2FA46366; color: var(--accent3); }
  dl div { display: flex; justify-content: space-between; align-items: center; gap: 14px; min-height: 33px; border-bottom: 1px solid #1C2A22; } dt { color: var(--muted); } dd { font-weight: 600; text-align: left; } dd.low { color: var(--amber); }
  .bk { min-height: 44px; margin-top: 8px; color: var(--accent2); font-weight: 600; text-align: center; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: auto; padding-top: 12px; } .acts button { min-height: 42px; border-radius: 12px; background: #1D3A2A; font-weight: 600; transition: filter .15s; } .acts button:hover { filter: brightness(1.14); } .acts .go { background: var(--accent2); color: #06120B; font-weight: 700; } .acts .bad { background: #3A1A1A; color: #FFB4B4; } .acts .wide { grid-column: 1 / -1; min-height: 38px; background: none; border: 1px solid #2C4B3A; color: var(--accent3); }
  .pic { position: relative; flex: 1; min-width: 0; background: #06100B; overflow: hidden; } .veil { position: absolute; inset: 0; background: linear-gradient(270deg, #0C1610, #0C161000 24%), linear-gradient(0deg, #0C1610, #0C161000 34%); }
  .x { position: absolute; top: 18px; left: 18px; width: 46px; height: 46px; border-radius: 50%; background: #08120CCC; display: grid; place-items: center; }
  .foot { position: absolute; left: 24px; right: 20px; bottom: 20px; } .say { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 10px; font-size: 19px; font-weight: 600; color: var(--ink); } .say b { font-size: 74px; font-weight: 300; line-height: .9; letter-spacing: -4px; color: #fff; }
  @media (max-width: 1180px) { .mv { padding: 0; place-items: stretch; } .win { flex-direction: column-reverse; width: 100%; height: 100%; border: 0; border-radius: 0; overflow-y: auto; } .side { width: auto; overflow: visible; } .pic { flex: none; width: 100%; aspect-ratio: 1.45; } .pic :global(.scene) { bottom: auto; height: 100%; } .say b { font-size: 58px; } .say { font-size: 18px; } .foot { bottom: 14px; left: 16px; right: 16px; } }
</style>
