<script>
  // Menu latéral du poste d'impression : les machines (niveau de liquide = avancement), les étapes du travail, puis les autres pages.
  import { onDestroy } from 'svelte';
  import { board, badges, machineLive, myMachine } from '../lib/store.js';
  import { ltr } from '../lib/fmt.js';
  import { localMachine } from '../lib/nexusStation.js';
  import { jobCode } from '../lib/stationStage.js';
  import { stationTab, stationPick, stationCounts, STATION_TABS } from '../lib/stationNav.js';
  import Icon from './Icon.svelte';
  export let view = 'work';
  export let pages = [];        // autres pages autorisées pour ce compte
  export let mini = false;
  let clock = Date.now(); const beat = setInterval(() => clock = Date.now(), 3000); onDestroy(() => clearInterval(beat));
  $: local = $board && localMachine();
  $: machines = ($board || []).filter(x => x.active).sort((a, b) => Number(b.id === local) - Number(a.id === local));
  $: selected = $myMachine;
  function info(x, now) {
    if (x.status === 'down' || x.status === 'maintenance') return { level: 0, text: x.status === 'down' ? 'عطل' : 'صيانة', bad: true };
    const v = machineLive(x, now);
    if (!['printing', 'paused'].includes(v.state)) return { level: 0, text: v.state === 'idle' ? 'جاهزة' : v.state === 'unlinked' ? 'غير مربوطة' : 'لا توجد قراءة', off: v.state !== 'idle' };
    const p = v.progress == null ? null : Math.min(100, Math.max(0, +v.progress)), code = jobCode(v.job_name);
    return { level: p ?? 0, text: [code ? 'MD ' + code : 'تطبع', p == null ? '' : ltr(Math.round(p) + '%')].filter(Boolean).join(' · '), rtl: !code, live: true };
  }
  const open = tab => { stationTab.set(tab); if (location.hash !== '#work') location.hash = 'work'; };
  const choose = id => { stationPick.set(id); myMachine.set(id); open('work'); };
</script>

<nav class="sn" class:mini aria-label="قائمة المحطة">
  <div class="sn-g">الآلات</div>
  {#each machines as x (x.id)}{@const s = info(x, clock)}
    <button class="sn-m" class:on={x.id === selected} aria-pressed={x.id === selected} title={x.name} on:click={() => choose(x.id)}>
      <span class="tank" class:live={s.live} class:bad={s.bad}><i style="transform:translateY({100 - s.level}%)"></i></span>
      <span class="sn-t"><b dir="auto">{x.name}</b><small class:live={s.live} class:bad={s.bad} dir={s.live && !s.rtl ? 'ltr' : 'rtl'}>{s.text}</small></span>
    </button>
  {/each}
  <div class="sn-g">العمل</div>
  {#each STATION_TABS as [id, icon, label]}
    <button class="sn-i" class:on={view === 'work' && $stationTab === id} aria-current={view === 'work' && $stationTab === id ? 'page' : undefined} title={label} on:click={() => open(id)}>
      <Icon name={icon} size={19} stroke={1.7}/><span class="sn-l">{label}</span>{#if $stationCounts[id]}<span class="sn-c">{$stationCounts[id]}</span>{/if}
    </button>
  {/each}
  {#if pages.length}<div class="sn-g">البرنامج</div>
    {#each pages as p}<a class="sn-i" class:on={view === p.id} href="#{p.id}" aria-current={view === p.id ? 'page' : undefined} title={p.t}><Icon name={p.icon} size={19} stroke={1.7}/><span class="sn-l">{p.t}</span>{#if $badges[p.id]}<span class="sn-c">{$badges[p.id]}</span>{/if}</a>{/each}
  {/if}
</nav>

<style>
  .sn { display: flex; flex-direction: column; gap: 2px; }
  .sn-g { padding: 14px 10px 6px; font-size: 12.5px; color: var(--muted); } .sn-g:first-child { padding-top: 2px; }
  .sn-m, .sn-i { display: flex; align-items: center; gap: 12px; width: 100%; padding: 0 10px; color: #C3D1C9; text-align: start; transition: background .15s; }
  .sn-m { min-height: 52px; border-radius: 14px; } .sn-i { min-height: 40px; border-radius: 12px; }
  .sn-m:hover, .sn-i:hover { background: #ffffff0a; }
  .sn-m.on { background: #1F2D25; box-shadow: inset 0 1px 0 #ffffff14; color: var(--text); }
  .sn-i.on { background: #2FA46338; color: var(--text); font-weight: 600; } .sn-i.on :global(svg) { color: var(--accent2); }
  .sn-t { min-width: 0; line-height: 1.35; } .sn-t b { display: block; font-weight: 600; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sn-t small { display: block; font-size: 12.5px; color: var(--muted); text-align: right; } .sn-t small.live { color: var(--accent3); } .sn-t small.bad { color: #FF9C9C; }
  .sn-l { flex: 1; } .sn-c { font-variant-numeric: tabular-nums; color: var(--accent3); font-weight: 600; }
  .tank { position: relative; flex: none; width: 34px; height: 34px; border-radius: 50%; overflow: hidden; background: var(--bg); box-shadow: 0 0 0 1px #3B5446; }
  .tank i { position: absolute; inset: 0; background: linear-gradient(#5CC98A 0 1.5px, #2FA463 1.5px); transition: transform 1s cubic-bezier(.3,.8,.3,1); }
  .tank.live { box-shadow: 0 0 0 1px var(--accent2); } .tank.bad { box-shadow: 0 0 0 1px var(--red); }
  .mini .sn-t, .mini .sn-l, .mini .sn-g { display: none; } .mini .sn-m, .mini .sn-i { justify-content: center; padding: 0; position: relative; }
  .mini .sn-c { position: absolute; top: 2px; inset-inline-end: 4px; font-size: 11px; }
  @media (max-height: 960px) { .sn-m { min-height: 46px; } .sn-i { min-height: 34px; } .sn-g { padding: 8px 10px 3px; } .tank { width: 30px; height: 30px; } }
  @media (prefers-reduced-motion: reduce) { .tank i { transition: none; } }
</style>
