<script>
  import UnlinkedJobs from '../components/UnlinkedJobs.svelte';
  import { countUp } from '../lib/motion.js';
  // Centre de contrôle de l'atelier : machines en direct, chaîne de production, activité, équipe.
  import { onDestroy, onMount } from 'svelte';
  import { coalescedRead } from '../lib/coalescedRead.js';
  import {readDashboard,dashboardDataTick} from '../lib/operationSync.js';
  import {desktopReads} from '../lib/desktopReadPolicy.js';
  import {quiet} from '../lib/quiet.js';
  import { errMsg } from '../lib/sb.js';
  import { sb, q, rpc } from '../lib/sb.js';
  import { me, staff, board, workshopTick, tv, openSheet, openModal, loadBoard, MSTATUS, liveOrphans, machinePrinting, machineLive } from '../lib/store.js';
  import { get } from 'svelte/store';
  import { da, m, num, pct, time, dur, minsSince, ymd, ROLE, STATUS, ACT, ltr } from '../lib/fmt.js';
  import ObjectBoard from '../components/ObjectBoard.svelte';
  import ControlMachine from '../components/ControlMachine.svelte';
  import MachineView from '../components/MachineView.svelte';
  import { sceneImage } from '../components/MachineScene.svelte';
  import Icon from '../components/Icon.svelte';
  import MachineSheet from './MachineSheet.svelte';
  import MachineForm from './MachineForm.svelte';
  import { openOrder } from '../lib/openOrder.js';
  import StageSheet from './StageSheet.svelte';
  import LinkPrinter from './LinkPrinter.svelte';
  import { services, machineSvc, machineSvcs, readiness } from '../lib/store.js';
  import { machineCardDisplay } from '../lib/machineCardDisplay.js';
  import { machineVariant, machineState, rememberPrint, layoutFilm, labelFilm, dayCurve, curvePath, tankLevel } from '../lib/machineScene.js';
  import { machineFacts } from '../lib/machineFacts.js';
  import { orderThumbs } from '../lib/thumbs.js';
  import { lightMotion } from '../lib/lightMotion.js';
  const light = lightMotion();

  let d = null, feed = [], clockNow = new Date(), readError='';
  const ck = setInterval(() => (clockNow = new Date()), 1000); onDestroy(() => clearInterval(ck));
  const STAGES = [
    { k: ['new'], t: 'جديدة', icon: 'inbox', limit: 60 },
    { k: ['in_design'], t: 'التصميم', icon: 'design', limit: 240 },
    { k: ['ready_to_print'], t: 'طابور الطباعة', icon: 'orders', limit: 180 },
    { k: ['printing'], t: 'تُطبع', icon: 'machine', limit: 90 },
    { k: ['printed', 'ready_pickup'], t: 'جاهزة', icon: 'check', limit: 1440 },
    { k: ['shipped'], t: 'عند التوصيل', icon: 'truck', limit: 4320 },
  ];

  async function load() {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const [ord, open, att, conv, stock, act] = await Promise.all([
      readDashboard('recent',()=>q(sb.from('dtf_orders').select('id,code,status,print_amount,billed_meters,created_at').gte('created_at', since))),
      readDashboard('pipeline',()=>q(sb.from('dtf_orders').select('id,code,status,billed_meters,updated_at,needs_confirmation,designer_id,printer_id,machine_id,ship_status,ship_status_raw,client:dtf_profiles!dtf_orders_client_id_fkey(full_name)').in('status', STAGES.flatMap(s => s.k)))),
      readDashboard('attendance',()=>q(sb.from('dtf_attendance').select('user_id,clock_in,clock_out,auto_closed,work_date').gte('work_date', ymd(new Date(Date.now() - 864e5))))),
      readDashboard('conversations',()=>q(desktopReads()?sb.from('dtf_conversations').select('*').order('last_at',{ascending:false}):sb.from('dtf_conversations').select('unread'))),
      readDashboard('stock',()=>q(sb.from('dtf_stock_summary').select('*').limit(1).maybeSingle())),
      readDashboard('activity',()=>rpc('dtf_activity', { p_limit: 30 })).catch(() => []),
      loadBoard(desktopReads()),
    ]);
    feed = act;
    const valid = ord.filter(o => !['rejected', 'cancelled'].includes(o.status));
    const today = valid.filter(o => new Date(o.created_at) >= t0);
    const days = [...Array(14)].map((_, i) => { const a = new Date(+t0 - (13 - i) * 864e5), b = new Date(+a + 864e5);
      const inD = valid.filter(o => { const c = new Date(o.created_at); return c >= a && c < b; });
      return { day: a.getDate(), date: a, v: inD.reduce((s, o) => s + +o.print_amount, 0), n: inD.length, today: i === 13 }; });
    const pipe = STAGES.map(s => { const items = open.filter(o => s.k.includes(o.status));
      const oldest = items.length ? Math.max(...items.map(o => minsSince(o.updated_at))) : 0;
      return { ...s, items, n: items.length, m: items.reduce((a, o) => a + +o.billed_meters, 0), oldest, load: items.length ? oldest / s.limit : 0 }; });
    const worst = pipe.slice(0, 4).reduce((a, b) => (b.load > a.load ? b : a), pipe[0]);
    const presentIds = att.filter(a => a.work_date === ymd(new Date()) && !a.clock_out);
    const team = presentIds.map(a => { const p = $staff.find(s => s.id === a.user_id) || {};
      const doing = p.role === 'designer' ? open.filter(o => o.status === 'in_design' && o.designer_id === p.id)
        : p.role === 'printer' ? open.filter(o => o.status === 'printing' && o.printer_id === p.id) : [];
      return { ...p, since: a.clock_in, doing }; });
    const unread = conv.reduce((s, c) => s + (+c.unread || 0), 0);
    const alerts = [], bd = $board || [], add = (id, lvl, icon, t, s, go, act) => alerts.push({ id, lvl, icon, t, s, go, act });
    const roll = x => () => openSheet(MachineSheet, { id: x.id, mode: 'roll', brief: true }), page = h => () => (location.hash = h);
    if (pipe[0].n) add('new', pipe[0].oldest > 60 ? 'bad' : 'warn', 'inbox', pipe[0].n === 1 ? 'طلبية تنتظر القبول' : pipe[0].n === 2 ? 'طلبيتان تنتظران القبول' : `${pipe[0].n} ${pipe[0].n < 11 ? 'طلبيات' : 'طلبية'} تنتظر القبول`, `أقدمها منذ ${dur(pipe[0].oldest)}`, 'وزّعها', () => openStage(pipe[0]));
    bd.filter(x => x.active && x.status === 'down').forEach(x => add('d' + x.id, 'bad', 'alert', `${x.name} معطّلة`, x.status_note || 'لا يمكنها الطباعة', 'افتحها', () => openSheet(MachineSheet, { id: x.id, brief: true })));
    bd.filter(x => x.active && !x.roll_code).forEach(x => add('n' + x.id, 'warn', 'roll', `لا يوجد رولو مركّب على ${x.name}`, 'لا يمكنها الطباعة قبله', 'ركّب رولو', roll(x)));
    bd.filter(x => x.active && x.roll_code && +x.roll_remaining <= +x.alert_m).forEach(x => add('r' + x.id, 'warn', 'roll', `رولو ${x.name} قارب على الانتهاء`, `بقي ${m(x.roll_remaining, 1)}`, 'بدّله', roll(x)));
    if (stock && +stock.rolls_in_stock === 0) add('stock', 'bad', 'stock', 'لا يوجد أي رولو احتياطي', 'سجّل شراء رولوات في المخزون', 'المخزون', page('stock'));
    open.filter(o => ['returned', 'attempt', 'hold'].includes(o.ship_status)).forEach(o => add('s' + o.id, o.ship_status === 'returned' ? 'bad' : 'warn', 'truck', `طلبية ${o.code}: ${o.ship_status === 'returned' ? 'طرد مرتجع' : o.ship_status === 'attempt' ? 'محاولة توصيل فاشلة' : 'طرد معلّق'}`, o.ship_status === 'attempt' ? 'اتصل بالزبون' : 'عند شركة التوصيل', 'افتحها', () => openOrder(o.id)));
    if (unread) add('chat', 'warn', 'chat', unread === 1 ? 'رسالة لم تُقرأ' : unread === 2 ? 'رسالتان لم تُقرآ' : `${unread} ${unread < 11 ? 'رسائل' : 'رسالة'} لم تُقرأ`, 'من الزبائن', 'اقرأها', page('chat'));
    att.filter(a => a.auto_closed).forEach(a => add('a' + a.user_id + a.work_date, 'warn', 'clock', `${$staff.find(s => s.id === a.user_id)?.full_name || '—'} نسي تسجيل الخروج`, a.work_date, 'راجعها', page('attendance')));
    get(liveOrphans).forEach(l => add('l' + l.printer_key, 'warn', 'machine', `${l.printer_name || l.printer_key} غير مربوطة بآلة`, 'ترسل قراءات من PrintExp', 'اربطها', () => openModal(LinkPrinter, { printer: l })));
    if (!bd.length) add('none', 'warn', 'machine', 'لم تُضف أي آلة بعد', 'أضف آلاتك ليعمل مركز التحكّم', 'أضف آلة', () => openModal(MachineForm));
    d = { open, today, revToday: today.reduce((s, o) => s + +o.print_amount, 0), nToday: today.length,
      rev30: valid.reduce((s, o) => s + +o.print_amount, 0), rev14: days.reduce((s, x) => s + x.v, 0), n14: days.reduce((s, x) => s + x.n, 0), days, max: Math.max(1, ...days.map(x => x.v)),
      pipe, worst: worst.load > 0.5 ? worst.t : null, team, alerts, stock, inWork: open.filter(o => o.status !== 'shipped').length };
  }
  const dashboardRead=coalescedRead(async()=>{await load();readError='';},{onError:e=>{readError=errMsg(e);}});
  $: $workshopTick, $dashboardDataTick, dashboardRead.request();
  onMount(()=>{const resume=()=>{if(!document.hidden)dashboardRead.request()};document.addEventListener('visibilitychange',resume);const fallback=desktopReads()?setInterval(()=>{if(!quiet())resume()},120000):null;return()=>{document.removeEventListener('visibilitychange',resume);if(fallback)clearInterval(fallback)}});
  onDestroy(()=>dashboardRead.dispose());
  const openStage = s => openSheet(StageSheet, { title: s.t, items: s.items, fresh: s.k[0] === 'new' });

  $: act = ($board || []).filter(x => x.active);
  // Machines : lecture réelle, état affiché, chiffres et film. Le film montre l'aperçu du fichier du client quand il existe.
  let shown = null, day = 13, art = {}, artKey = '', gone = false; onDestroy(() => (gone = true));
  const films = new Map(), prints = new Map();
  function filmOf(p, facts, imgs) {
    const key = JSON.stringify([p?.order ?? facts.order ?? null, facts.file, (imgs || []).map(i => i.url)]);
    if (!films.has(key)) { if (films.size > 60) films.clear(); const code = p?.order ?? facts.order; films.set(key, layoutFilm(imgs || []) || labelFilm(code != null ? 'MD ' + code : String(facts.file || '').replace(/\.[a-z0-9]{2,4}$/i, ''), p?.client || '')); }
    return films.get(key);
  }
  $: views = act.map(x => {
    const lv = machineLive(x, +clockNow), rd = readiness(x), display = machineCardDisplay(x, lv), printing = machinePrinting(x, +clockNow);
    const p = rememberPrint(prints.get(x.id), x, display), ids = $machineSvcs[x.id] || [$machineSvc[x.id] || 'dtf'];
    prints.set(x.id, p);
    const service = ids.map(id => ($services.find(v => v.id === id) || {}).name || id).join(' + ');
    const state = machineState(x, lv, rd, printing), facts = machineFacts(x, lv, display, p, printing, +clockNow), paused = lv.state === 'paused';
    const order = facts.order != null ? (d?.open || []).find(o => +o.code === +facts.order)?.id : null;
    const hint = printing && !x.roll_code ? rd.why : printing && lv.live_quality === 'ambiguous' ? 'قراءات غير متسقة أو متعددة النسخ' : display.active && lv.live_quality !== 'consistent' ? 'الأمتار حسب القراءة المتاحة، غير مؤكدة' : printing && !['running', 'idle'].includes(x.status) ? rd.why : '';
    return { x, live: lv, state, facts, printing, moving: printing && !lv.preparing, paused, service, hint, order, variant: machineVariant(x.name, ids[0] + ' ' + (($services.find(v => v.id === ids[0]) || {}).name || '')), film: (printing && !lv.preparing) || paused ? filmOf(p, facts, art[order]) : null };
  });
  $: loadArt(views.map(v => v.order).filter(Boolean).sort().join(','));
  async function loadArt(key) {
    if (key === artKey) return; artKey = key; if (!key) return;
    try { const next = await orderThumbs(key.split(',')); if (!gone) art = { ...art, ...next }; } catch (_) { /* sans aperçu : le numéro de la commande s'affiche sur le film */ }
  }
  $: big = shown && views.find(v => v.x.id === shown);
  $: trouble = views.filter(v => ['amber', 'red'].includes(v.state.tone) && !v.printing).length;
  $: calm = views.filter(v => v.state.tone === 'blue').length;
  $: curve = d ? curvePath(dayCurve(d.today, clockNow)) : null;
  $: pick = d ? d.days[day] : null;

  $: running = views.filter(v => v.printing).length;
  $: metersToday = act.reduce((s, x) => s + +x.meters_today, 0);
  $: wasteToday = act.reduce((s, x) => s + +x.waste_today, 0);
  $: m7 = views.map(v => ({ id: v.x.id, n: v.x.name, v: +v.x.meters_7d, img: sceneImage(v.variant, v.state) })); $: m7max = Math.max(1, ...m7.map(x => x.v));
  $: hh = String(clockNow.getHours()).padStart(2, '0') + ':' + String(clockNow.getMinutes()).padStart(2, '0');
  $: admin = $me?.role === 'admin';
  const feedIcon = f => f.kind === 'workshop' ? 'bolt' : f.kind.startsWith('machine') ? (f.kind === 'machine_roll' ? 'roll' : f.kind === 'machine_maintenance' ? 'wrench' : 'machine') : f.kind === 'client' ? 'user' : 'orders';
  const feedText = f => f.kind === 'workshop' ? `${ACT[f.to_status]}${f.note ? ' — ' + f.note : ''}` : f.kind === 'machine_roll' || f.kind === 'machine_maintenance' ? f.note : f.kind === 'machine_status' ? `${ACT[f.to_status] || ''}${f.note ? ' — ' + f.note : ''}` : `${ACT[f.to_status] || f.to_status}${f.order_code ? ' · طلبية ' + f.order_code : ''}${f.machine ? ' على ' + f.machine : ''}`;
