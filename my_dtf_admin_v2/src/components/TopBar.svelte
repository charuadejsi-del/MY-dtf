<script>
  // Barre du site admin (ordinateur) : pages épinglées, machine en cours, alertes, compte ; « toutes les pages » dans un seul panneau.
  import { createEventDispatcher, onDestroy, onMount, tick } from 'svelte';
  import { badges, board, machineLive, me, ordersTick, settings, shift, staff } from '../lib/store.js';
  import { ROLE, time, dur, minsSince } from '../lib/fmt.js';
  import { q, sb, rpc } from '../lib/sb.js';
  import { jobCode } from '../lib/stationStage.js';
  import { primaryRolls } from '../lib/purchaseCatalog.js';
  import { algeriaDay } from '../lib/chronosPersonnel.js';
  import { activeChronosRoster, daySummary } from '../lib/chronosView.js';
  import { MAX_PINS, sectionsFor, pagesOf, liveLine, todoList, cleanPins, togglePin, barTabs, pageMatches, tabWidth } from '../lib/topBar.js';
  import Icon from './Icon.svelte';
  import OpenToggle from './OpenToggle.svelte';
  import logo from '../assets/nav/logo.webp'; import home from '../assets/nav/home.webp'; import prod from '../assets/nav/prod.webp'; import ship from '../assets/nav/ship.webp'; import clients from '../assets/nav/clients.webp'; import money from '../assets/nav/money.webp'; import team from '../assets/nav/team.webp'; import sys from '../assets/nav/sys.webp';
  export let nav = [], view = '', companies = false, spin = false;
  /** Pages visibles dans la barre, dans l'ordre : le clavier (Alt+1…) suit ce que l'on voit. */
  export let tabs = [];
  const dispatch = createEventDispatcher(), IMG = { home, prod, ship, clients, money, team, sys };

  let winW = typeof innerWidth === 'number' ? innerWidth : 1440, now = Date.now(), alive = true;
  let open = false, edit = false, find = '', pop = '', input, menuBtn, back = false;
  $: sections = sectionsFor(nav);

  // --- Pages épinglées, par compte, dans ce navigateur
  let pins = [], pinKey = '';
  $: if (sections.length && $me?.id && pinKey !== 'mydtf.pins.' + $me.id) { pinKey = 'mydtf.pins.' + $me.id; let saved = null; try { saved = JSON.parse(localStorage.getItem(pinKey)); } catch (_) { /* choix illisible : pages par défaut */ } pins = cleanPins(saved, sections); }
  function pin(id) { pins = togglePin(pins, id); try { localStorage.setItem(pinKey, JSON.stringify(pins)); } catch (_) { /* reste valable jusqu'à la fermeture */ } }
  $: tabs = barTabs(pins, view, sections); $: tabW = tabWidth(winW, tabs.length);
  let spot = 0;
  $: { const next = Math.max(0, tabs.findIndex(t => t.id === view)); if (next !== spot) { back = next < spot; spot = next; } }

  async function toggle() { pop = ''; edit = false; find = ''; open = !open; if (open) { void readAll(); await tick(); input?.focus({ preventScroll: true }); } }
  function close(focus) { if (!open && !pop) return; open = false; edit = false; find = ''; pop = ''; if (focus) menuBtn?.focus({ preventScroll: true }); }
  $: if (view) close(false);   // une page s'ouvre : le panneau se ferme
  function key(e) { if (e.key === 'Escape' && (open || pop)) { e.preventDefault(); close(true); } }
  function enter(e) { if (e.key !== 'Enter' || !find.trim() || edit) return; const hit = pagesOf(sections).find(p => pageMatches(p, find)); if (hit) { e.preventDefault(); location.hash = hit.id; close(false); } }
  const popup = name => { open = false; pop = pop === name ? '' : name; };
  const act = name => { pop = ''; dispatch(name); };
  const outside = e => { if (pop && !e.target.closest?.('.tb-pop, .tb-side')) pop = ''; };

  // --- Chiffres vivants : ceux déjà lus par le site, plus quelques lectures légères et espacées
  let pickup = null, box = null, film = null, present = null;
  const reads = new Map();
  async function once(name, every, fn) { if (document.hidden || Date.now() - (reads.get(name) || 0) < every) return; reads.set(name, Date.now()); try { await fn(); } catch (_) { /* La dernière valeur connue reste affichée. */ } }
  $: boss = ['admin', 'manager'].includes($me?.role);
  const readBox = () => boss && once('box', 60000, async () => { const list = await rpc('dtf_box_pending'); if (alive) box = list.length; });
  function readAll() {
    if (!boss) return;
    void readBox();
    void once('pickup', 60000, async () => { const r = await sb.from('dtf_orders').select('id', { count: 'exact', head: true }).eq('status', 'ready_pickup'); if (r.error) throw r.error; if (alive) pickup = r.count || 0; });
    void once('film', 300000, async () => { const rolls = await q(sb.from('dtf_rolls').select('remaining_m').eq('material_code', primaryRolls.dtf).neq('status', 'finished')); if (alive) film = rolls.reduce((n, r) => n + (+r.remaining_m || 0), 0); });
    if ($me?.role === 'admin') void once('team', 120000, async () => { const d = await q(sb.rpc('chronos_dashboard', { p_day: algeriaDay() })); if (alive) present = daySummary($staff.length ? activeChronosRoster(d.roster, $staff) : d.roster || []).present; });
  }
  $: if (boss) { $ordersTick; void readBox(); }
  const beat = setInterval(() => { now = Date.now(); }, 5000);
  onMount(() => { const seen = () => { if (!document.hidden) { now = Date.now(); void readBox(); if (open) readAll(); } }; document.addEventListener('visibilitychange', seen); return () => document.removeEventListener('visibilitychange', seen); });
  onDestroy(() => { alive = false; clearInterval(beat); });

  $: machines = $board ? $board.filter(x => x.active !== false) : null;
  $: jobs = machines ? machines.map(x => machineLive(x, now)).filter(v => v.state === 'printing' && !v.preparing).map(v => ({ code: jobCode(v.job_name), pct: v.progress == null ? null : Math.min(100, Math.max(0, +v.progress)) })) : null;
  $: down = machines ? machines.filter(x => x.status === 'down').length : 0;
  $: job = jobs?.find(x => x.code != null) || jobs?.[0] || null; $: pct = job?.pct == null ? null : Math.round(job.pct);
  $: counts = { ...$badges, ...(box == null ? {} : { box }) };
  $: data = { counts, jobs, down, pickup, film, present, open: $settings ? $settings.is_open !== false : null };
  $: todo = todoList(sections, counts); $: total = todo.reduce((n, t) => n + t.n, 0);
  $: canMachines = pagesOf(sections).some(p => p.id === 'machines');
  $: names = ($me?.full_name || '').trim(); $: initials = names.split(/\s+/).slice(0, 2).map(x => x[0] || '').join('') || '?';
