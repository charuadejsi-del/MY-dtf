<script>
  // Menu latéral du site admin (ordinateur) : une machine DTF. Réservoirs = sections, film imprimé = pages de la section.
  import { createEventDispatcher, onDestroy, onMount } from 'svelte';
  import { badges, board, machineLive, me, ordersTick, settings, shift, staff } from '../lib/store.js';
  import { ROLE, time, dur, minsSince } from '../lib/fmt.js';
  import { q, sb, viewRpc, rpc } from '../lib/sb.js';
  import { jobCode } from '../lib/stationStage.js';
  import { primaryRolls } from '../lib/purchaseCatalog.js';
  import { algeriaDay } from '../lib/chronosPersonnel.js';
  import { activeChronosRoster, daySummary } from '../lib/chronosView.js';
  import { sectionsFor, sectionOf, sectionCount, liquidDrop, liveLine, pageLine, todoList, remember, lastPages, machineScale } from '../lib/machineNav.js';
  import Icon from './Icon.svelte';
  import plate from '../assets/nav/plate.webp'; import base from '../assets/nav/base.webp'; import tank from '../assets/nav/tank.webp'; import head from '../assets/nav/head.webp'; import logo from '../assets/nav/logo.webp';
  export let nav = [], view = '', mini = false;
  const dispatch = createEventDispatcher(), WAVE = 'M0 5Q15 9 30 5T60 5T90 5T120 5T150 5T180 5';

  let winH = typeof innerHeight === 'number' ? innerHeight : 900, now = Date.now(), alive = true;
  $: sections = sectionsFor(nav); $: scale = machineScale(winH); $: H = winH / scale;
  $: F = H - 216 - ($shift?.since ? 54 : 0); $: rowH = H < 720 ? 44 : 50;

  // --- Section affichée : celle de la page ouverte, ou celle survolée
  let shown = 0, from = null, run = 0, near = false, timer = 0, current = '';
  const move = i => { if (i === shown || !sections[i]) return; from = shown; shown = i; run++; void readSection(sections[i].id); };
  $: if (sections.length && view !== current) { const first = !current; current = view; near = false; if (first) { shown = sectionOf(sections, view); void readSection(sections[shown].id); } else move(sectionOf(sections, view)); keep(view); }
  $: if (shown >= sections.length) { shown = 0; from = null; }
  const show = i => { clearTimeout(timer); near = true; move(i); };
  const peek = (e, i) => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); timer = setTimeout(() => show(i), 160); };
  function leave() { clearTimeout(timer); if (!near) return; near = false; move(sectionOf(sections, view)); }
  const blurred = e => { if (near && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) leave(); };
  const toggle = () => { near = false; dispatch('toggle'); };
  $: w = sections[shown] || sections[0]; $: out = !mini || near; $: par = run % 2; $: y = 42 + 76 * shown;

  // --- Dernières pages ouvertes (ce navigateur seulement)
  let last = []; try { last = JSON.parse(localStorage.getItem('mydtf.last') || '[]'); if (!Array.isArray(last)) last = []; } catch (_) { last = []; }
  function keep(page) { if (!page) return; last = remember(last, page); try { localStorage.setItem('mydtf.last', JSON.stringify(last)); } catch (_) {} }

  // --- Chiffres vivants : ceux déjà lus par le site, plus quelques lectures légères et espacées
  let pickup = null, parcels = null, box = null, film = null, present = null;
  const reads = new Map();
  async function once(key, every, fn) { if (document.hidden || Date.now() - (reads.get(key) || 0) < every) return; reads.set(key, Date.now()); try { await fn(); } catch (_) { /* La dernière valeur connue reste affichée. */ } }
  const count = async query => { const r = await query; if (r.error) throw r.error; return r.count || 0; };
  const head0 = () => sb.from('dtf_orders').select('id', { count: 'exact', head: true });
  $: boss = ['admin', 'manager'].includes($me?.role);
  const readShip = () => boss && once('ship', 60000, async () => {
    const [a, b, c] = await Promise.all([count(head0().eq('status', 'ready_pickup')), count(head0().eq('status', 'shipped').eq('carrier', 'Yalidine')), rpc('dtf_box_pending')]);
    if (alive) { pickup = a; parcels = b; box = c.length; }
  });
  function readSection(id) {
    if (!boss) return;
    if (id === 'ship') return readShip();
    if (id === 'money') return once('film', 300000, async () => { const rolls = await q(sb.from('dtf_rolls').select('remaining_m').eq('material_code', primaryRolls.dtf).neq('status', 'finished')); if (alive) film = rolls.reduce((n, r) => n + (+r.remaining_m || 0), 0); });
    if (id === 'team' && $me?.role === 'admin') return once('team', 120000, async () => { const d = await q(sb.rpc('chronos_dashboard', { p_day: algeriaDay() })); if (alive) present = daySummary($staff.length ? activeChronosRoster(d.roster, $staff) : d.roster || []).present; });
  }
  $: if (boss) { $ordersTick; void readShip(); }
  const beat = setInterval(() => { now = Date.now(); }, 5000);
  onMount(() => { const back = () => { if (!document.hidden) { now = Date.now(); void readShip(); if (w) void readSection(w.id); } }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); });
  onDestroy(() => { alive = false; clearInterval(beat); clearTimeout(timer); });

  $: machines = $board ? $board.filter(x => x.active !== false) : null;
  $: jobs = machines ? machines.map(x => machineLive(x, now)).filter(v => v.state === 'printing' && !v.preparing).map(v => ({ code: jobCode(v.job_name), pct: v.progress == null ? null : Math.min(100, Math.max(0, +v.progress)) })) : null;
  $: down = machines ? machines.filter(x => x.status === 'down').length : 0;
  $: counts = { ...$badges, ...(box == null ? {} : { box }) };
  $: data = { counts, jobs, down, pickup, parcels, film, present, open: $settings ? $settings.is_open !== false : null };
  $: progress = jobs?.find(x => x.code != null && x.pct != null)?.pct ?? jobs?.[0]?.pct ?? null;

  $: sheets = [[shown, false], ...(from == null || !sections[from] ? [] : [[from, true]])].map(([i, old]) => {
    const s = sections[i], bar = s.id === 'prod' && progress != null, todo = s.id === 'home' ? todoList(sections, counts) : null, room = Math.floor((F - 97 - (bar ? 18 : 0) - s.pages.length * (rowH + 2) - 34) / 44);
    return { key: old ? 'old' : 'new', old, s, bar, todo, live: liveLine(s.id, data), last: s.id === 'home' ? [] : lastPages(last, sections, view, i, room) };
  });
  $: names = ($me?.full_name || '').trim();