</script>

{#if readError}<div class="notice bad small" role="alert">{readError} · {d?'آخر البيانات المحفوظة':'تعذّر تحميل لوحة القيادة'} <button class="btn quiet sm" on:click={()=>dashboardRead.request()}>إعادة المحاولة</button></div>{/if}
{#if !$tv}<UnlinkedJobs />{/if}

{#if !d}<div class="spinner"></div>{:else}
<div class="cc" class:screen={$tv} class:light>
  <section class="hero2" aria-label="الورشة الآن">
    <div class="tide" aria-hidden="true"><svg viewBox="0 0 1000 196" preserveAspectRatio="none"><path d={curve.area} fill="#2FA463" fill-opacity=".34"/><path d={curve.back} fill="#2FA463" fill-opacity=".3"/><path d={curve.line} fill="none" stroke="#7FE3AB" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><i style="left:{curve.x / 10}%;top:{curve.y / 1.96}%"></i></div>
    <div class="now"><b dir="ltr">{hh}</b><span>{clockNow.toLocaleDateString('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
    <div class="kpis">
      <div><span>مداخيل اليوم</span><b class="money" use:countUp={{ value: d.revToday, format: da }}></b><span>{num(d.nToday)} طلبية</span></div>
      <div><span>أمتار اليوم</span><b use:countUp={{ value: metersToday, format: v => m(v, 1) }}></b><span>هدر {m(wasteToday, 1)}</span></div>
      <div><span>في الإنتاج</span><b use:countUp={{ value: d.inWork, format: v => num(Math.round(v)) }}></b><span>طلبية مفتوحة</span></div>
    </div>
    <div class="globe" role="img" aria-label="{running} من {act.length} آلات تطبع"><i class="sea" style="height:{Math.max(9, act.length ? running / act.length * 100 : 0)}%"><svg class="wv back" viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg><svg class="wv" viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg></i><i class="shine"></i><div><b dir="ltr">{running}/{act.length}</b><span>آلات تطبع</span></div></div>
    <div class="scr"><button type="button" on:click={() => tv.update(v => !v)}><Icon name="tv" size={18}/>{$tv ? 'خروج' : 'وضع الشاشة'}</button><span>{d.revToday > 0 ? 'مداخيل اليوم ساعة بساعة' : 'لا مداخيل اليوم بعد'}</span></div>
  </section>

  {#if $tv}
    <div class="wall tvw">{#each views as v (v.x.id)}<ControlMachine {v} tv on:open={() => (shown = v.x.id)}/>{/each}</div>
  {:else}
  <ObjectBoard brief/>
  <div class="section-title t1">الآلات<span class="end row"><span class="muted small count">{num(running)} تطبع، {num(calm)} متصلة، {num(trouble)} تحتاج تدخّلك</span>{#if admin}<button class="btn ghost sm" on:click={() => openModal(MachineForm)}><Icon name="plus" size={16}/>آلة</button>{/if}</span></div>
  {#if act.length}
    <div class="wall">{#each views as v (v.x.id)}<ControlMachine {v} on:open={() => (shown = v.x.id)} on:roll={() => openSheet(MachineSheet, { id: v.x.id, mode: 'roll', brief: true })}/>{/each}</div>
  {:else}
    <button class="card empty addm" on:click={() => admin && openModal(MachineForm)}><Icon name="machine" size={34}/><div>لا توجد آلات بعد{admin ? '، اضغط لإضافة أول آلة' : ''}</div></button>
  {/if}

  <div class="section-title t1">سلسلة الإنتاج{#if d.worst}<span class="end chip c-red">الاختناق: {d.worst}</span>{/if}</div>
  <div class="chain">
    {#each d.pipe as s, i}
      {@const old = [...s.items].sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at)).slice(0, 2)}
      <button type="button" class="tank" class:hot={s.t === d.worst} class:warm={s.load > .5 && s.t !== d.worst} class:dry={!s.n} on:click={() => openStage(s)}>
        <i class="sea" style="height:{tankLevel(s.n, s.load)}%"><svg class="wv back" viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg><svg class="wv" viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg></i>
        <span class="tt"><span class="ico"><Icon name={s.icon} size={17}/></span><span class="grow"><span class="nm">{s.t}</span><small>{s.n ? `${m(s.m, 1)}، أقدمها ${dur(s.oldest)}` : 'فارغة'}</small></span><b>{s.n}</b></span>
        <span class="gap"></span>
        {#each old as o (o.id)}<span class="ord"><b dir="ltr">MD {o.code}</b><span class="who" dir="auto">{o.client?.full_name || ''}</span><span>{dur(minsSince(o.updated_at))}</span></span>{/each}
      </button>
      {#if i < d.pipe.length - 1}<svg class="pipe" class:run={s.n} width="30" height="24" viewBox="0 0 30 24" aria-hidden="true"><path d="M0 12h30" stroke="#24372B" stroke-width="14"/><path d="M0 12h30" stroke="#12241A" stroke-width="9"/><path class="flow" d="M30 12H0" stroke="#5CC98A" stroke-width="4" stroke-linecap="round"/></svg>{/if}
    {/each}
  </div>

  <div class="two">
    <section class="card pad">
      <div class="section-title"><div>المداخيل اليومية، آخر 14 يوماً<span class="sub">مبلغ الطباعة حسب يوم استلام الطلبية، دون المرفوضة والملغاة</span></div></div>
      <div class="sums"><div class="sel"><span>{day === 13 ? 'اليوم' : pick.date.toLocaleDateString('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long' })}، {num(pick.n)} طلبية</span><b>{da(pick.v)}</b></div><div><span>مجموع آخر 14 يوماً، {num(d.n14)} طلبية</span><b>{da(d.rev14)}</b></div><div><span>مجموع آخر 30 يوماً</span><b>{da(d.rev30)}</b></div></div>
      <div class="tubes" dir="ltr">{#each d.days as x, i}<button type="button" class:on={i === day} on:click={() => (day = i)} aria-pressed={i === day} aria-label="يوم {x.day}، {Math.round(x.v)} دج"><span class="val">{x.v ? ltr(x.v >= 1000 ? (x.v / 1000).toFixed(1) + 'k' : Math.round(x.v)) : ''}</span><span class="tb">{#if x.v}<i style="height:{Math.max(3, x.v / d.max * 90)}%"><svg class="wv" viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg></i>{/if}</span><small>{x.day}</small></button>{/each}</div>
    </section>
    <section class="card pad">
      <div class="section-title">تنبيهات<span class="end nb" class:ok={!d.alerts.length}>{d.alerts.length}</span></div>
      {#if d.alerts.length}<div class="als">{#each d.alerts as a (a.id)}<div class="al {a.lvl}"><Icon name={a.icon} size={21}/><div class="grow"><b>{a.t}</b><small>{a.s}</small></div><button type="button" on:click={a.act}>{a.go}</button></div>{/each}</div>
      {:else}<div class="empty calm"><Icon name="check" size={28}/><div>كل شيء على ما يرام</div></div>{/if}
    </section>
  </div>

  <div class="three">
    <section class="card pad"><div class="section-title">الفريق الآن<span class="end faint small">{num(d.team.length)} حاضر</span></div>
      {#each d.team as p}<div class="per"><span class="av">{(p.full_name || '?')[0]}</span><div class="grow"><b>{p.full_name || '—'}</b> <span class="faint tiny">{ROLE[p.role] || ''}</span><div class="small {p.doing.length ? 'green' : 'muted'}">{p.doing.length ? (p.role === 'designer' ? `يصمّم ${p.doing.map(o => 'MD ' + o.code).join('، ')}` : `يطبع ${p.doing.map(o => 'MD ' + o.code).join('، ')}`) : 'متاح'}</div></div><span class="faint tiny">منذ {time(p.since)}</span></div>
      {:else}<div class="empty">لم يسجّل أحد دخوله بعد</div>{/each}</section>
    <section class="card pad"><div class="section-title">النشاط المباشر</div>
      {#if feed.length}<div class="feed">{#each feed.slice(0, 14) as f}<div class="fi"><span class="fic k-{f.kind.split('_')[0]}"><Icon name={feedIcon(f)} size={17}/></span><div class="grow small"><b>{f.actor || (f.kind === 'client' ? 'زبون' : 'النظام')}</b> {feedText(f)}</div><span class="faint tiny">{dur(minsSince(f.at))}</span></div>{/each}</div>
      {:else}<div class="empty">لا يوجد نشاط بعد</div>{/if}</section>
    <section class="card pad wk"><div class="section-title">أمتار كل آلة، 7 أيام</div>
      <div class="ws">{#each m7 as w (w.id)}<button type="button" class="wr" on:click={() => (shown = w.id)}><span class="th" dir="ltr"><img src={w.img} alt="" loading="lazy" decoding="async"/></span><span class="grow"><span class="wt"><span dir="auto">{w.n}</span><b>{m(w.v, 1)}</b></span><span class="wb"><i style="width:{(w.v / m7max) * 100}%"></i></span></span></button>{:else}<div class="empty">—</div>{/each}</div>
      <div class="st"><span>الفيلم في المخزون <b>{m(d.stock?.total_remaining_m, 0)}</b></span><span>رولوات احتياطية <b class:red={+d.stock?.rolls_in_stock === 0}>{num(d.stock?.rolls_in_stock ?? 0)}</b></span></div></section>
  </div>
  {/if}
</div>
{#if big}<MachineView v={big} on:close={() => (shown = null)}/>{/if}
{/if}
<style>
  .cc { container-type: inline-size; display: flex; flex-direction: column; gap: 12px; }
  button { text-align: inherit; }
  .wv { position: absolute; left: 0; top: -9px; width: 200%; height: 10px; animation: drift 9s linear infinite; } .wv path { fill: var(--sea); } .wv.back { top: -13px; height: 14px; animation: drift 14s linear infinite reverse; } .wv.back path { fill: var(--sea2); }
  @keyframes drift { to { transform: translateX(-50%); } }
  .light .wv, .light .pipe.run .flow { animation: none; }
  .sea { position: absolute; left: 0; right: 0; bottom: 0; background: var(--sea); transition: height .8s; }
  .hero2 { position: relative; overflow: hidden; min-height: 86px; display: flex; align-items: center; gap: 22px; padding: 6px 20px; border-radius: 18px; border: 1px solid #2C4B3A; background: linear-gradient(265deg, #1F6B42, #3A3415 38%, #12281C 60%, #0E1D15); }
  .tide { position: absolute; left: 0; bottom: 0; top: 0; width: 1000px; -webkit-mask-image: linear-gradient(90deg, #000 42%, #0000 92%); mask-image: linear-gradient(90deg, #000 42%, #0000 92%); direction: ltr; } .tide svg { display: block; width: 100%; height: 100%; } .tide i { position: absolute; width: 8px; height: 8px; margin: -4px; border-radius: 50%; background: #fff; }
  .now, .kpis, .globe, .scr { position: relative; } .now b { display: block; font-size: 40px; font-weight: 600; line-height: 1.05; font-variant-numeric: tabular-nums; } .now span { font-size: 13px; color: #E1EBE5; }
  .kpis { display: flex; gap: 18px; } .kpis > div { padding-inline-start: 18px; border-inline-start: 1px solid #ffffff24; } .kpis span { display: block; font-size: 12px; line-height: 1.4; color: #D5E3DB; white-space: nowrap; } .kpis b { display: block; font-size: 21px; font-weight: 600; line-height: 1.3; color: #fff; white-space: nowrap; font-variant-numeric: tabular-nums; } .kpis b.money { color: #B9F0CF; }
  .globe { --sea: #1F7A4A; --sea2: #165A37; flex: none; width: 72px; height: 72px; border-radius: 50%; overflow: hidden; background: #08120CCC; box-shadow: inset 0 0 0 2px #7FE3AB66, inset 0 6px 14px #000a; } .shine { position: absolute; left: 16%; top: 12%; width: 33%; height: 17%; border-radius: 50%; background: #ffffff30; transform: rotate(-32deg); } .globe div { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; } .globe b { font-size: 21px; font-weight: 600; line-height: 1.1; } .globe span { font-size: 11px; line-height: 1.3; }
  .scr { margin-inline-start: auto; align-self: flex-start; margin-top: 8px; display: flex; flex-direction: row-reverse; align-items: center; gap: 12px; } .scr button { min-height: 34px; padding: 0 13px; border: 1px solid #ffffff2b; border-radius: 11px; background: #08120CB3; display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; } .scr button:hover { background: #12241AE6; } .scr span { font-size: 12px; color: #DCE6E0; }
  .t1 { margin: 2px 0 -4px; min-height: 30px; font-size: 15px; } .t1 .btn { padding: 4px 10px; }
  .wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, max(380px, calc((100% - 24px) / 3))), 1fr)); gap: 12px; }
  .screen { height: calc(100vh - 36px); gap: 16px; } .tvw { flex: 1; min-height: 0; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(320px, calc((100% - 32px) / 3))), 1fr)); grid-auto-rows: minmax(230px, 1fr); overflow-y: auto; }
  @media (min-height: 821px) { .screen .hero2 { min-height: 170px; gap: 28px; padding: 14px 34px; border-radius: 26px; } .screen .now b { font-size: 74px; } .screen .now span { font-size: 17px; } .screen .kpis { gap: 26px; } .screen .kpis > div { padding-inline-start: 26px; } .screen .kpis span { font-size: 15px; } .screen .kpis b { font-size: 32px; } .screen .globe { width: 132px; height: 132px; } .screen .globe b { font-size: 38px; } .screen .globe span { font-size: 14px; } }
  .addm { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--muted); border-style: dashed; }
  .chain { display: flex; align-items: stretch; }
  .tank { --sea: #1C5B3A; --sea2: #267A4E; --edge: #2F5140; position: relative; flex: 1 1 0; min-width: 0; min-height: 124px; overflow: hidden; display: flex; flex-direction: column; padding: 11px 12px 10px; border: 1px solid var(--edge); border-radius: 16px; background: #101914; transition: filter .15s, transform .1s; } .tank:hover { filter: brightness(1.12); } .tank:active { transform: scale(.985); }
  .tank.warm { --sea: #6E5312; --sea2: #94701A; --edge: #8D743E; } .tank.hot { --sea: #7A2A2A; --sea2: #A13B3B; --edge: #F05A5A; } .tank.dry { --sea: #16241C; --sea2: #122019; --edge: #1F2E25; }
  .tank > span { position: relative; } .tt { display: flex; align-items: center; gap: 9px; } .tt > b { font-size: 26px; font-weight: 600; line-height: 1; } .ico { flex: none; width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; background: #2FA46333; color: var(--accent3); } .warm .ico { background: #FBBF2433; color: #FFD873; } .hot .ico { background: #F05A5A40; color: #FFC2C2; }
  .nm { display: block; font-size: 14px; font-weight: 600; line-height: 1.35; } .tank small { display: block; font-size: 12px; line-height: 1.35; color: #C9D6CE; } .gap { flex: 1; min-height: 8px; }
  .ord { display: flex; align-items: center; gap: 7px; min-height: 23px; margin-top: 3px; padding: 0 7px; border-radius: 7px; background: #06100BA6; font-size: 12px; color: #C9D6CE; white-space: nowrap; } .ord b { color: #fff; } .who { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #DCE6E0; }
  .pipe { flex: none; width: 18px; align-self: flex-end; margin-bottom: 12px; } .flow { stroke-opacity: .25; stroke-dasharray: 7 9; } .pipe.run .flow { stroke-opacity: 1; animation: flow 1s linear infinite; } @keyframes flow { to { stroke-dashoffset: 16; } }
  .two { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: 12px; } .three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .pad { min-width: 0; padding: 13px 16px; border-radius: 16px; display: flex; flex-direction: column; } .pad .section-title { margin-bottom: 9px; font-size: 14.5px; } .pad .section-title .sub { font-size: 11.5px; }
  .sums { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; } .sums div { padding: 6px 12px; border-radius: 11px; background: #0E1612; border: 1px solid var(--line); } .sums span { font-size: 12px; color: var(--muted); } .sums b { display: block; font-size: 18px; font-weight: 600; line-height: 1.35; color: var(--accent2); white-space: nowrap; font-variant-numeric: tabular-nums; } .sums .sel { background: #7C6CF01f; border-color: #7C6CF066; } .sel span { color: #CFC8FF; } .sums .sel b { color: #fff; }
  .tubes { flex: 1; min-height: 168px; display: flex; gap: 8px; margin-top: 10px; } .tubes button { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; text-align: center; } .val { min-height: 17px; font-size: 11.5px; line-height: 17px; color: #DDD8FF; white-space: nowrap; } .tubes small { font-size: 12px; line-height: 1.35; color: var(--muted); }
  .tb { --sea: #6B5CD6; position: relative; flex: 1; overflow: hidden; border-radius: 11px; background: #0C1511; box-shadow: inset 0 0 0 1px #1F2E25; transition: box-shadow .2s; } .tb i { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, var(--sea), #352D73); transition: height .8s; } .tb .wv { top: -6px; height: 7px; animation: none; }
  .on .tb { --sea: #A99BFF; box-shadow: inset 0 0 0 2px #A99BFF; } .on .tb i { background: linear-gradient(180deg, var(--sea), #6F5FEA); } .on .wv, .tubes button:hover .wv { animation: drift 9s linear infinite; } .tubes .on small { color: #fff; }
  .nb { min-width: 23px; height: 23px; padding: 0 7px; border-radius: 12px; display: grid; place-items: center; background: #F05A5A; color: #fff; font-size: 12.5px; } .nb.ok { background: var(--accent); }
  .als { display: flex; flex-direction: column; gap: 7px; max-height: 314px; overflow-y: auto; } .al { flex: none; display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 5px 10px; border-radius: 12px; background: #FBBF2414; border: 1px solid #FBBF244d; color: var(--amber); } .al :global(svg) { flex: none; width: 18px; height: 18px; } .al b { display: block; font-size: 13px; line-height: 1.35; color: var(--text); overflow-wrap: anywhere; } .al small { display: block; font-size: 12px; line-height: 1.35; color: #C3D1C9; } .al button { flex: none; min-height: 32px; padding: 0 12px; border-radius: 10px; background: var(--amber); color: #06120B; font-size: 13px; font-weight: 700; } .al button:hover { filter: brightness(1.1); }
  .al.bad { background: #F05A5A1a; border-color: #F05A5A66; color: #FF8E8E; } .al.bad button { background: #FF9C9C; } .calm { margin: auto; color: var(--accent3); }
  .per { display: flex; align-items: center; gap: 10px; min-height: 46px; border-bottom: 1px solid #1C2A22; font-size: 13.5px; } .per:last-child { border: 0; } .per .small { font-size: 12.5px; } .av { flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: #2FA4632b; color: var(--accent3); font-weight: 700; }
  .feed { display: flex; flex-direction: column; gap: 2px; max-height: 250px; overflow-y: auto; } .fi { flex: none; display: flex; align-items: center; gap: 10px; min-height: 34px; } .fi .small { font-size: 13px; } .fic { flex: none; width: 27px; height: 27px; border-radius: 9px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent2); } .fic.k-machine { background: #34D39926; color: #6FE8B8; } .fic.k-client { background: #5B9DF926; color: #8DBBFF; }
  .ws { flex: 1; display: flex; flex-direction: column; gap: 2px; } .wr { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 34px; border-radius: 9px; } .wr:hover { background: #ffffff0a; } .th { position: relative; flex: none; width: 42px; height: 28px; border-radius: 7px; overflow: hidden; background: #0A140E; } .th img { position: absolute; left: -2px; top: -1px; width: 62px; height: 35px; max-width: none; } .wt { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; line-height: 1.35; } .wb { display: block; height: 6px; margin-top: 2px; border-radius: 3px; background: #1B2A22; overflow: hidden; } .wb i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(270deg, #2FA463, #82EDAC); transition: width .5s; }
  .st { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; border-top: 1px solid #22332A; margin-top: 8px; padding-top: 8px; font-size: 13px; color: var(--muted); } .st b { color: var(--text); } .st b.red { color: var(--red); }
  @container (max-width: 1240px) { .tide, .scr span { display: none; } .chain { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; } .pipe { display: none; } }
  @container (max-width: 1000px) { .two, .three { grid-template-columns: minmax(0, 1fr); } }
  @container (max-width: 700px) {
    .hero2 { flex-wrap: wrap; gap: 12px; padding: 14px 16px; } .now { flex: 1; } .kpis { order: 3; flex: 1 1 100%; gap: 10px; } .kpis > div { flex: 1; min-width: 0; padding: 0; border: 0; } .kpis b { font-size: 18px; } .kpis span { white-space: normal; } .scr { display: none; }
    .count { display: none; } .chain { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ord span:last-child { display: none; } .pad { padding: 13px 12px; } .sums { grid-template-columns: 1fr 1fr; } .sums .sel { grid-column: 1 / -1; } .sums b { font-size: 16px; } .tubes { gap: 4px; } .val { font-size: 10px; } .tb { border-radius: 7px; } .al button { min-height: 42px; } .wr, .fi { min-height: 42px; }
  }
</style>
