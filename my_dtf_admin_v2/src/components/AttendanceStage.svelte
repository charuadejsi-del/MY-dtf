<script>
  // Présence du jour en tubes de verre (site admin, ordinateur). Lecture : chronos_dashboard. Corrections : les mêmes RPC auditées que le tiroir ChronosCorrect.
  import { createEventDispatcher, onDestroy, onMount } from 'svelte';
  import { rpc } from '../lib/sb.js';
  import { me } from '../lib/store.js';
  import { AttendanceScene } from '../lib/attendanceScene.js';
  import { daySessions, parts, worked, goldOf, stateAt, hasBad, normalReached, policyOn, dayPay, personOf, dinars, lastPunch, exitChoices, clampExit, parseClock, periodRows, isFriday, hhmm, dur, initials } from '../lib/attendanceDay.js';
  import { previewDay, addTimes, validReason, correctionError, algiersClock } from '../lib/chronosCorrect.js';
  import { anomalyLabel, pinKey, shiftDay, timelineHour } from '../lib/chronosView.js';
  import ring from '../assets/attendance/ring.webp';
  export let data = null, audit = null, roster = [], day = '', today = '', mode = 'day', periodDays = 7, loading = false, err = '', now = Date.now(), pick = null;
  const out = createEventDispatcher(), LS = 'mydtf.attendance';
  let root, canvas, scene, winW = innerWidth, winH = innerHeight, saved = {}; try { saved = JSON.parse(localStorage.getItem(LS)) || {}; } catch (_) { /* réglages par défaut */ }
  let view = saved.view === 'line' ? 'line' : 'tank', unit = saved.unit === 'da' ? 'da' : 'h';
  const keep = () => { try { localStorage.setItem(LS, JSON.stringify({ view, unit })); } catch (_) { /* valable jusqu'à la fermeture */ } };
  // Fond de page : canvas créé hors du gabarit (Svelte ne doit pas suivre un nœud déplacé), derrière tout le contenu.
  function backdrop() { const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); c.style.cssText = 'position:fixed;inset:0;z-index:-1;width:100vw;height:100vh;pointer-events:none'; (document.querySelector('.shell') || document.body).append(c); return c; }

  // --- Modèle du jour
  let directory = null, policyInfo = null;
  onMount(async () => { canvas = backdrop(); scene = new AttendanceScene(canvas, root, snapshot); const [d, p] = await Promise.allSettled([rpc('chronos_personnel_directory'), rpc('chronos_smart_policy_get')]); if (d.status === 'fulfilled') directory = d.value || []; if (p.status === 'fulfilled') policyInfo = p.value; });
  onDestroy(() => { scene?.destroy(); canvas?.remove(); clearInterval(timer); });
  $: shown = data?.day || day; $: live = shown === today; $: end = live ? Math.min(24, Math.max(0.02, timelineHour(now, shown))) : 24;
  $: policy = policyOn(policyInfo, shown); $: opt = { normal: (policy?.normal_minutes || 480) / 60, friday: isFriday(shown) };
  $: notes = (data?.anomalies || []).reduce((m, a) => { if (a.severity === 'review') (m[pinKey(a)] ||= []).push(a); return m; }, {});
  const RANK = { in: 0, bad: 1, out: 2, none: 3 };
  $: people = (roster || []).map(p => { const ses = daySessions(p, shown, now, today), who = personOf(directory, p), bad = hasBad(ses, 24), rate = who?.rates ? [...who.rates].filter(r => r.effective <= shown).sort((a, b) => (a.effective < b.effective ? 1 : -1))[0]?.rate ?? null : null; return { key: pinKey(p), p, name: p.name || '#' + p.pin, ses, who, rate, bad, warn: !bad && Number(p.anomalies || 0) > 0, rank: RANK[stateAt(ses, end)] }; }).sort((a, b) => a.rank - b.rank || (a.ses[0]?.a ?? 99) - (b.ses[0]?.a ?? 99) || a.name.localeCompare(b.name, 'ar'));
  $: max = Math.max(12, ...people.map(p => Math.ceil(worked(parts(p.ses, end, opt)))));

  // --- Heure affichée : maintenant, ou l'heure choisie dans le tuyau du jour
  let at = null, playing = false, timer = 0, drag = false;
  $: t = at == null ? end : Math.min(at, end); $: isNow = t >= end - 1e-6;
  function setT(h) { stop(); h = Math.max(0, Math.min(end, Math.round(h * 60) / 60)); if (scene && Math.floor(h * 4) !== Math.floor(t * 4)) scene.flash = .3; at = end - h < .12 ? null : h; if (at != null) { form = ''; } }
  function stop() { clearInterval(timer); playing = false; }
  function play() {
    if (playing) return stop();
    const first = Math.min(...people.flatMap(p => p.ses.map(s => s.a)), end); sel = ''; form = ''; if (isNow) at = Math.max(0, first - .1); const step = Math.max(.02, (end - first) / 170); playing = true; clearInterval(timer);
    timer = setInterval(() => { const n = (at ?? end) + step; if (scene && lastPunch(people, n)?.h !== lastPunch(people, n - step)?.h) scene.flash = .3; if (n >= end) { at = null; stop(); } else at = n; }, 70);
  }
  const grab = e => { const h = scene?.hourAt(e.clientX); if (h == null) return; drag = true; setT(h); };
  const slide = e => { if (drag) { const h = scene.hourAt(e.clientX); if (h != null) setT(h); } };
  function knob(e) { const d = { ArrowLeft: .25, ArrowRight: -.25, PageUp: 1, PageDown: -1 }[e.key]; if (d) { e.preventDefault(); setT(t + d); } else if (e.key === 'Home') { e.preventDefault(); setT(0); } else if (e.key === 'End') { e.preventDefault(); setT(end); } }

  // --- Chiffres
  let filter = '';
  $: hasDa = !!policyInfo && people.some(p => p.rate != null); $: money = hasDa && unit === 'da';
  $: rows = people.map(p => {
    const s = stateAt(p.ses, t), flag = hasBad(p.ses, t) || (isNow && p.warn), ps = parts(fix?.key === p.key && isNow ? fix.ses : p.ses, t, opt), h = worked(ps), pay = dayPay(fix?.key === p.key && isNow ? fix.ses : p.ses, t, p.rate, policy, shown), last = p.ses.filter(x => x.a < t).pop();
    const text = s === 'in' ? 'منذ ' + hhmm(last.a) : s === 'out' ? 'خرج ' + hhmm(Math.min(last.b, 23.99)) : s === 'bad' ? 'صحّح' : live && isNow ? 'لم يبصم' : isNow ? 'لا بصمة' : 'لم يصل بعد';
    return { ...p, s, flag, h, pay, last, text, top: s === 'none' ? '' : s === 'bad' && !h ? '؟' : money ? (pay == null ? '—' : dinars(pay)) : dur(h), warm: goldOf(ps) > 0 && h - goldOf(ps) >= opt.normal - .01 };
  });
  $: count = { in: rows.filter(r => r.s === 'in').length, out: rows.filter(r => r.s === 'out').length, none: rows.filter(r => r.s === 'none').length, bad: rows.filter(r => r.flag).length };
  $: over24 = !live && isNow; $: lead = over24 ? 'out' : 'in';
  $: chips = [['out', count.out, count.out === 1 ? 'خرج' : 'خرجوا'], ['none', count.none, live && isNow ? 'لم يبصموا' : isNow ? 'بلا بصمة' : 'لم يصلوا بعد'], ['bad', count.bad, 'بصمة ناقصة']].filter(c => c[1] && c[0] !== lead);
  $: if (filter && filter !== lead && !chips.some(c => c[0] === filter)) filter = '';
  $: hours = rows.reduce((n, r) => n + r.h, 0); $: cost = rows.reduce((n, r) => n + (r.pay || 0), 0); $: unrated = rows.filter(r => r.h > 0 && r.rate == null).length;
  $: next = t < 8 ? [] : rows.map(r => ({ name: r.name, h: normalReached(r.ses, t, opt.normal) })).filter(x => x.h != null).sort((a, b) => a.h - b.h).slice(0, 3);
  $: punch = lastPunch(people, t); $: station = data?.stations?.[0]; $: offline = !station?.online && live; $: waiting = (station?.health?.pending || 0) + (station?.health?.retry || 0);
  const when = v => { if (!v) return ''; const d = new Date(v), k = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(d), h = algiersClock(v); return k === today ? h : k.slice(8) + '/' + k.slice(5, 7) + ' ' + h; };

  // --- Employé choisi, ses pointages, ses 7 derniers jours
  let sel = '', form = '', events = null, evErr = '', evSeq = 0, week = {}, weekKey = '', weekBusy = false;
  $: who = rows.find(r => r.key === sel) || null; $: if (sel && data && !loading && !people.some(r => r.key === sel)) sel = '';
  $: if (pick && data && data.day === pick.day && rows.length) { const p = rows.find(r => r.p.pin === pick.pin && r.p.serial === pick.serial); if (p) choose(p, true); pick = null; }
  function choose(r, force) { scene?.kick(r.key); if (sel === r.key && !force) return shut(); sel = r.key; reset(); form = isNow && r.ses.some(s => s.k === 'bad') ? (r.ses.find(s => s.k === 'bad').b == null ? 'exit' : 'ignore') : ''; startExit(r); void loadEvents(r); void loadWeek(); }
  function shut() { sel = ''; form = ''; }
  function reset() { reason = ''; why = -1; entry = ''; exit = ''; drop = new Set(); back = null; saveErr = ''; done = ''; typed = null; }
  function startExit(r) { bad = r.ses.find(s => s.k === 'bad' && s.b == null) || null; if (bad) { const i = r.ses.indexOf(bad); limit = Math.min(r.ses[i + 1]?.a ?? 24, end); const c = exitChoices(bad, limit); exitH = clampExit(c[Math.min(2, c.length - 1)] ?? limit, bad, limit); } }
  async function loadEvents(r) { const n = ++evSeq; events = null; evErr = ''; try { const v = await rpc('chronos_events', { p_day: shown, p_serial: r.p.serial, p_pin: r.p.pin }); if (n === evSeq) events = [...(v || [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)); } catch (e) { if (n === evSeq) evErr = correctionError(e); } }
  async function loadWeek() { if (weekKey === shown || weekBusy) return; const key = shown; weekBusy = true; try { const list = await Promise.all([6, 5, 4, 3, 2, 1].map(i => rpc('chronos_dashboard', { p_day: shiftDay(key, -i) }))); week = Object.fromEntries(list.map(d => [d.day, d])); weekKey = key; } catch (_) { /* le reste du panneau reste utilisable */ } weekBusy = false; }
  const SHORT = ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];
  $: seven = who && weekKey === shown ? [6, 5, 4, 3, 2, 1, 0].map(i => { const d = shiftDay(shown, -i), src = i ? week[d] : data, p = src?.roster?.find(x => x.serial === who.p.serial && x.pin === who.p.pin), ses = p ? daySessions(p, d, now, today) : [], end0 = d === today ? end : 24, ps = parts(ses, end0, { friday: isFriday(d) }); return { d, n: SHORT[new Date(d + 'T12:00:00Z').getUTCDay()], v: worked(ps), gold: goldOf(ps), rev: hasBad(ses, end0) }; }) : null;

  // --- Corrections : aperçu ici, décision au serveur
  let bad = null, limit = 24, exitH = 0, typed = null, reason = '', why = -1, entry = '', exit = '', drop = new Set(), back = null, saving = false, saveErr = '', done = '';
  const WHY = ['نسي البصمة', 'الآلة مطفأة', 'أكّده المسؤول'];
  const iso = h => new Date(Date.parse(shown + 'T00:00:00+01:00') + Math.round(h * 60) * 60000).toISOString();
  const setExit = h => { exitH = clampExit(h, bad, limit); typed = null; };
  $: usable = (events || []).filter(e => !e.ignored && e.source !== 'auto');
  $: added = form === 'add' ? addTimes(shown, entry, exit) : null;
  $: action = form === 'exit' && bad ? { kind: 'add', times: [iso(exitH)] } : form === 'add' ? (added?.times ? { kind: 'add', times: added.times } : null) : form === 'ignore' ? (drop.size ? { kind: 'ignore', ids: [...drop] } : null) : form === 'close' ? { kind: 'close' } : null;
  $: chosen = people.find(p => p.key === sel) || null;
  $: draft = !chosen || !action ? null : form === 'exit' ? chosen.ses.map(s => (s === bad || (s.k === 'bad' && s.b == null && s.a === bad?.a) ? { a: s.a, b: exitH, k: '' } : s)) : events ? daySessions({ sessions: previewDay(events, action).sessions.map(s => ({ in_at: s.in_at, out_at: s.out_at, state: s.ok ? 'closed' : s.out_at ? 'anomaly' : 'open' })) }, shown, now, today) : null;
  $: fix = draft ? { key: chosen.key, ses: draft } : null;
  $: after = draft ? { h: worked(parts(draft, end, opt)), night: draft.reduce((n, s) => n + (s.k === 'bad' ? 0 : Math.max(0, Math.min(s.b ?? end, 8) - s.a)), 0), pay: dayPay(draft, end, chosen.rate, policy, shown), bad: hasBad(draft, end) } : null;
  $: note = why >= 0 ? WHY[why] : reason.trim();
  $: canSave = !!who && !saving && validReason(note) && (form === 'restore' ? !!back : !!action);
  async function save() {
    if (!canSave) return; saving = true; saveErr = ''; done = ''; const { serial, pin } = who.p, r = who, kind = form;
    try {
      if (kind === 'restore') await rpc('chronos_punch_ignore', { p_event: back.id, p_ignore: false, p_reason: note });
      else if (kind === 'close') await rpc('chronos_day_close', { p_serial: serial, p_pin: pin, p_day: shown, p_reason: note });
      else if (kind === 'ignore') for (const id of action.ids) await rpc('chronos_punch_ignore', { p_event: id, p_ignore: true, p_reason: note });
      else for (const x of action.times) await rpc('chronos_punch_add', { p_serial: serial, p_pin: pin, p_at: x, p_reason: note });
      reset(); form = ''; bad = null; done = 'حُفظ التصحيح وأُعيد حساب اليوم.'; weekKey = ''; scene?.kick(r.key); out('reload'); void loadEvents(r); void loadWeek();
    } catch (e) { saveErr = correctionError(e); void loadEvents(r); }
    saving = false;
  }
  const open = f => { reset(); form = f; if (f === 'exit') startExit(who); };
  const SRC = { auto: 'تلقائي عند منتصف الليل', manual: 'تصحيح', historical: 'من أرشيف الآلة' };
  $: list = (events || []).reduce((l, e) => { const on = !e.ignored, n = l.filter(x => !x.e.ignored).length; l.push({ e, what: e.source === 'auto' ? (e.id % 2 === 0 ? 'دخول' : 'خروج') : on ? (n % 2 ? 'خروج' : 'دخول') : 'ملغاة' }); return l; }, []);

  // --- 7 / 30 jours
  let find = '', only = false;
  $: table = mode === 'period' && audit ? periodRows(audit, today, now) : []; $: tableRows = table.filter(r => (!only || r.review) && r.name.toLowerCase().includes(find.trim().toLowerCase())); $: tHours = table.reduce((n, r) => n + r.total, 0); $: tRev = table.reduce((n, r) => n + r.review, 0);
  const head = d => (periodDays > 7 ? String(+d.slice(8)) : new Intl.DateTimeFormat('ar-DZ', { weekday: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')) + ' ' + +d.slice(8));
  const tip = (r, c) => r.name + '، ' + head(c.d) + '، ' + (!c.linked ? 'غير مربوط' : c.rev ? 'يحتاج تصحيحاً' : c.v ? dur(c.v) + ' ساعة' : 'لا بصمة');

  // --- Mise en page : mêmes repères que les plaques 3D
  $: low = winH < 760; $: tight = winH < 850; $: narrow = winW < 1240; $: device = mode === 'day' && view === 'tank' && !narrow && !(sel && !narrow); $: left = device ? (low ? 244 : 286) : 56;
  let colsW = 1100, colsH = 480; $: n = Math.max(1, rows.length); $: k = Math.min(colsW / n / 227, Math.max(.33, colsH / 1120)); $: over = low ? 34 : 26;
  $: ds = low ? .31 : .39; $: nameB = Math.round(170 * k - over); $: nameH = Math.round(122 * k); $: split = colsW / n < 82;
  $: kh = low ? 54 : 72; $: rp = Math.round(((low ? 72 : 90) - 30) * 64 / 180 * .92);
  // La scène lit l'état courant à chaque image : jamais de valeur en retard.
  let flowOf = null, flowKey = '';
  function snapshot() { if (flowOf !== people) { flowOf = people; flowKey = shown + '|' + Math.floor(end * 6) + '|' + JSON.stringify(people.map(p => p.ses.map(x => [x.a, x.b]))); } return { people, t, now: end, opt, max, filter, sel, fix: isNow ? fix : null, mode: mode === 'day' ? view : 'grid', offline, week: seven, days: periodDays, flowKey, still: [mode, periodDays, find, only, sel, t.toFixed(2), exitH, form, entry, exit, drop.size, tableRows.length, tHours, seven?.map(x => x.v.toFixed(2)).join('-'), !!fix].join() }; }
  function esc(e) { if (e.key === 'Escape' && sel && !e.defaultPrevented && !document.querySelector('dialog[open]')) { if (form && who && !who.flag) form = ''; else shut(); } }
</script>
<svelte:window bind:innerWidth={winW} bind:innerHeight={winH} on:keydown={esc} on:pointermove={slide} on:pointerup={() => (drag = false)} on:pointercancel={() => (drag = false)}/>
<div class="as" class:a-low={low} class:tight bind:this={root}>
  {#if err}<p class="msg" role="alert">{err}<button type="button" class="soft" on:click={() => out('reload')}>إعادة المحاولة</button></p>{/if}
  {#if mode === 'day'}
    <div class="a-row">
      <div class="a-main">
        <section class="a-stage" data-stage aria-label="عمال اليوم" aria-busy={loading}>
          <div class="a-head">
            <button type="button" class="a-big" aria-pressed={filter === lead} on:click={() => (filter = filter === lead ? '' : lead)}><b>{count[lead]}</b><span><strong>{over24 ? 'عملوا هذا اليوم' : isNow ? (count.in === 1 ? 'يعمل الآن' : 'يعملون الآن') : 'يعملون في ' + hhmm(t)}</strong><small>من {people.length} عاملاً</small></span></button>
            {#each chips as [id, v, label] (id)}<button type="button" class="a-chip" class:a-warn={id === 'bad'} class:on={filter === id} aria-pressed={filter === id} on:click={() => (filter = filter === id ? '' : id)}><b>{v}</b>{label}</button>{/each}
            <span class="sp"></span>
            {#if !who && !narrow}<span class="sum"><b dir="ltr">{dur(hours)}</b> ساعة</span>{#if hasDa}<span class="sum a-gold" title={'تقدير حسب إعدادات الأجور' + (unrated ? '، دون ' + unrated + ' بلا سعر ساعة' : '')}><b>{dinars(cost)}</b> دج كلفة {live ? 'اليوم' : 'هذا اليوم'}</span>{/if}{/if}
            {#if hasDa}<div class="well" role="group" aria-label="ما يُعرض فوق الأنابيب">{#each [['h', 'ساعات'], ['da', 'أجور']] as [v, label]}<button type="button" class:on={unit === v} aria-pressed={unit === v} on:click={() => { unit = v; keep(); }}>{label}</button>{/each}</div>{/if}
            <div class="well" role="group" aria-label="طريقة العرض">{#each [['tank', 'خزانات', 'M7 3h10M8 3v14a4 4 0 0 0 8 0V3M8 11h8'], ['line', 'خط زمني', 'M4 6h9M9 12h11M6 18h8']] as [v, label, d]}<button type="button" class:on={view === v} aria-pressed={view === v} on:click={() => { view = v; keep(); }}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d}/></svg>{label}</button>{/each}</div>
          </div>
          {#if device}
            {#if next.length && winH >= 890}<div class="next"><h2>يكملون {opt.normal} ساعات</h2>{#each next as x}<div><span dir="auto">{x.name}</span><b dir="ltr">{hhmm(x.h)}</b></div>{/each}</div>{/if}
            <div class="dev" data-dev style="bottom:{529 * ds - over}px;width:{640 * ds}px;height:{316 * ds}px;padding:0 {low ? 52 : 68}px">
              <b dir="ltr">{hhmm(Math.min(t, 23.99))}</b>
              {#if offline && isNow}<span class="a-off">غير متصلة{#if station?.last_seen_at}<br>منذ <bdi>{when(station.last_seen_at)}</bdi>{/if}</span>
              {:else if punch}<span class="a-n" dir="auto">{punch.name}</span><span class="a-w">{punch.what} {hhmm(punch.h)}</span>{:else}<span class="a-n">لا بصمة بعد</span>{/if}
              {#if waiting && live}<span class="a-w">{waiting} في الانتظار</span>{/if}
            </div>
          {/if}
          {#if !rows.length}<div class="a-none">{loading ? 'جارٍ تحميل الحضور…' : 'لا يوجد عمّال مربوطون بالآلة'}</div>
          {:else if view === 'tank'}
            <div class="cols" data-cols bind:clientWidth={colsW} bind:clientHeight={colsH} style="left:{left}px;grid-template-columns:repeat({n},minmax(0,1fr));max-width:{n * 170}px">
              {#each rows as r (r.key)}<button type="button" class="a-col" class:dim={filter && !(filter === 'bad' ? r.flag : r.s === filter)} aria-pressed={sel === r.key} aria-label="{r.name}، {r.text}{r.h ? '، ' + dur(r.h) + ' ساعة' : ''}" on:click={() => choose(r)} on:pointerenter={() => scene?.kick(r.key)}>
                <b class="top" class:warm={r.flag || r.warm} class:calm={r.s === 'out'} dir="ltr">{r.top}</b>
                <span class="nm" class:split style="bottom:{nameB}px;height:{nameH}px"><span dir="auto">{split ? r.name.replace(/\s+/, '\n') : r.name}</span></span>
                <span class="st" style="bottom:{nameB - 38}px">{#if r.flag}<em>صحّح</em>{:else}<i class="s-{r.s}">{split && r.last ? r.text.slice(-5) : r.text}</i>{/if}</span>
              </button>{/each}
            </div>
          {:else}
            <div class="lines">{#each rows as r (r.key)}<button type="button" class="a-ln" class:dim={filter && !(filter === 'bad' ? r.flag : r.s === filter)} aria-pressed={sel === r.key} aria-label="{r.name}، {r.text}" on:click={() => choose(r)}><span class="nm" dir="auto">{r.name}</span><span class="lane" data-lane>{#if r.s === 'none'}<span>{r.text}</span>{/if}</span><b class:warm={r.flag || r.warm} class:calm={r.s === 'out'} dir="ltr">{r.top}</b></button>{/each}</div>
          {/if}
        </section>
        <section class="river glass" aria-label="مجرى اليوم">
          <button type="button" class="play" aria-label={playing ? 'أوقف' : 'شاهد اليوم من بدايته'} disabled={!people.some(p => p.ses.length)} on:click={play}><svg width="24" height="24" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M7 4.500v15l12.500-7.500z'}/></svg></button>
          <div class="cap"><b>{playing ? 'يومك يتحرّك' : isNow ? 'مجرى اليوم' : 'أنت في ' + hhmm(t)}</b>{#if !isNow && !playing}<button type="button" class="soft lime" on:click={() => { at = null; }}>{live ? 'ارجع إلى الآن' : 'ارجع إلى نهاية اليوم'}</button>{:else}<span>اسحب العدسة لترى الورشة في أي ساعة</span>{/if}</div>
          <div class="pipe"><!-- svelte-ignore a11y_no_static_element_interactions --><div class="flow" on:pointerdown={grab}><canvas data-flow aria-hidden="true"></canvas></div>
            <div class="scale" style="inset:0 {rp}px"><button type="button" class="knob" role="slider" aria-label="الساعة المعروضة" aria-valuemin="0" aria-valuemax={+end.toFixed(2)} aria-valuenow={+t.toFixed(2)} aria-valuetext={hhmm(t)} style="right:{t / 24 * 100}%;height:{kh}px;width:{low ? 84 : 104}px" on:pointerdown|preventDefault={e => { e.currentTarget.focus(); grab(e); }} on:keydown={knob}><img src={ring} alt="" draggable="false"/><b dir="ltr">{hhmm(Math.min(t, 23.999))}</b></button>
              {#each Array(13) as _, i}<span class="hr" class:night={i < 4 && !opt.friday} dir="ltr" style="right:{i / 12 * 100}%">{String(i * 2).padStart(2, '0')}</span>{/each}</div></div>
        </section>
      </div>
      {#if who}
        <aside class="panel glass" class:cover={narrow} aria-label={who.name}>
          <div class="id"><span class="av s-{who.flag ? 'bad' : who.s}">{initials(who.name)}</span><div><h2 dir="auto">{who.name}</h2><p class="s-{who.flag ? 'bad' : who.s}">{who.flag && who.ses.some(s => s.k === 'bad' && s.b == null) ? 'خروج غير مسجّل' : who.flag ? 'يحتاج مراجعة' : who.s === 'in' ? 'يعمل الآن' + (who.last?.k === 'auto' ? '، واصل من ليلة أمس' : '') : who.s === 'out' ? 'أنهى عمله، ' + who.text : who.text}</p></div><button type="button" class="x" aria-label="إغلاق" on:click={shut}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>
          <canvas data-day class="day" aria-hidden="true"></canvas>{#if !tight}<div class="ticks" dir="ltr"><span>24:00</span><span>18:00</span><span>12:00</span><span>06:00</span><span>00:00</span></div>{/if}
          <div class="body">
          {#if form}
            {#if form === 'exit' && bad}
              <h3 class="ask">متى خرج؟</h3>{#if !tight}<p class="hint">{bad.auto ? 'واصل العمل بعد منتصف الليل ولم يبصم عند الخروج.' : 'دخل ' + hhmm(bad.a) + ' ولم يبصم عند الخروج.'} هذه الساعات لا تُحسب حتى تؤكّدها.</p>{/if}
              <div class="dial"><button type="button" aria-label="ربع ساعة أبكر" on:click={() => setExit(exitH - .25)}><span dir="ltr">−15</span></button><input dir="ltr" aria-label="وقت الخروج" value={typed ?? hhmm(exitH)} on:input={e => { typed = e.currentTarget.value; const h = parseClock(typed); if (h != null && /:\d\d$/.test(typed)) exitH = clampExit(h, bad, limit); }} on:blur={() => { const h = typed == null ? null : parseClock(typed); if (h != null) exitH = clampExit(h, bad, limit); typed = null; }}/><button type="button" aria-label="ربع ساعة أكثر" on:click={() => setExit(exitH + .25)}><span dir="ltr">+15</span></button></div>
              <div class="quick">{#each exitChoices(bad, limit) as h}<button type="button" dir="ltr" class:on={Math.abs(h - exitH) < .01} on:click={() => setExit(h)}>{hhmm(h)}</button>{/each}</div>
            {:else if form === 'add'}
              <h3 class="ask">أضف بصمة ناقصة</h3><p class="hint">املأ الوقت الناقص فقط.</p><div class="two"><label>الدخول<input type="time" dir="ltr" bind:value={entry}/></label><label>الخروج<input type="time" dir="ltr" bind:value={exit}/></label></div>{#if added?.error && (entry || exit)}<p class="a-bad" role="alert">{added.error}</p>{/if}
            {:else if form === 'ignore'}
              <h3 class="ask">أي بصمة خاطئة؟</h3><p class="hint">{who.ses.some(s => s.issue === 'too_long') ? 'مدة العمل أطول من الممكن. ألغِ البصمة الخاطئة أو أضف الناقصة.' : 'تبقى في السجل، لكنها لا تُحسب.'}</p><div class="quick">{#each usable as e (e.id)}<button type="button" dir="ltr" class:on={drop.has(e.id)} aria-pressed={drop.has(e.id)} on:click={() => { const s = new Set(drop); s.has(e.id) ? s.delete(e.id) : s.add(e.id); drop = s; }}>{algiersClock(e.at)}</button>{:else}<p class="hint">{events ? 'لا توجد بصمة يمكن إلغاؤها.' : 'جارٍ التحميل…'}</p>{/each}</div>
            {:else if form === 'close'}<h3 class="ask">إغلاق بلا ساعات</h3><p class="hint">تُلغى البصمة الناقصة ولا تُحسب لها أي ساعة. الجلسات المكتملة تبقى.</p>
            {:else if form === 'restore' && back}<h3 class="ask">إرجاع بصمة <bdi dir="ltr">{algiersClock(back.at)}</bdi></h3><p class="hint">تعود البصمة ويُعاد حساب اليوم.</p>{/if}
            {#if !low}<h3 class="a-sub">السبب</h3>{/if}<div class="why">{#each WHY as w, i}<button type="button" class:on={why === i} aria-pressed={why === i} on:click={() => { why = why === i ? -1 : i; reason = ''; }}>{w}</button>{/each}</div>
            {#if !tight || form !== 'exit'}<input class="txt" aria-label="سبب آخر" placeholder="أو اكتب سبباً آخر" maxlength="200" bind:value={reason} on:input={() => (why = -1)}/>{/if}
          {:else}
            <div class="fig"><b dir="ltr">{dur(who.h)}</b><span>{who.s === 'none' ? 'لا ساعات' : who.s === 'in' && t < 8 ? 'ساعات ليلية' : normalReached(who.ses, t, opt.normal) != null ? 'يكمل ' + opt.normal + ' ساعات في ' + hhmm(normalReached(who.ses, t, opt.normal)) : who.s === 'in' ? 'أكمل ساعاته العادية' : 'ساعات اليوم'}{#if who.pay != null && who.h}<strong>{dinars(who.pay)} دج</strong>{/if}</span></div>
            {#if done}<p class="lime" role="status">{done}</p>{/if}{#if who.warn}<p class="a-bad">{(notes[who.key] || []).map(a => anomalyLabel(a.kind)).join('، ') || 'يحتاج مراجعة'}</p>{/if}
            <h3 class="a-sub">بصماته {live ? 'اليوم' : 'هذا اليوم'}</h3>
            <div class="punch">{#each list as { e, what } (e.id)}<div class:a-off={e.ignored}><i class:out={what === 'خروج'}></i><span>{what}{#if SRC[e.source]}<small>{SRC[e.source]}</small>{/if}</span>{#if e.ignored}<button type="button" class="soft" on:click={() => { reset(); back = e; form = 'restore'; }}>إرجاع</button>{/if}<b dir="ltr">{algiersClock(e.at)}</b></div>{:else}<p class="hint">{evErr || (events ? 'لا توجد أي بصمة.' : 'جارٍ التحميل…')}</p>{/each}</div>
          {/if}
          </div>
          <div class="foot">{#if form}
            {#if saveErr || evErr}<p class="a-bad" role="alert">{saveErr || evErr}</p>{/if}
            {#if after}<p class="res">تصبح ساعاته <b dir="ltr">{dur(after.h)}</b>{#if after.night > after.h - .02 && after.h > .02}، كلها ليلاً{:else if after.night > .02}، منها <bdi dir="ltr">{dur(after.night)}</bdi> ليلاً{/if}{#if after.pay != null}<small>{dinars(after.pay)} دج</small>{/if}</p>{/if}
            <button type="button" class="a-ok" disabled={!canSave} on:click={save}>{saving ? 'جارٍ الحفظ…' : !validReason(note) && (action || back) ? 'اختر السبب أولاً' : form === 'exit' ? 'احفظ الخروج' : form === 'ignore' ? 'ألغِ البصمة' : form === 'close' ? 'أغلق بلا ساعات' : form === 'restore' ? 'أرجع البصمة' : 'احفظ البصمة'}</button>
            <div class="duo">{#if form === 'exit'}<button type="button" class="soft" on:click={() => open('ignore')}>إلغاء بصمة خاطئة</button><button type="button" class="soft" on:click={() => open('close')}>إغلاق بلا ساعات</button>{:else}{#if form !== 'add' && who.flag}<button type="button" class="soft" on:click={() => open('add')}>أضف بصمة</button>{/if}<button type="button" class="soft" on:click={() => { if (who.ses.some(s => s.k === 'bad' && s.b == null) && form !== 'exit') open('exit'); else { reset(); form = ''; } }}>رجوع</button>{/if}</div>
          {:else}
            {#if !low}<div class="wk"><h3 class="a-sub">آخر 7 أيام</h3><b dir="ltr">{seven ? dur(seven.reduce((a, x) => a + x.v, 0)) : '…'}</b></div>{#if seven}<canvas data-week class="week" aria-hidden="true"></canvas><div class="wd">{#each seven as x}<span class:a-bad={x.rev} title={x.rev ? 'يحتاج تصحيحاً' : dur(x.v)}>{x.n}</span>{/each}</div>{:else}<div class="week"></div><div class="wd"><span>&nbsp;</span></div>{/if}{/if}
            <button type="button" class="a-ok a-quiet" on:click={() => open(who.ses.some(s => s.k === 'bad' && s.b == null) ? 'exit' : 'add')}>{who.flag ? 'صحّح هذا اليوم' : 'أضف بصمة ناقصة'}</button>
            <div class="duo"><button type="button" class="soft" disabled={!usable.length} on:click={() => open('ignore')}>إلغاء بصمة</button>{#if who.who && who.who.job !== 'admin'}<button type="button" class="soft" on:click={() => out('payroll', who.who.id)}>كشف أجره</button>{/if}</div>
          {/if}</div>
        </aside>
      {/if}
    </div>
  {:else}
    <section class="a-table glass" aria-label="حضور {periodDays} يوماً" aria-busy={loading}>
      <div class="a-head"><span class="tot"><b dir="ltr">{dur(tHours)}</b><span>ساعة عمل<br>مسجّلة</span></span>{#if tRev}<button type="button" class="a-chip a-warn" class:on={only} aria-pressed={only} on:click={() => (only = !only)}><b>{tRev}</b>للتصحيح</button>{/if}{#if loading}<span class="hint">جارٍ التحميل…</span>{/if}<span class="sp"></span><label class="find"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#9DF2B2" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.350-4.350"/></svg><input aria-label="ابحث عن عامل" placeholder="اسم العامل" bind:value={find}/></label><button type="button" class="soft exp" disabled={!audit} on:click={() => out('export')}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#9DF2B2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>تصدير</button></div>
      {#if audit}<div class="scroll"><div class="a-grid" class:wide={periodDays > 7} style="--d:{audit.days.length};min-height:{tableRows.length * (periodDays > 7 ? 40 : 38) + 40}px"><canvas data-grid aria-hidden="true"></canvas>
        <div class="tr th"><span>العامل</span>{#each audit.days as d}<span class:now={d === today}>{head(d)}</span>{/each}<span>المجموع</span></div>
        {#each tableRows as r (r.key)}<div class="tr"><b dir="auto">{r.name}</b>{#each r.cells as c (c.d)}<button type="button" class="cell" data-cell data-v={c.v} data-g={c.gold} data-r={c.rev ? '1' : '0'} title={tip(r, c)} aria-label={tip(r, c)} disabled={!c.linked} on:click={() => out('open', { day: c.d, serial: c.pin?.serial, pin: c.pin?.pin })}>{#if periodDays <= 7}<span dir="ltr">{c.rev ? 'صحّح' : c.v ? dur(c.v) : ''}</span>{/if}</button>{/each}<b dir="ltr">{dur(r.total)}</b></div>{:else}<p class="hint">لا توجد نتائج</p>{/each}
      </div></div>{/if}
    </section>
  {/if}
</div>

<style>
  .as { height: calc(100vh - 168px); min-height: 440px; margin-bottom: -22px; margin-top: 12px; display: flex; flex-direction: column; gap: 10px; color: #F1F7F3; font-family: 'Alexandria Nav', var(--font); font-size: 15px; line-height: 1.4; }
  .as.a-low { height: calc(100vh - 160px); margin-top: 8px; }
  .as button { color: inherit; font-family: inherit; cursor: pointer; } .as button:disabled { cursor: default; opacity: .5; } .as button:focus-visible, .as input:focus-visible { outline: 2px solid #8CFFA6; outline-offset: 2px; } h2, h3, p { margin: 0; }
  .glass { background: #09160E9E; -webkit-backdrop-filter: blur(20px) saturate(1.5); backdrop-filter: blur(20px) saturate(1.5); box-shadow: inset 1.5px 1.5px 1px -1px #ffffff8c, inset -1.5px -1.5px 1px -1px #ffffff33, 0 22px 50px #00000080; border-radius: 32px; }
  .a-row { position: relative; flex: 1; min-height: 0; display: flex; gap: 12px; } .a-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 40px; } .a-low .a-main { gap: 34px; }
  .a-stage { position: relative; flex: 1; min-height: 0; } .a-head { display: flex; align-items: center; gap: 8px; height: 60px; } .a-stage .a-head { position: absolute; z-index: 1; inset: 0 0 auto; } .sp { flex: 1; }
  .a-big { display: flex; align-items: center; gap: 12px; margin-inline: 6px 10px; text-align: start; border-radius: 20px; } .a-big b { font-size: 60px; font-weight: 800; line-height: 1; color: #8CFFA6; text-shadow: 0 0 34px #46FF7880; } .a-low .a-big b { font-size: 46px; } .a-big strong { display: block; font-size: 19px; font-weight: 800; line-height: 1.25; white-space: nowrap; } .a-big small { font-size: 13.5px; color: #C4D8CA; white-space: nowrap; }
  .a-chip { display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 15px; border-radius: 23px; background: #ffffff14; font-size: 14px; font-weight: 600; white-space: nowrap; transition: background .15s, transform .35s cubic-bezier(.3,1.7,.5,1); } .a-chip:hover { background: #ffffff2b; } .a-chip:active { transform: scale(.95); } .a-chip b { font-size: 21px; font-weight: 800; } .a-chip.a-warn { background: #FFC93C26; } .a-chip.a-warn b { color: #FFC93C; } .a-chip.on { background: #ffffff38; box-shadow: inset 0 0 0 2px #fff; }
  .sum { margin-inline-end: 12px; font-size: 13.5px; color: #C4D8CA; white-space: nowrap; } .sum b { font-size: 23px; font-weight: 800; color: #fff; } .sum.a-gold b { color: #FFC93C; }
  .well { display: flex; padding: 4px; border-radius: 23px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .well button { display: flex; align-items: center; gap: 7px; height: 38px; padding: 0 14px; border-radius: 19px; font-size: 13.5px; font-weight: 700; color: #C9DACF; white-space: nowrap; } .well .on { color: #fff; background: linear-gradient(170deg, #34CC55, #0E7A26); box-shadow: inset 0 1px 1px #ffffff99, 0 6px 14px #00000059; }
  .next { position: absolute; top: 78px; left: 6px; width: 226px; } .next h2 { margin-bottom: 6px; font-size: 14px; font-weight: 700; color: #9DF2B2; } .next div { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 30px; border-bottom: 1px solid #ffffff1f; } .next span { overflow: hidden; text-overflow: ellipsis; font-size: 13.5px; font-weight: 600; white-space: nowrap; } .next b { font-size: 15px; font-weight: 800; }
  .dev { position: absolute; left: -6px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; } .dev b { font-size: 31px; font-weight: 800; line-height: 1.1; } .dev span { font-size: 12.5px; font-weight: 600; } .dev .a-n { max-width: 100%; margin-top: 5px; font-size: 13px; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; } .dev .a-w { color: #8CFFA6; white-space: nowrap; } .dev .a-off { margin-top: 5px; font-size: 13px; font-weight: 700; line-height: 1.35; color: #FF9C8C; white-space: nowrap; }
  .a-none { position: absolute; inset: 0; display: grid; place-items: center; font-size: 17px; font-weight: 600; }
  .cols { position: absolute; top: 62px; bottom: 0; right: 0; display: grid; } .a-col { position: relative; min-width: 0; border-radius: 26px; text-align: center; transition: opacity .3s; } .dim { opacity: .3; } .top { position: absolute; top: -2px; left: 0; right: 0; font-size: 18px; font-weight: 800; line-height: 26px; text-shadow: 0 1px 6px #000; } .calm { color: #C4D8CA; } .warm { color: #FFC93C; }
  .a-col .nm { position: absolute; left: 0; right: 0; display: grid; place-items: center; padding: 0 5px; font-size: 12px; font-weight: 700; line-height: 1.2; text-shadow: 0 1px 3px #000; } .a-col .nm > span { display: -webkit-box; max-width: 100%; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; } .a-col .nm.split { padding: 0 2px; font-size: 11.5px; white-space: pre-line; } .a-col:hover .nm { color: #8CFFA6; }
  .st { position: absolute; left: 0; right: 0; height: 24px; display: grid; place-items: center; font-size: 12.5px; font-weight: 700; white-space: nowrap; text-shadow: 0 0 5px #03100A, 0 0 5px #03100A, 0 1px 3px #000; } .st i { font-style: normal; color: #C4D8CA; } .st i.s-in { color: #8CFFA6; } .st em { padding: 2px 14px; border-radius: 12px; background: #FFC93C; color: #241A00; font-style: normal; text-shadow: none; }
  .lines { position: absolute; inset: 70px 6px 4px; display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: none; } .a-ln { flex: 1 0 24px; max-height: 62px; display: flex; align-items: center; gap: 14px; transition: opacity .3s; } .a-ln .nm { width: 170px; flex: none; overflow: hidden; text-overflow: ellipsis; text-align: right; font-size: 14.5px; font-weight: 700; white-space: nowrap; } .a-ln:hover .nm { color: #8CFFA6; } .lane { flex: 1; height: 30px; display: grid; place-items: center; font-size: 12.5px; font-weight: 600; color: #C4D8CA; } .a-low .lane { height: 20px; } .a-ln b { width: 62px; flex: none; font-size: 17px; font-weight: 800; }
  .river { flex: none; height: 116px; display: flex; align-items: center; gap: 16px; padding: 0 18px 0 24px; } .a-low .river { height: 88px; } .play { flex: none; width: 58px; height: 58px; display: grid; place-items: center; border-radius: 29px; background: linear-gradient(165deg, #34CC55, #0E7A26); box-shadow: inset 0 2px 1px #ffffff8c, 0 10px 22px #10822C66; transition: transform .35s cubic-bezier(.3,1.7,.5,1); } .play:active { transform: scale(.93); } .cap { width: 150px; flex: none; } .cap b { display: block; font-size: 16px; font-weight: 800; white-space: nowrap; } .cap span { display: block; font-size: 13px; line-height: 1.35; color: #B9CFC0; } .cap .soft { height: 34px; margin-top: 4px; }
  .pipe { position: relative; flex: 1; min-width: 0; height: 90px; } .a-low .pipe { height: 72px; } .flow { position: absolute; inset: 0 0 18px; cursor: ew-resize; touch-action: none; } .flow canvas { width: 100%; height: 100%; display: block; } .scale { position: absolute; pointer-events: none; } .knob { position: absolute; top: 0; display: grid; place-items: center; transform: translateX(50%); touch-action: none; cursor: grab !important; pointer-events: auto; filter: drop-shadow(0 8px 10px #0009); } .knob img { position: absolute; inset: 0; width: 100%; height: 100%; } .knob b { position: relative; font-size: 17px; font-weight: 800; color: #B6FFC8; text-shadow: 0 0 12px #46FF78CC; } .hr { position: absolute; bottom: 0; transform: translateX(50%); font-size: 12px; font-weight: 600; color: #B9CFC0; } .hr.night { color: #E9C15A; }
  .panel { width: 372px; flex: none; display: flex; flex-direction: column; padding: 18px; overflow: hidden; animation: in .45s cubic-bezier(.2,.9,.25,1); } .a-low .panel { padding: 14px 18px; } .panel.cover { position: absolute; z-index: 3; top: 0; bottom: 0; left: 0; background: #09160EF2; } @keyframes in { from { transform: translateX(-60px); opacity: 0; } }
  .id { display: flex; align-items: center; gap: 12px; } .id div { flex: 1; min-width: 0; } .id h2 { font-size: 19px; font-weight: 800; line-height: 1.25; text-align: right; overflow-wrap: anywhere; } .id p { margin-top: 2px; font-size: 13.5px; font-weight: 600; color: #C4D8CA; } .id p.s-in, .lime { color: #8CFFA6; } .a-bad, .id p.s-bad { color: #FFC93C; } .av { width: 52px; height: 52px; flex: none; display: grid; place-items: center; border-radius: 26px; background: linear-gradient(160deg, #9DB8A6, #5E7A69); color: #06240F; font-size: 17px; font-weight: 800; white-space: nowrap; box-shadow: inset 2px 2px 3px -1px #ffffffbf, inset -2px -4px 8px -2px #00000073; } .av.s-in { background: linear-gradient(160deg, #D9FFE3, #34D399); } .av.s-bad { background: linear-gradient(160deg, #FFE08A, #E3A01A); } .av.s-none { background: linear-gradient(160deg, #46564C, #27352D); color: #DCE8E0; } .x { width: 44px; height: 44px; flex: none; display: grid; place-items: center; border-radius: 22px; background: #ffffff14; } .x:hover { background: #ffffff2b; }
  .day { flex: none; width: 100%; height: 34px; margin-top: 14px; } .ticks { display: flex; justify-content: space-between; flex: none; margin-top: 4px; font-size: 12px; color: #A9BFB1; } .body { flex: 1; min-height: 0; display: flex; flex-direction: column; margin: 0 -6px -4px; padding: 0 6px 4px; overflow: hidden auto; scrollbar-width: none; } .body > * { flex-shrink: 0; }
  .foot { flex: none; padding-top: 8px; display: flex; flex-direction: column; } .foot .a-sub { margin-top: 4px; }
  .ask { margin-top: 18px; font-size: 22px; font-weight: 800; line-height: 1.3; } .a-low .ask { margin-top: 8px; } .hint { margin-top: 4px; font-size: 13.5px; color: #C4D8CA; } .a-sub { margin: 16px 0 8px; font-size: 15px; font-weight: 700; } .a-low .a-sub { margin: 8px 0 6px; } p.a-bad { margin-top: 6px; font-size: 14px; font-weight: 600; } p.lime { margin-top: 10px; font-weight: 600; }
  .dial { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; padding: 6px; border-radius: 36px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .a-low .dial { margin-top: 6px; } .dial button { width: 60px; height: 60px; border-radius: 30px; background: #ffffff1a; font-size: 13px; font-weight: 700; } .dial button:hover { background: #ffffff30; } .dial input { width: 160px; height: 60px; min-height: 0; padding: 0; border: 0; border-radius: 16px; background: none; box-shadow: none; color: #fff; text-align: center; font-family: inherit; font-size: 42px; font-weight: 800; }
  .quick { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-top: 8px; } .quick button { height: 44px; border-radius: 22px; background: #ffffff14; font-size: 15px; font-weight: 700; } .quick button:hover { background: #ffffff2b; } .quick button.on { background: #FFC93C; color: #241A00; } .quick .hint { grid-column: 1 / -1; }
  .tight .ask { margin-top: 8px; } .tight .dial { margin-top: 6px; padding: 5px; } .tight .dial button { width: 48px; height: 48px; } .tight .dial input { height: 48px; font-size: 34px; } .tight .quick button { height: 40px; } .a-low .why { margin-top: 10px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; } .two label { margin: 0; font-size: 13.5px; font-weight: 600; color: #C4D8CA; } .two input, .txt { width: 100%; height: 48px; margin-top: 6px; padding: 0 16px; border: 0; border-radius: 24px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; color: #fff; font-family: inherit; font-size: 15px; } .txt { margin-top: 8px; } .txt::placeholder, .find input::placeholder { color: #B9CFC0; opacity: 1; }
  .why { display: flex; flex-wrap: wrap; gap: 6px; } .why button { flex: 1 0 auto; height: 44px; padding: 0 10px; border-radius: 22px; background: #ffffff14; font-size: 13.5px; font-weight: 600; white-space: nowrap; } .why button:hover { background: #ffffff2b; } .why button.on { background: #3BE0624D; }
  .res { margin: 10px 4px 8px; font-size: 14.5px; font-weight: 600; } .res b { font-size: 19px; font-weight: 800; color: #FFC93C; } .res small { float: left; font-size: 15px; font-weight: 800; }
  .a-ok { height: 58px; border-radius: 29px; font-size: 17px; font-weight: 800; background: linear-gradient(170deg, #34CC55, #0E7A26); box-shadow: inset 0 2px 1px #ffffff8c, 0 12px 26px #10822C66; transition: transform .35s cubic-bezier(.3,1.7,.5,1); } .a-ok:active { transform: scale(.97); } .a-ok:disabled { background: #ffffff1f; box-shadow: none; opacity: .75; } .a-ok.a-quiet { height: 54px; font-size: 15.5px; font-weight: 700; background: #3BE06233; box-shadow: none; } .a-low .a-ok { height: 50px; }
  .duo { display: flex; gap: 6px; margin-top: 8px; } .soft { height: 44px; padding: 0 14px; border-radius: 22px; background: #ffffff14; font-size: 13.5px; font-weight: 600; white-space: nowrap; } .soft:hover:not(:disabled) { background: #ffffff2b; } .soft.lime { background: #8CFFA62E; font-weight: 700; } .duo .soft { flex: 1; }
  .fig { display: flex; align-items: baseline; gap: 10px; margin-top: 12px; } .fig > b { font-size: 48px; font-weight: 800; line-height: 1; } .fig span { font-size: 14.5px; font-weight: 600; color: #C4D8CA; } .fig strong { display: block; font-size: 17px; font-weight: 800; color: #FFC93C; }
  .punch { display: flex; flex-direction: column; gap: 6px; } .punch > div { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 16px; border-radius: 18px; background: #ffffff12; } .punch i { width: 10px; height: 10px; flex: none; border-radius: 5px; background: #3BE062; } .punch i.out { background: #B9CFC0; } .punch span { flex: 1; font-size: 14.5px; font-weight: 600; line-height: 1.25; } .punch small { display: block; font-size: 12px; font-weight: 500; color: #B9CFC0; } .punch b { font-size: 17px; font-weight: 800; } .punch .a-off { opacity: .7; } .punch .a-off b { text-decoration: line-through; } .punch .a-off i { background: #6F8377; } .punch .soft { height: 34px; }
  .wk { display: flex; align-items: baseline; justify-content: space-between; } .wk b { font-size: 17px; font-weight: 800; } .week { width: 100%; height: 84px; } .wd { display: flex; margin: 4px 0 14px; } .wd span { flex: 1; text-align: center; font-size: 12px; font-weight: 600; color: #C4D8CA; } .wd .a-bad { color: #FFC93C; }
  .a-table { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 14px 22px; } .a-table .a-head { flex: none; gap: 14px; } .tot { display: flex; align-items: center; gap: 12px; font-weight: 700; line-height: 1.3; } .tot b { font-size: 44px; font-weight: 800; line-height: 1; color: #8CFFA6; } .find { display: flex; align-items: center; gap: 10px; width: 240px; height: 46px; margin: 0; padding: 0 16px; border-radius: 23px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .find:focus-within { outline: 2px solid #8CFFA6; } .find input { flex: 1; min-width: 0; height: 40px; min-height: 0; padding: 0; border: 0; background: none; box-shadow: none; color: #fff; font-family: inherit; font-size: 15px; outline: none; } .exp { display: flex; align-items: center; gap: 8px; height: 46px; font-weight: 700; }
  .scroll { flex: 1; min-height: 0; margin-top: 4px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #ffffff40 transparent; } .a-grid { position: relative; height: 100%; display: flex; flex-direction: column; } .a-grid > canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .tr { position: relative; flex: 1; min-height: 0; max-height: 52px; display: grid; grid-template-columns: 178px repeat(var(--d), minmax(0, 1fr)) 80px; column-gap: 8px; align-items: center; } .wide .tr { column-gap: 4px; } .tr > b { overflow: hidden; text-overflow: ellipsis; text-align: right; font-size: 14px; font-weight: 700; white-space: nowrap; } .tr > b:last-child { text-align: center; font-size: 16px; font-weight: 800; } .th { flex: none; height: 38px; font-size: 13px; font-weight: 600; color: #C4D8CA; } .th span { text-align: center; white-space: nowrap; } .th span:first-child { text-align: right; } .th .now { color: #8CFFA6; font-weight: 800; } .cell { height: 34px; border-radius: 12px; font-size: 14.5px; font-weight: 800; text-shadow: 0 0 5px #00180A, 0 1px 3px #00180A; } .wide .cell { height: 36px; border-radius: 6px; } .cell:hover:not(:disabled) { box-shadow: 0 0 0 2px #8CFFA6; } .cell:disabled { opacity: .35 !important; } .cell span { color: #fff; }
  .msg { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 18px; border-radius: 22px; background: #7A1F1599; font-size: 14px; font-weight: 600; }
  @media (max-width: 1240px) { .a-chip { padding: 0 11px; } .a-chip b { font-size: 18px; } .a-big { margin-inline: 2px 4px; } }
  @media (prefers-reduced-motion: reduce) { .panel { animation: none; } }
</style>