</script>
<svelte:window bind:innerHeight={winH}/>

{#if w}
<aside class="mn" aria-label="القائمة" style="height:{winH}px;width:{(mini ? 88 : 324) * scale}px;--c:{w.b}" on:pointerleave={leave} on:focusout={blurred}>
 <div class="mc" style="height:{H}px;width:{mini ? 88 : 324}px;transform:scale({scale})">
  <div class="drawer" class:shut={!out} class:float={mini}>
    <img class="plate" src={plate} alt=""/>
    <img class="rl {run ? 'r' + par : ''}" src={logo} alt="debieb Graphic"/><i class="shade" aria-hidden="true"></i>
    <div class="win" style="height:{F}px">
      <div class="strip {run ? 'f' + par : ''}" style="height:{F * 2}px" on:animationend|self={() => from = null}>
        {#each sheets as f (f.key)}
          <section style="top:{f.old ? F : 0}px;height:{F}px;--b:{f.s.b}" inert={f.old || undefined}>
            <h2>{f.s.t}</h2><p class="live">{f.live}</p>
            {#if f.bar}<div class="bar" role="progressbar" aria-label="تقدّم الطباعة" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress)}><i style="width:{progress}%"></i></div>{/if}
            <nav aria-label={f.s.t}>
              {#each f.s.pages as p (p.id)}{@const line = pageLine(p.id, data)}
                <a class="row" class:on={view === p.id} href="#{p.id}" aria-current={view === p.id ? 'page' : undefined} style="min-height:{rowH}px" on:click={() => { near = false; }}>
                  <Icon name={p.icon} size={20} stroke={2}/><span class="tx"><b>{p.t}</b>{#if line}<small>{line}</small>{/if}</span>{#if counts[p.id]}<em>{counts[p.id]}</em>{/if}
                </a>
              {/each}
            </nav>
            {#if f.todo?.length}<h3 class="hot">ينتظرك الآن</h3>{#each f.todo as t (t.id)}<a class="row todo" href="#{t.id}" style="--b:{sections[t.s].b}"><strong>{t.n}</strong><span>{t.t}</span></a>{/each}
            {:else if f.todo}<h3 class="calm">لا شيء ينتظرك الآن</h3>{/if}
            {#if f.last.length}<h3 class="end">آخر ما فتحته</h3>{#each f.last as l (l.id)}<a class="row lst" href="#{l.id}" style="--b:{l.b}"><Icon name={l.icon} size={19} stroke={2}/><span>{l.t}</span></a>{/each}{/if}
          </section>
        {/each}
      </div>
      <i class="glow" aria-hidden="true"></i>
    </div>
    <i class="rail" aria-hidden="true"></i>
    <div class="hd {run ? 'h' + par : ''}" aria-hidden="true"><img src={head} alt=""/><i></i></div>
    {#if $shift?.since}<div class="shift"><span>بصمة <b>{time($shift.since)}</b><small>{dur(minsSince($shift.since))}</small></span><button type="button" on:click={() => dispatch('clockout')}>إغلاق العمل</button></div>{/if}
    <img class="base" src={base} alt=""/>
    <div class="desk0"><span class="who"><b title={names}>{names}</b><small>{ROLE[$me?.role] || ''}</small></span>
      <button type="button" class="rb" aria-label={mini ? 'تثبيت القائمة' : 'طيّ القائمة'} title={mini ? 'تثبيت القائمة' : 'طيّ القائمة'} on:click={toggle}><Icon name={mini ? 'dock' : 'undock'} size={20}/></button>
      <button type="button" class="rb" aria-label="الخروج من الحساب" title="الخروج من الحساب" on:click={() => dispatch('logout')}><Icon name="logout" size={20}/></button></div>
  </div>

  <div class="rack">
    <img class="plate" src={plate} alt=""/><img class="base" src={base} alt=""/>
    <svg class="tube" width="30" height="560" viewBox="0 0 30 560" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M8.5 26V516" stroke="#BEE1CB47" stroke-width="6"/><path d="M7 26V516" stroke="#ffffff59"/>
      <path class={run ? 't' + par : ''} d="M20 {y}H8.5V122H0" pathLength="1" stroke={w.b} stroke-width="6" stroke-dasharray="1 2"/>
      {#key run}<path class="flow" d="M20 {y}H8.5V122H0" stroke="#fff" stroke-opacity=".75" stroke-width="2.4" stroke-dasharray="4 20"/>{/key}
    </svg>
    <nav aria-label="الأقسام">
      {#each sections as s, i (s.id)}{@const n = sectionCount(s, counts)}{@const on = i === shown}
        <button type="button" class="tk" class:on style="top:{13 + 76 * i}px;--b:{s.b}" aria-pressed={on} aria-label="{s.t}{n ? '، ' + n : ''}" on:click={() => show(i)} on:pointerenter={e => peek(e, i)}>
          <span class="well"><span class="liq" class:moving={on || n} style="transform:translateY({liquidDrop(n, on)}px)">
            <svg class="w2" width="180" height="60" viewBox="0 0 180 60" aria-hidden="true"><path d="M0 5Q15 0 30 5T60 5T90 5T120 5T150 5T180 5V60H0Z" fill={s.b} fill-opacity=".55"/></svg>
            <svg class="w1" width="180" height="60" viewBox="0 0 180 60" aria-hidden="true"><path d="{WAVE}V60H0Z" fill={s.k}/><path d={WAVE} fill="none" stroke={s.b} stroke-width="2.2"/></svg></span></span>
          <img src={tank} alt=""/><span class="ti"><Icon name={s.icon} size={25} stroke={2}/></span><span class="tt">{s.t}</span>{#if n}<em>{n}</em>{/if}
        </button>
      {/each}
    </nav>
    <a class="lg" href="#account" aria-label="حسابي" title="حسابي"><img src={logo} alt=""/></a>
  </div>
 </div>
</aside>
{/if}

<style>
  @font-face { font-family: 'Alexandria Nav'; font-weight: 100 900; font-display: swap; src: url('../assets/alexandria-arabic.woff2') format('woff2'); unicode-range: U+600-6FF, U+750-77F, U+8A0-8FF, U+FB50-FDFF, U+FE70-FEFF; }
  @font-face { font-family: 'Alexandria Nav'; font-weight: 100 900; font-display: swap; src: url('../assets/alexandria-latin.woff2') format('woff2'); unicode-range: U+20-7E, U+A0-FF, U+2000-206F, U+20AC; }
  .mn { position: sticky; top: 0; z-index: 60; flex: none; color: #F4FAF6; font-family: 'Alexandria Nav', var(--font); font-size: 15px; line-height: 1.4; transition: width .45s cubic-bezier(.3,.9,.3,1); }
  .mc { position: absolute; top: 0; right: 0; transform-origin: 100% 0; }
  .mn a, .mn button { color: inherit; font-family: inherit; text-decoration: none; -webkit-tap-highlight-color: transparent; } .mn button { cursor: pointer; }
  .mn a:focus-visible, .mn button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  .plate { position: absolute; left: 0; top: 0; width: 324px; height: 1100px; max-width: none; } .base { position: absolute; left: 0; bottom: 0; width: 324px; height: 84px; max-width: none; }
  .drawer { position: absolute; top: 0; bottom: 0; right: 88px; width: 236px; overflow: hidden; background: #0B1A11; box-shadow: -10px 0 30px #00000073; transition: transform .45s cubic-bezier(.2,.9,.25,1), visibility .45s; }
  .drawer.float { box-shadow: -30px 0 60px #000000b3; } .drawer.shut { transform: translateX(236px); visibility: hidden; box-shadow: none; }
  .rl { position: absolute; left: 87px; top: 15px; width: 62px; height: 62px; } .shade { position: absolute; left: 16px; top: 6px; width: 204px; height: 80px; background: linear-gradient(#000e068c, #ffffff24 24%, #fff0 42%, #000e061a 60%, #000e069e); }
  .win { position: absolute; left: 15px; top: 138px; width: 206px; overflow: hidden; }
  .strip { position: absolute; left: 0; top: 0; width: 206px; --m1: #ffffff57; --m2: #ffffff33;
    background: repeating-linear-gradient(var(--m1) 0 1px, transparent 1px 50px) 0 0 / 9px 100% no-repeat, repeating-linear-gradient(var(--m2) 0 1px, transparent 1px 10px) 0 0 / 5px 100% no-repeat, repeating-linear-gradient(var(--m1) 0 1px, transparent 1px 50px) 100% 0 / 9px 100% no-repeat, repeating-linear-gradient(var(--m2) 0 1px, transparent 1px 10px) 100% 0 / 5px 100% no-repeat; }
  section { position: absolute; left: 0; width: 206px; padding: 17px 9px 8px; display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; } section::-webkit-scrollbar { display: none; }
  h2 { margin: 0 7px; font-size: 29px; font-weight: 800; line-height: 1.25; } .live { margin: 1px 7px 0; min-height: 20px; font-size: 13.5px; font-weight: 600; color: var(--b); white-space: nowrap; }
  .bar { flex: none; height: 10px; margin: 8px 7px 0; border-radius: 5px; background: #00000080; box-shadow: inset 0 1px 2px #00000099, 0 1px 0 #ffffff24; overflow: hidden; } .bar i { display: block; height: 10px; border-radius: 5px; background: linear-gradient(#ffffffa6, #fff0 45%), var(--b); transition: width 1s linear; }
  section nav { margin-top: 10px; display: flex; flex-direction: column; gap: 2px; }
  .row { flex: none; display: flex; align-items: center; gap: 8px; width: 100%; padding: 0 8px; border-radius: 15px; transition: background .15s, transform .35s cubic-bezier(.3,1.7,.5,1); } .row :global(svg) { flex: none; color: var(--b); }
  .row:hover { background: #ffffff1f; } .row:active { transform: scale(.96); }
  .tx { flex: 1; min-width: 0; line-height: 1.3; } .tx b { display: block; font-size: 14.5px; font-weight: 700; white-space: nowrap; } .tx small { display: block; font-size: 12.5px; font-weight: 500; white-space: nowrap; color: #C6D8CC; }
  em { flex: none; min-width: 24px; height: 24px; padding: 0 6px; display: grid; place-items: center; border-radius: 12px; background: #fff; color: #04140B; font-size: 14px; font-style: normal; font-weight: 800; box-shadow: 0 2px 6px #0006; }
  .mn .row.on { color: #04140B; background: linear-gradient(#ffffff9e, #fff0 42%), var(--b); box-shadow: 0 0 0 3px #fff, 0 8px 18px #00000080; } .row.on :global(svg) { color: #04140B; } .row.on small { color: #123322; }
  h3 { margin: 14px 8px 4px; font-size: 14px; font-weight: 700; color: var(--b); } h3.calm { font-weight: 500; color: #C6D8CC; } h3.end { margin: auto 8px 2px; padding-top: 8px; font-size: 13.5px; font-weight: 600; color: #C6D8CC; }
  .todo, .lst { min-height: 44px; gap: 12px; padding: 0 10px; border-radius: 14px; font-size: 14.5px; font-weight: 600; } .lst { gap: 10px; } .todo strong { min-width: 20px; text-align: center; font-size: 25px; font-weight: 800; color: var(--b); }
  .glow { position: absolute; left: 0; top: 0; width: 206px; height: 74px; pointer-events: none; opacity: .34; background: linear-gradient(var(--c), transparent); }
  .rail { position: absolute; left: 6px; right: 0; top: 120px; height: 5px; border-radius: 3px; background: linear-gradient(#ffffffb3, #fff0 50%), var(--c); box-shadow: 0 0 10px var(--c); }
  .hd { position: absolute; left: 146px; top: 95px; width: 76px; height: 57px; filter: drop-shadow(0 6px 8px #0009); } .hd img { width: 76px; height: 57px; display: block; max-width: none; } .hd i { position: absolute; left: 12px; top: 37px; width: 52px; height: 5px; border-radius: 2px; background: linear-gradient(#fff, var(--c) 70%); box-shadow: 0 0 10px var(--c), 0 14px 22px var(--c); }
  .shift { position: absolute; left: 15px; bottom: 82px; width: 206px; height: 50px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; font-size: 13px; } .shift small { display: block; font-size: 12.5px; color: #B9CFC0; } .shift button { height: 40px; padding: 0 12px; border-radius: 20px; background: #B3261E; font-size: 13px; font-weight: 700; }
  .desk0 { position: absolute; left: 0; bottom: 0; width: 230px; height: 70px; padding: 0 16px 0 10px; display: flex; align-items: center; gap: 2px; }
  .who { flex: 1; min-width: 0; line-height: 1.35; } .who b { display: block; font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .who small { font-size: 12.5px; color: #B9CFC0; }
  .rb { width: 44px; height: 44px; flex: none; display: grid; place-items: center; border-radius: 22px; color: #DCE9E0; transition: background .15s; } .rb:hover { background: #ffffff1f; }
  .rack { position: absolute; top: 0; bottom: 0; right: 0; width: 88px; overflow: hidden; background: #0B1A11; box-shadow: -8px 0 18px #00000073; } .rack .plate, .rack .base { left: -236px; } .rack .base { -webkit-mask: linear-gradient(transparent, #000 22%); mask: linear-gradient(transparent, #000 22%); }
  .tube { position: absolute; left: 0; top: 0; }
  .tk { position: absolute; left: 14px; width: 74px; height: 76px; transition: transform .4s cubic-bezier(.3,1.8,.5,1); } .tk:hover { transform: scale(1.05); } .tk:active { transform: scale(.94); }
  .tk > img { position: absolute; left: 1px; top: 0; width: 72px; height: 58px; opacity: .92; max-width: none; }
  .well { position: absolute; left: 7px; top: 6px; width: 60px; height: 46px; overflow: hidden; border-radius: 15px; background: #00080499; transition: box-shadow .3s; } .tk.on .well { box-shadow: 0 0 0 2px var(--b), 0 0 22px var(--b); }
  .liq { position: absolute; left: 0; top: 0; width: 60px; height: 46px; transition: transform .9s cubic-bezier(.3,1.4,.45,1); } .liq svg { position: absolute; left: 0; top: 0; max-width: none; } .liq .w2 { top: -3px; }
  .moving .w1 { animation: kw 3.6s linear infinite; } .moving .w2 { animation: kw 5.2s linear infinite reverse; } @keyframes kw { to { transform: translateX(-60px); } }
  .ti { position: absolute; left: 24.5px; top: 16.5px; display: block; line-height: 0; filter: drop-shadow(0 1px 2px #000000bf); } .tt { position: absolute; left: 0; right: 0; top: 55px; text-align: center; font-size: 13px; font-weight: 700; line-height: 1.3; color: #DCE9E0; text-shadow: 0 1px 2px #0009; } .tk.on .tt { color: var(--b); }
  .tk em { position: absolute; top: 0; right: 1px; min-width: 21px; height: 21px; padding: 0 5px; border-radius: 11px; font-size: 12.5px; }
  .lg { position: absolute; left: 19px; bottom: 15px; width: 54px; height: 54px; border-radius: 27px; transition: transform .4s cubic-bezier(.3,1.8,.5,1); } .lg:hover { transform: scale(1.05); } .lg img { width: 54px; height: 54px; display: block; }
  .f0 { animation: f0 .95s cubic-bezier(.35,.05,.2,1); } .f1 { animation: f1 .95s cubic-bezier(.35,.05,.2,1); } @keyframes f0 { from { transform: translateY(-50%); } } @keyframes f1 { from { transform: translateY(-50%); } }
  .h0 { animation: h0 .95s ease-in-out; } .h1 { animation: h1 .95s ease-in-out; } @keyframes h0 { 20%, 60% { transform: translateX(-128px); } 40%, 80% { transform: none; } } @keyframes h1 { 20%, 60% { transform: translateX(-128px); } 40%, 80% { transform: none; } }
  .r0 { animation: r0 .475s linear 2; } .r1 { animation: r1 .475s linear 2; } @keyframes r0 { 49% { transform: translateY(38px) scaleY(.05); } 50% { transform: translateY(-38px) scaleY(.05); } } @keyframes r1 { 49% { transform: translateY(38px) scaleY(.05); } 50% { transform: translateY(-38px) scaleY(.05); } }
  .t0 { animation: t0 .5s ease-out; } .t1 { animation: t1 .5s ease-out; } @keyframes t0 { from { stroke-dashoffset: 1; } } @keyframes t1 { from { stroke-dashoffset: 1; } }
  .flow { animation: flow 1.1s linear 4; } @keyframes flow { to { stroke-dashoffset: -24; } }
  @media (max-width: 900px), (pointer: coarse) and (max-width: 1100px) { .mn { display: none; } }
</style>
