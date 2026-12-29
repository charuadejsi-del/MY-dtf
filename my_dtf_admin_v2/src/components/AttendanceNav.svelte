<script>
  // Barre de la page présence (site admin, ordinateur) : durée, date, et accès aux pages paie / employés.
  import { createEventDispatcher } from 'svelte';
  import { shiftDay } from '../lib/chronosView.js';
  import Icon from './Icon.svelte';
  export let mode = 'day', periodDays = 7, day = '', today = '', unlinked = 0, busy = false;
  const go = createEventDispatcher();
  const LINKS = [['payroll', 'الأجور', 'wallet'], ['discipline', 'المكافآت', 'trophy'], ['people', 'العمال', 'team'], ['links', 'ربط البصمات', 'scan'], ['smart-settings', 'إعدادات الأجور', 'sliders']];
  const fmt = (d, o) => new Intl.DateTimeFormat('ar-DZ-u-nu-latn', { timeZone: 'UTC', ...o }).format(new Date(d + 'T12:00:00Z')).replace('،', '');
  $: step = mode === 'period' ? periodDays : 1; $: dated = mode === 'day' || mode === 'period';
  $: from = shiftDay(day, 1 - periodDays);
  $: label = mode === 'period' ? fmt(from, from.slice(0, 7) === day.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'long' }) + ' إلى ' + fmt(day, { day: 'numeric', month: 'long' }) : fmt(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const move = n => { const d = shiftDay(day, n * step); go('day', d > today ? today : d); };
  const ranges = [['day', 0, 'اليوم'], ['period', 7, '7 أيام'], ['period', 30, '30 يوماً']];
</script>
<div class="an">
  <div class="an-r">
    <div class="well" role="group" aria-label="المدة">{#each ranges as [m, n, t]}<button type="button" class:on={mode === m && (m === 'day' || periodDays === n)} aria-pressed={mode === m && (m === 'day' || periodDays === n)} disabled={busy} on:click={() => go('range', { mode: m, days: n })}>{t}</button>{/each}</div>
    {#if dated}<div class="date">
      <button type="button" class="ar" aria-label="الفترة السابقة" on:click={() => move(-1)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      <label><h1>{label}</h1><input type="date" aria-label="اختر التاريخ" value={day} max={today} on:click={e => { try { e.currentTarget.showPicker(); } catch (_) { /* le champ reste utilisable au clavier */ } }} on:change={e => { const v = e.currentTarget.value; if (v) go('day', v > today ? today : v); }}/></label>
      <button type="button" class="ar" aria-label="الفترة التالية" disabled={day >= today} on:click={() => move(1)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
    </div>{/if}
  </div>
  <nav aria-label="إدارة الحضور">{#each LINKS as [m, t, ic]}<button type="button" class:on={mode === m} aria-current={mode === m ? 'page' : undefined} disabled={busy} on:click={() => go('mode', m)}><Icon name={ic} size={19} stroke={1.9}/>{t}{#if m === 'links' && unlinked > 0}<em title="بصمات غير مربوطة هذا الأسبوع">{unlinked}</em>{/if}</button>{/each}</nav>
</div>
<style>
  .an { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; font-family: 'Alexandria Nav', var(--font); color: #F1F7F3; }
  .an-r, .date, nav, .well { display: flex; align-items: center; } .an-r { gap: 12px; min-width: 0; } .date { gap: 2px; }
  button { color: inherit; font-family: inherit; white-space: nowrap; cursor: pointer; transition: background .15s, transform .35s cubic-bezier(.3,1.7,.5,1); } button:active { transform: scale(.95); } button:disabled { cursor: default; } button:focus-visible, label:focus-within { outline: 2px solid #8CFFA6; outline-offset: 2px; border-radius: 20px; }
  .well { padding: 4px; border-radius: 24px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .well button { height: 40px; padding: 0 18px; border-radius: 20px; font-size: 14.5px; font-weight: 700; color: #C9DACF; } .well .on { color: #fff; background: linear-gradient(170deg, #34CC55, #0E7A26); box-shadow: inset 0 1px 1px #ffffff99, 0 6px 14px #00000059; }
  .ar { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 20px; } .ar:hover:not(:disabled) { background: #ffffff1f; } .ar:disabled { opacity: .3; }
  label { position: relative; margin: 0; } h1 { color: #F1F7F3; margin: 0; padding: 6px 4px; font-size: 18px; font-weight: 700; line-height: 1.3; white-space: nowrap; } label input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; padding: 0; opacity: 0; cursor: pointer; }
  nav { gap: 6px; } nav button { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; border-radius: 22px; background: #ffffff14; font-size: 14px; font-weight: 600; } nav button:hover { background: #ffffff2b; } nav button.on { background: #F3FBF5; color: #062410; } nav :global(svg) { color: #9DF2B2; flex: none; } nav .on :global(svg) { color: #0A7A1E; }
  em { min-width: 22px; height: 22px; padding: 0 6px; display: grid; place-items: center; border-radius: 11px; background: #FFC93C; color: #241A00; font-size: 12.5px; font-style: normal; font-weight: 800; }
  @media (max-width: 1420px) { nav button { padding: 0 12px; } } @media (max-width: 1260px) { nav :global(svg) { display: none; } nav button { font-size: 13px; padding: 0 11px; } .well button { padding: 0 12px; } h1 { font-size: 16px; } }
</style>
