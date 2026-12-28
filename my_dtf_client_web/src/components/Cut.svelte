<script>
  // Annuler : on fait glisser les ciseaux jusqu'au bout du film (Entrée au clavier).
  import { createEventDispatcher } from 'svelte';
  import { t as _t } from '../lib/i18n.js';
  import Ic from './Ic.svelte';
  export let title = ''; export let text = ''; export let pics = []; export let busy = false; export let done = false; export let doneTitle = ''; export let doneText = ''; export let err = '';
  // La raison part en arabe : la langue de l'atelier.
  const RAW = ['أخطأت في الملف', 'أخطأت في المقاس', 'الألوان غير صحيحة', 'لم أعد أحتاجها'];
  const WHY = [_t('أخطأت في الملف'), _t('أخطأت في المقاس'), _t('الألوان غير صحيحة'), _t('لم أعد أحتاجها')];
  const dispatch = createEventDispatcher(); let why = 0, v = 0, sx = null, v0 = 0, run = 1;
  $: if (err) v = 0; $: if (done) v = 1;
  function fin() { if (busy || done) return; v = 1; dispatch('cut', RAW[why]); }
  function a(e) { if (busy || done) return; run = e.currentTarget.parentElement.getBoundingClientRect().width - e.currentTarget.offsetWidth; sx = e.clientX; v0 = v; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }
  const mv = e => { if (sx != null) v = Math.max(0, Math.min(1, v0 + (sx - e.clientX) / run)); };
  const b = () => { if (sx == null) return; sx = null; if (v > .86) fin(); else v = 0; };
  const row = pics.flatMap(p => Array(Math.min(4, p.q)).fill(p)).slice(0, 12);
</script>
<svelte:window on:keydown={e => { if (e.key === 'Escape') dispatch('close'); }} />
<div class="veil" role="presentation" on:click={() => dispatch('close')}></div>
<div class="cx" role="alertdialog" aria-modal="true" aria-label={title}>
  <h2>{done ? doneTitle : title}</h2><p class="p">{done ? doneText : text}</p>
  <div class="film" dir="ltr">
    {#each [0, 1] as h}<div class="half" class:open={done} style="top:{h ? 88 / 16 : 10 / 16}rem;--t:{h ? 1 : -1}" aria-hidden="true"><div style="top:{h ? -78 / 16 : 0}rem">{#each row as p}<img src={p.url} alt="" draggable="false" />{/each}</div></div>{/each}
    {#if !done}<i class="dash" aria-hidden="true"></i><button class="b" aria-label={_t`ألغِ الطلبية`} disabled={busy} style="right:calc({v} * (100% - 4.75rem))" on:pointerdown={a} on:pointermove={mv} on:pointerup={b} on:pointercancel={b} on:click={e => { if (e.detail === 0) fin(); }}><Ic n="cut" size={34} w={2} /></button>{/if}
  </div>
  {#if err}<p class="hint bad" role="alert">{err}</p>{:else if !done}<p class="hint">{busy ? _t('جارٍ الإلغاء…') : _t('اسحب المقص حتى الآخر لتأكيد الإلغاء')}</p>{/if}
  {#if !done}<div class="why">{#each WHY as t, i}<button class="b tag" class:on={why === i} aria-pressed={why === i} on:click={() => (why = i)}>{t}</button>{/each}</div>{/if}
  <button class="b keep" on:click={() => dispatch('close')}>{done ? _t('تم') : _t('احتفظ بالطلبية')}</button>
</div>
<style>
  .cx { position: absolute; z-index: 62; left: 50%; top: 50%; width: min(36.25rem, calc(100% - 1.5rem)); max-height: calc(100% - 1.5rem); overflow: hidden; padding: 2.125rem 2.5rem 2rem; border-radius: 3.5rem; background: #0A2013; box-shadow: inset 1.5px 1.5px 1px -1px rgba(255,255,255,.7), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.35), 0 40px 90px rgba(0,0,0,.6); transform: translate(-50%, -50%); animation: cPop .4s cubic-bezier(.25,1.4,.4,1); } @keyframes cPop { from { opacity: 0; transform: translate(-50%, -50%) scale(.85); } }
  h2 { margin: 0 0 .375rem; font-size: 2.125rem; font-weight: 800; line-height: 1.3; } .p { margin: 0; min-height: 3.75rem; font-size: 1.125rem; color: #D2E6D7; }
  .film { position: relative; height: 11rem; margin: 1rem -2.5rem .75rem; overflow: hidden; } .half { position: absolute; left: 0; right: 0; height: 4.875rem; overflow: hidden; background: linear-gradient(100deg, #C9D9CF, #F4FAF6 40%, #D5E4DA 70%, #EAF3ED); transition: transform .7s cubic-bezier(.3,1.2,.4,1), opacity .7s; } .half.open { transform: translateY(calc(var(--t) * 1.5rem)) rotate(calc(var(--t) * -4deg)); opacity: .55; } .half div { position: absolute; left: .75rem; display: flex; align-items: center; gap: 1rem; height: 9.75rem; padding: .625rem 0; } .half img { height: 100%; max-width: 11.875rem; object-fit: contain; }
  .dash { position: absolute; left: 0; right: 0; top: 5.375rem; border-top: 3px dashed #D63A2C; } .film button { position: absolute; top: 3.125rem; width: 4.75rem; height: 4.75rem; display: grid; place-items: center; border-radius: 2.375rem; background: #D63A2C; touch-action: none; cursor: grab; box-shadow: inset 1.5px 2px 1px -1px rgba(255,255,255,.8), inset 0 14px 18px -12px rgba(255,190,180,.7), 0 10px 24px rgba(0,0,0,.5); transition: filter .2s; }
  .hint { margin: 0 0 .875rem; text-align: center; font-size: 1.125rem; font-weight: 600; color: #FFD24D; } .bad { color: #FFC4BD; } .why { display: flex; flex-wrap: wrap; justify-content: center; gap: .5rem; } .keep { width: 100%; height: 4.125rem; margin-top: 1.375rem; border-radius: 2.0625rem; background: rgba(255,255,255,.14); font-size: 1.1875rem; font-weight: 700; }
  :global([data-view=tall]) .cx { padding: 1.625rem 1.375rem 1.375rem; border-radius: 2.625rem; } :global([data-view=tall]) .film { margin-inline: -1.375rem; } :global([data-view=tall]) h2 { font-size: 1.5625rem; } :global([data-view=tall]) .p { font-size: 1rem; } :global([data-view=tall]) .why .tag { height: 2.75rem; padding: 0 1rem; font-size: .9375rem; }
</style>
