<script>
  // Barre de la page présence (site admin, ordinateur) : durée, date, et accès aux pages paie / employés.
  import { createEventDispatcher } from 'svelte';
  import { shiftDay } from '../lib/chronosView.js';
  import { monthShift, monthStart, spanName, weekStart } from '../lib/payrollStage.js';
  import Icon from './Icon.svelte';
  export let mode = 'day', periodDays = 7, day = '', today = '', unlinked = 0, busy = false;
  export let span = null, tabs = null; // paie : { from, to } ; récompenses : [[id, texte, actif]]
  const go = createEventDispatcher();
  const BACK = ['day', 'الحضور', 'clock'];
  const LINKS = [['payroll', 'الأجور', 'wallet'], ['discipline', 'المكافآت', 'trophy'], ['people', 'العمال', 'team'], ['links', 'ربط البصمات', 'scan'], ['smart-settings', 'إعدادات الأجور', 'sliders']];
  const fmt = (d, o) => new Intl.DateTimeFormat('ar-DZ-u-nu-latn', { timeZone: 'UTC', ...o }).format(new Date(d + 'T12:00:00Z')).replace('،', '');
  $: step = mode === 'period' ? periodDays : 1; $: dated = mode === 'day' || mode === 'period';
  $: from = shiftDay(day, 1 - periodDays);
  $: label = mode === 'period' ? fmt(from, from.slice(0, 7) === day.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'long' }) + ' إلى ' + fmt(day, { day: 'numeric', month: 'long' }) : fmt(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const move = n => { const d = shiftDay(day, n * step); go('day', d > today ? today : d); };
  $: links = span || tabs ? [BACK, ...LINKS] : LINKS;
  $: month = !!span && span.from === monthStart(today) && span.to === today; $: week = !!span && span.from === weekStart(today) && span.to === today;
  $: before = span && monthShift(span.from, -1, today); $: after = span && monthShift(span.from, 1, today);
  let open = false, a = '', b = '';
  const edit = () => { a = span.from; b = span.to; open = !open; }; const apply = () => { if (a && b && a <= b && b <= today) { open = false; go('span', { from: a, to: b }); } };
  const ranges = [['day', 0, 'اليوم'], ['period', 7, '7 أيام'], ['period', 30, '30 يوماً']];
</script>
<div class="an">
  <div class="an-r">
    {#if span}
    <div class="well" role="group" aria-label="فترة الأجور"><button type="button" class:on={month} aria-pressed={month} on:click={() => go('span', { from: monthStart(today), to: today })}>هذا الشهر</button><button type="button" class:on={week} aria-pressed={week} on:click={() => go('span', { from: weekStart(today), to: today })}>هذا الأسبوع</button></div>
    <div class="date">
      <button type="button" class="ar" aria-label="الشهر السابق" on:click={() => go('span', before)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      <button type="button" class="span" aria-expanded={open} aria-label="اختر تاريخين" on:click={edit}><h1>{spanName(span.from, span.to)}</h1></button>
      <button type="button" class="ar" aria-label="الشهر التالي" disabled={!after} on:click={() => go('span', after)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
      {#if open}<form class="pop" on:submit|preventDefault={apply}><span>من</span><input type="date" aria-label="من تاريخ" bind:value={a} max={b || today}/><span>إلى</span><input type="date" aria-label="إلى تاريخ" bind:value={b} min={a} max={today}/><button class="ok" disabled={!a || !b || a > b || b > today}>اعرض</button></form>{/if}
    </div>
    {:else if tabs}
    <div class="well" role="group" aria-label="عرض المكافآت">{#each tabs as [id, t, on]}<button type="button" class:on aria-pressed={on} on:click={() => go('tab', id)}>{t}</button>{/each}</div>
    {:else}
    <div class="well" role="group" aria-label="المدة">{#each ranges as [m, n, t]}<button type="button" class:on={mode === m && (m === 'day' || periodDays === n)} aria-pressed={mode === m && (m === 'day' || periodDays === n)} disabled={busy} on:click={() => go('range', { mode: m, days: n })}>{t}</button>{/each}</div>
    {#if dated}<div class="date">
      <button type="button" class="ar" aria-label="الفترة السابقة" on:click={() => move(-1)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      <label><h1>{label}</h1><input type="date" aria-label="اختر التاريخ" value={day} max={today} on:click={e => { try { e.currentTarget.showPicker(); } catch (_) { /* le champ reste utilisable au clavier */ } }} on:change={e => { const v = e.currentTarget.value; if (v) go('day', v > today ? today : v); }}/></label>
      <button type="button" class="ar" aria-label="الفترة التالية" disabled={day >= today} on:click={() => move(1)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
    </div>{/if}
    {/if}
  </div>
  <nav aria-label="إدارة الحضور">{#each links as [m, t, ic]}<button type="button" class:on={mode === m} aria-current={mode === m ? 'page' : undefined} disabled={busy} on:click={() => go('mode', m)}><Icon name={ic} size={19} stroke={1.9}/>{t}{#if m === 'links' && unlinked > 0}<em title="بصمات غير مربوطة هذا الأسبوع">{unlinked}</em>{/if}</button>{/each}</nav>
</div>
<style>
  .an { position: relative; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; font-family: 'Alexandria Nav', var(--font); color: #F1F7F3; }
  .an-r, .date, nav, .well { display: flex; align-items: center; } .an-r { gap: 12px; min-width: 0; } .date { gap: 2px; }
  button { color: inherit; font-family: inherit; white-space: nowrap; cursor: pointer; transition: background .15s, transform .35s cubic-bezier(.3,1.7,.5,1); } button:active { transform: scale(.95); } button:disabled { cursor: default; } button:focus-visible, label:focus-within { outline: 2px solid #8CFFA6; outline-offset: 2px; border-radius: 20px; }
  .well { padding: 4px; border-radius: 24px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .well button { height: 40px; padding: 0 18px; border-radius: 20px; font-size: 14.5px; font-weight: 700; color: #C9DACF; } .well .on { color: #fff; background: linear-gradient(170deg, #34CC55, #0E7A26); box-shadow: inset 0 1px 1px #ffffff99, 0 6px 14px #00000059; }
  .ar { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 20px; } .ar:hover:not(:disabled) { background: #ffffff1f; } .ar:disabled { opacity: .3; }
  label { position: relative; margin: 0; } h1 { color: #F1F7F3; margin: 0; padding: 6px 4px; font-size: 18px; font-weight: 700; line-height: 1.3; white-space: nowrap; } label input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; padding: 0; opacity: 0; cursor: pointer; }
  .date { position: relative; } .span { border-radius: 20px; } .span:hover { background: #ffffff1f; } .span h1 { padding: 6px 10px; }
  .pop { position: absolute; z-index: 9; top: 48px; right: 0; display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 28px; background: #0D2015F7; box-shadow: inset 1.5px 1.5px 1px -1px #ffffff8c, inset -1.5px -1.5px 1px -1px #ffffff33, 0 22px 50px #000000b3; font-size: 14px; font-weight: 600; } .pop input { width: 150px; height: 42px; min-height: 0; padding: 0 14px; border: 0; border-radius: 21px; background: #00000073; color: #fff; color-scheme: dark; font: 600 14px 'Alexandria Nav', var(--font); } .pop .ok { height: 42px; padding: 0 20px; border-radius: 21px; font-weight: 700; color: #fff; background: linear-gradient(170deg, #34CC55, #0E7A26); } .pop .ok:disabled { opacity: .5; }
  nav { gap: 6px; } nav button { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; border-radius: 22px; background: #ffffff14; font-size: 14px; font-weight: 600; } nav button:hover { background: #ffffff2b; } nav button.on { background: #F3FBF5; color: #062410; } nav :global(svg) { color: #9DF2B2; flex: none; } nav .on :global(svg) { color: #0A7A1E; }
  em { min-width: 22px; height: 22px; padding: 0 6px; display: grid; place-items: center; border-radius: 11px; background: #FFC93C; color: #241A00; font-size: 12.5px; font-style: normal; font-weight: 800; }
  @media (max-width: 1420px) { nav button { padding: 0 12px; } } @media (max-width: 1260px) { nav :global(svg) { display: none; } nav button { font-size: 13px; padding: 0 11px; } .well button { padding: 0 12px; } h1 { font-size: 16px; } }
</style>