</script>
<svelte:window bind:innerWidth={winW} on:keydown={key} on:pointerdown={outside}/>

<div class="tb-root">
  <i class="fade" aria-hidden="true"></i>
  {#if open}
    <button type="button" class="veil" aria-label="إغلاق" tabindex="-1" on:click={() => close(true)}></button>
    <section class="sheet glass" aria-label="كل الصفحات">
      <div class="row0">
        <label class="find"><Icon name="search" size={20} stroke={2}/><input bind:this={input} bind:value={find} on:keydown={enter} placeholder="اكتب اسم الصفحة" aria-label="ابحث عن صفحة" autocomplete="off"/></label>
        {#if edit}<p class="hint">{pins.length < MAX_PINS ? 'اضغط على الصفحات التي تريدها في الشريط' : 'الشريط ممتلئ، أزل صفحة لتضيف غيرها'} <span>({pins.length} من {MAX_PINS})</span></p>
        {:else if todo.length}<span class="cap">ينتظرك الآن</span>{#each todo as t (t.id)}<a class="need" href="#{t.id}" on:click={() => close(false)}><b>{t.n}</b>{t.t}</a>{/each}
        {:else if boss}<span class="cap">لا شيء ينتظرك الآن</span>{/if}
        <button type="button" class="pinb" class:on={edit} aria-pressed={edit} on:click={() => { edit = !edit; find = ''; }}><Icon name="star" size={18}/>{edit ? 'تم' : 'رتّب الشريط'}</button>
      </div>
      <div class="cards" class:few={sections.length < 4}>
        {#each sections as s, i (s.id)}{@const line = liveLine(s.id, data)}
          <article class:wide={s.wide && s.pages.length > 3} style="animation-delay:{40 + i * 28}ms">
            <img src={IMG[s.id]} alt="" class:dim={s.id === 'team'}/>
            <header><h2>{s.t}</h2><p>{line}</p>{#if s.id === 'prod' && pct != null && s.pages.length > 3}<div class="prog" role="progressbar" aria-label="تقدّم الطباعة" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}><i style="width:{pct}%"></i></div>{/if}</header>
            <nav aria-label={s.t}>
              {#each s.pages as p (p.id)}{@const off = find.trim() && !pageMatches(p, find)}
                {#if edit}{@const on = pins.includes(p.id)}
                  <button type="button" class="pgt" class:pinned={on} class:off aria-pressed={on} disabled={!on && pins.length >= MAX_PINS} on:click={() => pin(p.id)}><Icon name={p.icon} size={21} stroke={1.9}/><span>{p.t}</span><i class="star" class:on aria-hidden="true"><Icon name="star" size={20}/></i></button>
                {:else}
                  <a class="pgt" class:on={view === p.id} class:off class:hit={find.trim() && !off} href="#{p.id}" aria-current={view === p.id ? 'page' : undefined} on:click={() => close(false)}><Icon name={p.icon} size={21} stroke={1.9}/><span>{p.t}</span>{#if counts[p.id]}<em>{counts[p.id]}</em>{/if}</a>
                {/if}
              {/each}
            </nav>
          </article>
        {/each}
      </div>
    </section>
  {/if}

  <header class="bar0">
    <div class="start"><button type="button" class="menu glass" class:on={open} aria-expanded={open} aria-label="كل الصفحات" bind:this={menuBtn} on:click={toggle}><img src={logo} alt="debieb Graphic"/>{#if winW >= 1180}<span>كل الصفحات</span>{/if}<Icon name={open ? 'x' : 'grid'} size={21} stroke={2}/></button></div>
    <nav class="tabs glass" aria-label="صفحات الشريط">
      {#if tabs.some(t => t.id === view)}<i class="lens" class:back aria-hidden="true" style="right:{5 + spot * tabW}px;left:{5 + (tabs.length - 1 - spot) * tabW}px"></i>{/if}
      {#each tabs as t (t.id)}<a class:on={view === t.id} href="#{t.id}" title={t.t} aria-current={view === t.id ? 'page' : undefined} style="width:{tabW}px" on:click={() => close(false)}><Icon name={t.icon} size={22} stroke={1.9}/><span class:tight={tabW < 80}>{t.short}</span>{#if counts[t.id]}<em>{counts[t.id]}</em>{/if}</a>{/each}
    </nav>
    <div class="side0 tb-side">
      {#if job && canMachines}<a class="live glass" class:mini={winW < 1400} href="#machines" title={liveLine('prod', data)} aria-label={liveLine('prod', data)}>
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke-width="4" stroke-linecap="round" aria-hidden="true"><circle cx="16" cy="16" r="13" stroke="#ffffff2e"/><circle class:spin={pct == null} cx="16" cy="16" r="13" stroke="#3BE062" stroke-dasharray="{(pct ?? 25) * .8168} 82" transform="rotate(-90 16 16)"/></svg>
        {#if winW >= 1400}<b dir="ltr">{job.code != null ? 'MD ' + job.code : ''}{#if pct != null}<span>{pct}%</span>{/if}</b>{/if}</a>{/if}
      <button type="button" class="rd glass" aria-label="ابحث عن طلبية أو زبون" title="ابحث، افتح طلبية (Ctrl K)" on:click={() => { close(false); dispatch('search'); }}><Icon name="search" size={22} stroke={2}/></button>
      <button type="button" class="rd glass" aria-label={total ? 'التنبيهات، ' + total : 'التنبيهات'} aria-expanded={pop === 'bell'} on:click={() => popup('bell')}><Icon name="bell" size={22} stroke={2}/>{#if total}<i class="dot0"></i>{/if}</button>
      <button type="button" class="rd av" aria-label="حسابي، {names}" aria-expanded={pop === 'me'} on:click={() => popup('me')}>{initials}</button>
    </div>
  </header>

  {#if pop}
    <div class="tb-pop glass" role="group" aria-label={pop === 'me' ? 'الحساب' : 'التنبيهات'}>
      {#if pop === 'me'}
        <h2>{names}<small>{ROLE[$me?.role] || ''}</small></h2>
        <div class="shop"><OpenToggle/></div>
        {#if $shift?.since}<p class="shift">بصمة <b>{time($shift.since)}</b> <span>{dur(minsSince($shift.since))}</span></p><button type="button" class="line stop" on:click={() => act('clockout')}><Icon name="clock" size={21}/>إغلاق صلاحية العمل</button>{/if}
        <a class="line" href="#account" on:click={() => { pop = ''; }}><Icon name="key" size={21}/>حسابي</a>
        <button type="button" class="line" on:click={() => act('refresh')}><span class="turn" class:spin><Icon name="refresh" size={21}/></span>تحديث البيانات</button>
        {#if companies}<button type="button" class="line" on:click={() => act('company')}><Icon name="swap" size={21}/>الانتقال إلى AUTHENTIC</button>{/if}
        <button type="button" class="line out" on:click={() => act('logout')}><Icon name="logout" size={21}/>الخروج من الحساب</button>
      {:else}
        <h2>ينتظرك الآن</h2>
        {#each todo as t (t.id)}<a class="line" href="#{t.id}" on:click={() => { pop = ''; }}><Icon name={t.page.icon} size={21}/><span>{t.t}</span><b>{t.n}</b></a>{:else}<p class="none">لا يوجد شيء جديد</p>{/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  @font-face { font-family: 'Alexandria Nav'; font-weight: 100 900; font-display: swap; src: url('../assets/alexandria-arabic.woff2') format('woff2'); unicode-range: U+600-6FF, U+750-77F, U+8A0-8FF, U+FB50-FDFF, U+FE70-FEFF; }
  @font-face { font-family: 'Alexandria Nav'; font-weight: 100 900; font-display: swap; src: url('../assets/alexandria-latin.woff2') format('woff2'); unicode-range: U+20-7E, U+A0-FF, U+2000-206F, U+20AC; }
  .tb-root { position: fixed; z-index: 60; top: 0; left: 0; right: 0; height: 0; color: #F1F7F3; font-family: 'Alexandria Nav', var(--font); font-size: 15px; line-height: 1.4; }
  .tb-root a, .tb-root button { color: inherit; font-family: inherit; text-decoration: none; -webkit-tap-highlight-color: transparent; } .tb-root button { cursor: pointer; }
  .tb-root a:focus-visible, .tb-root button:focus-visible { outline: 2px solid #8CFFA6; outline-offset: 2px; }
  .glass { background: #0D20159E; -webkit-backdrop-filter: blur(22px) saturate(1.7); backdrop-filter: blur(22px) saturate(1.7); box-shadow: inset 1.5px 1.5px 1px -1px #ffffffb3, inset -1.5px -1.5px 1px -1px #ffffff66, inset 0 0 18px #ffffff12, 0 14px 36px #00000073; }
  .fade { position: absolute; left: 0; right: 0; top: 0; height: 92px; pointer-events: none; background: linear-gradient(#0A120D 20%, #0A120D00); }
  .bar0 { position: absolute; top: 12px; left: 24px; right: 24px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; pointer-events: none; } .bar0 > * > *, .tabs { pointer-events: auto; }
  .start { display: flex; } .menu { display: flex; align-items: center; gap: 12px; height: 64px; padding: 0 7px 0 20px; border-radius: 32px; transition: transform .35s cubic-bezier(.3,1.8,.5,1), background .25s; } .menu.on { background: #1F963ACC; } .menu img { width: 50px; height: 50px; } .menu span { font-size: 15.5px; font-weight: 700; white-space: nowrap; }
  .menu:active, .rd:active, .live:active { transform: scale(.94); }
  .tabs { position: relative; display: flex; height: 64px; padding: 0 5px; border-radius: 32px; }
  .tabs a { position: relative; height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: #C9DACF; transition: color .2s, transform .35s cubic-bezier(.3,1.8,.5,1); } .tabs a:hover, .tabs a.on { color: #fff; } .tabs a:active { transform: scale(.92); } .tabs a.on :global(svg) { color: #8CFFA6; }
  .tabs span { font-size: 13px; font-weight: 600; line-height: 1.2; white-space: nowrap; } .tabs span.tight { font-size: 12px; font-weight: 500; }
  .lens { position: absolute; top: 5px; bottom: 5px; border-radius: 27px; background: #ffffff26; box-shadow: inset 2px 2px 1px -1px #fffffff2, inset -2px -2px 1px -1px #ffffffa6, inset 0 -8px 16px -8px #ffffff59, 0 6px 16px #00000059; transition: right .5s cubic-bezier(.3,1.3,.4,1), left .24s cubic-bezier(.3,.8,.3,1); } .lens.back { transition: right .24s cubic-bezier(.3,.8,.3,1), left .5s cubic-bezier(.3,1.3,.4,1); }
  em { min-width: 24px; height: 24px; padding: 0 6px; display: grid; place-items: center; border-radius: 12px; background: #FFC93C; color: #241A00; font-size: 13.5px; font-style: normal; font-weight: 800; }
  .tabs em { position: absolute; top: 5px; right: 50%; margin-right: -29px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; font-size: 12px; }
  .side0 { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
  .live { display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 10px 0 18px; border-radius: 26px; transition: transform .35s cubic-bezier(.3,1.8,.5,1); } .live.mini { padding: 0 10px; } .live b { font-size: 14.5px; font-weight: 700; white-space: nowrap; } .live b span { margin-left: 6px; color: #8CFFA6; } .live circle { transition: stroke-dasharray 1s linear; } .live .spin { transform-box: fill-box; transform-origin: center; animation: turn 1.4s linear infinite; }
  .rd { position: relative; width: 52px; height: 52px; flex: none; display: grid; place-items: center; border-radius: 26px; transition: transform .35s cubic-bezier(.3,1.8,.5,1); } .av { background: linear-gradient(160deg, #2BC24A, #0A6A1B); box-shadow: inset 0 1px 0 #ffffff8c, 0 10px 24px #0006; font-size: 16px; font-weight: 700; }
  .dot0 { position: absolute; top: 11px; left: 12px; width: 11px; height: 11px; border-radius: 6px; background: #FFC93C; box-shadow: 0 0 0 2px #14281C; }
  .veil { position: fixed; inset: 0; background: #040A069E; cursor: default !important; animation: veil .25s; } @keyframes veil { from { opacity: 0; } }
  .sheet { position: absolute; top: 86px; left: 24px; right: 24px; max-width: 1560px; max-height: calc(100vh - 100px); margin: 0 auto; padding: 16px; border-radius: 32px; overflow: hidden auto; scrollbar-width: none; background: #0A1A11E6; animation: sheet .42s cubic-bezier(.2,.9,.25,1); } @keyframes sheet { from { clip-path: inset(0 0 92% 78% round 32px); opacity: .3; } to { clip-path: inset(0 0 0 0 round 32px); } }
  .row0 { display: flex; align-items: center; gap: 10px; min-height: 50px; margin-bottom: 14px; }
  .find { flex: 0 1 330px; min-width: 180px; margin: 0; display: flex; align-items: center; gap: 10px; height: 50px; padding: 0 18px; border-radius: 25px; background: #00000061; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1f; color: #9DF2B2; } .find:focus-within { outline: 2px solid #8CFFA6; } .find input { flex: 1; min-width: 0; width: 100%; height: 40px; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; color: #fff; font-family: inherit; font-size: 16px; font-weight: 500; outline: none; } .find input::placeholder { color: #B9CFC0; opacity: 1; }
  .cap { margin-inline-start: 8px; font-size: 14px; font-weight: 600; color: #B9CFC0; white-space: nowrap; } .hint { margin: 0 10px; font-size: 16px; font-weight: 600; } .hint span { color: #8CFFA6; }
  .need { flex: none; display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 14px; border-radius: 23px; background: #FFC93C21; font-size: 14px; font-weight: 600; white-space: nowrap; } .need b { font-size: 21px; font-weight: 800; color: #FFC93C; }
  .pinb { margin-inline-start: auto; flex: none; display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 18px; border-radius: 23px; background: #ffffff1a; font-size: 14px; font-weight: 700; white-space: nowrap; } .pinb.on { background: #1C8A33; }
  .cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; } .cards.few { grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
  article { position: relative; display: flex; flex-direction: column; overflow: hidden; padding: 14px; border-radius: 26px; background: linear-gradient(160deg, #1B3A28, #10241A); box-shadow: inset 1px 1px 0 #ffffff33; animation: card .5s cubic-bezier(.2,.9,.25,1) both; } article.wide { grid-column: span 2; } @keyframes card { from { opacity: .01; transform: translateY(22px) scale(.97); } }
  article > img { position: absolute; left: 0; top: 0; width: 165px; height: 114px; object-fit: cover; -webkit-mask: linear-gradient(90deg, #000 40%, transparent), linear-gradient(#000 45%, transparent); -webkit-mask-composite: source-in; mask: linear-gradient(90deg, #000 40%, transparent), linear-gradient(#000 45%, transparent); mask-composite: intersect; } article.wide > img { width: 250px; height: 172px; } .dim { filter: brightness(.6); }
  article header { position: relative; flex: none; height: 74px; padding: 0 6px; } h2 { margin: 0; font-size: 21px; font-weight: 800; line-height: 1.3; } header p { margin: 1px 0 0; font-size: 13.5px; font-weight: 500; color: #9DF2B2; }
  .prog { position: absolute; right: 200px; top: 12px; width: 190px; height: 14px; border-radius: 7px; background: #00000080; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff24; overflow: hidden; } .prog i { display: block; height: 14px; border-radius: 7px; background: linear-gradient(100deg, transparent 30%, #AAFFC399 50%, transparent 70%) 0 0 / 44px 100% #1FA83A; box-shadow: inset 0 2px 2px #ffffff73; transition: width 1s linear; animation: flow 2.2s linear infinite; } @keyframes flow { to { background-position: -44px 0; } }
  article nav { position: relative; flex: 1; display: grid; grid-auto-rows: 1fr; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; } article.wide nav { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pgt { position: relative; display: flex; align-items: center; gap: 9px; min-height: 60px; padding: 0 12px; border-radius: 17px; text-align: start; font-size: 14.5px; font-weight: 600; line-height: 1.25; background: #ffffff17; box-shadow: inset 0 1px 0 #ffffff24; transition: background .15s, transform .35s cubic-bezier(.3,1.7,.5,1), opacity .2s; } .pgt > :global(svg) { flex: none; color: #9DF2B2; } .pgt > span { flex: 1; min-width: 0; }
  .pgt:hover { background: #ffffff2b; transform: translateY(-2px); } .pgt:active { transform: scale(.97); } .tb-root .pgt.on { background: #F3FBF5; color: #062410; box-shadow: 0 8px 20px #00000059; } .pgt.on > :global(svg) { color: #0A7A1E; } .pgt.hit:not(.on) { background: #3BE0624D; } .pgt.off { opacity: .25; }
  .pgt.pinned { background: #3BE06242; } .pgt:disabled { opacity: .45; cursor: default; transform: none; } .star { flex: none; line-height: 0; color: #B9CFC0; } .star.on { color: #FFC93C; } .star.on :global(svg) { fill: #FFC93C; }
  .tb-pop { position: absolute; top: 84px; left: 24px; width: 290px; padding: 10px; border-radius: 26px; background: #0C1E14F2; animation: pop .22s cubic-bezier(.2,.9,.25,1); } @keyframes pop { from { opacity: 0; transform: translateY(-8px) scale(.96); } }
  .tb-pop h2 { margin: 6px 12px 8px; font-size: 16px; font-weight: 700; } .tb-pop h2 small { display: block; font-size: 13px; font-weight: 500; color: #B9CFC0; }
  .line { display: flex; align-items: center; gap: 12px; width: 100%; height: 48px; padding: 0 12px; border-radius: 17px; font-size: 15px; font-weight: 600; text-align: start; transition: background .15s; } .line:hover { background: #ffffff1f; } .line > :global(svg), .turn { flex: none; color: #9DF2B2; line-height: 0; } .line > span:not(.turn) { flex: 1; } .line b { font-size: 18px; color: #FFC93C; } .line.out > :global(svg), .line.stop > :global(svg) { color: #FFB4A8; }
  .turn.spin { animation: turn .7s; } @keyframes turn { to { rotate: 360deg; } }
  .shop { padding: 0 8px 8px; } .shop :global(.pop) { position: static; width: auto; margin-top: 10px; } .shift { margin: 0 12px 4px; font-size: 14px; color: #B9CFC0; } .shift b { color: #fff; } .none { margin: 0 12px 12px; color: #B9CFC0; }
  @media (max-height: 860px) { article header { height: 60px; } .pgt { min-height: 52px; } }
  @media (max-height: 720px) { .sheet { padding: 14px; } .row0 { margin-bottom: 10px; } .cards { gap: 10px; } article { padding: 12px; } article header { height: 48px; } .pgt { min-height: 46px; gap: 7px; padding: 0 9px; font-size: 13.5px; } }
  @media (max-width: 1240px) { .pgt em { position: absolute; top: 4px; left: 4px; min-width: 20px; height: 20px; padding: 0 5px; font-size: 12px; } .need:nth-of-type(n+4) { display: none; } .pgt { gap: 7px; padding: 0 9px; font-size: 13.5px; } .prog { width: 120px; } }
  @media (max-width: 1080px) { .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } .need:nth-of-type(n+2) { display: none; } }
  @media (max-width: 900px), (pointer: coarse) and (max-width: 1100px) { .tb-root { display: none; } }
  @media (min-width: 901px) { :global(body:has(.tb-root) .fusion-island) { top: 84px !important; } }
</style>
