<script>
  // Paie en liasses de billets (site admin, ordinateur). Les montants viennent de dtf_payroll_preview ; les écritures sont les mêmes RPC que NexusPayroll, avec les mêmes confirmations.
  import '../stage3d.css';
  import { createEventDispatcher, onDestroy, onMount } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { me, staff, settings, toast, liveTick, board } from '../lib/store.js';
  import { ROLE } from '../lib/fmt.js';
  import { moneyCents, confirmAction } from '../lib/smartInput.js';
  import { avatarColor, machineNumbers } from '../lib/payrollDisplay.js';
  import { initials } from '../lib/attendanceDay.js';
  import { blank, rateAt, slipHtml } from '../lib/nexusPayroll.js';
  import { payrollTeam, personnelError, unifiedPayrollWorkers } from '../lib/chronosPersonnel.js';
  import { algiersClock } from '../lib/chronosCorrect.js';
  import { printHtml } from '../lib/printHtml.js';
  import { MoneyScene } from '../lib/moneyScene.js';
  import { addDays, batchItem, breakdown, dayCells, dayFraction, dayName, dayShort, hm, money, monthName, payable, settleArgs, sheetState, signed, spanName, stackParts, whole } from '../lib/payrollStage.js';
  import ChronosCorrect from './ChronosCorrect.svelte'; import Icon from './Icon.svelte';
  export let from, to, today, initialWorker = '';
  const out = createEventDispatcher();
  const FUNDS = [['reception', 'Caisse Réception'], ['vault1', 'Coffre-fort 01'], ['vault2', 'Coffre-fort 02']], METHODS = [['cash', 'نقداً'], ['transfer', 'تحويل'], ['other', 'أخرى']], ACTS = [['pay', 'ادفع'], ['adv', 'تسبيق'], ['rate', 'سعر الساعة'], ['log', 'السجل']];

  // --- Données
  let root, canvas, scene, ledger = blank(), workers = [], ready = false, readiness = null, treasury = false, archive = false, sheets = {}, report = null, err = '', busy = false, loadingAll = true, allSeq = 0, repSeq = 0, spanKey = '', lastAll = 0, alive = true;
  $: team = payrollTeam(workers, archive); $: stopped = payrollTeam(workers, true).length; $: active = payrollTeam(workers, false).length;
  async function refreshLedger() {
    try { const [l, t, d, r] = await Promise.all([rpc('dtf_payroll_state'), rpc('dtf_treasury_report'), rpc('chronos_personnel_directory'), rpc('chronos_payroll_readiness')]); if (!alive) return false; ledger = l; treasury = t.configured === true; workers = unifiedPayrollWorkers($staff, d); readiness = r; ready = true; return true; }
    catch (e) { ready = false; err = errMsg(e); return false; }
  }
  const sheet = async id => { try { return { p: await rpc('dtf_payroll_preview', { p_worker: id, p_from: from, p_to: to }) }; } catch (e) { return { err: errMsg(e) }; } };
  async function loadAll() {
    const n = ++allSeq, list = payrollTeam(workers, archive).map(w => w.id); let i = 0; loadingAll = true; lastAll = Date.now();
    await Promise.all(Array.from({ length: 5 }, async () => { while (i < list.length && n === allSeq) { const id = list[i++], v = await sheet(id); if (n === allSeq) sheets = { ...sheets, [id]: v }; } }));
    if (n === allSeq) loadingAll = false;
  }
  async function loadOne(id) { if (!id) return; const n = allSeq, k = spanKey, v = await sheet(id); if (n === allSeq && k === spanKey) sheets = { ...sheets, [id]: v }; }
  async function loadReport() { const n = ++repSeq; try { const v = await rpc('dtf_payroll_cost_report', { p_from: from, p_to: to }); if (n === repSeq) report = v; } catch (_) { if (n === repSeq) report = null; } }
  function restart() { sheets = {}; report = null; picked = new Set(); err = ''; scene?.replay(); void loadAll(); void loadReport(); }
  $: if (ready && spanKey !== [from, to, archive].join('|')) { spanKey = [from, to, archive].join('|'); restart(); }
  const tick = () => { if (!ready || busy) return; if (Date.now() - lastAll > 90000) void loadAll(); else void loadOne(sel); void loadReport(); };
  const unsub = liveTick.subscribe(() => { if (lastAll) tick(); });
  onMount(async () => { canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = 'position:fixed;inset:0;z-index:-1;width:100vw;height:100vh;pointer-events:none'; (document.querySelector('.shell') || document.body).append(canvas); scene = new MoneyScene(canvas, root, snapshot, v => (layout = v)); if (await refreshLedger() && initialWorker && payrollTeam(workers, false).some(w => w.id === initialWorker)) open(initialWorker); });
  onDestroy(() => { alive = false; allSeq++; repSeq++; unsub(); scene?.destroy(); canvas?.remove(); });

  // --- L'équipe
  const LABEL = { paid: 'دُفع له', rate: 'حدّد السعر', none: 'لا ساعات', stop: 'الدفع مقفل', over: 'كشف محفوظ', err: 'لم يُحمَّل', carry: 'تسبيق زائد', load: '' }, ALERT = new Set(['rev', 'rate', 'stop', 'err']);
  $: rows = team.map(w => {
    const s = sheets[w.id], rate = rateAt(ledger, w.id, to), st = sheetState(s, rate), p = s?.p || null, b = breakdown(p), partial = st === 'due' && b.paid > 0;
    return { id: w.id, w, name: w.full_name || '؟', rate, st, p, b, parts: stackParts(b), gross: (b?.gross || 0) / 100, due: b?.remaining || 0, label: st === 'due' ? (partial ? 'دُفع جزء' : money(rate) + (narrow ? '' : ' دج/س')) : st === 'rev' ? (b.review > 1 ? 'صحّح ' + b.review + ' أيام' : 'صحّح يوماً') : LABEL[st], top: st === 'paid' ? 'خالص' : b && b.gross > 0 ? whole(b.remaining) : '', can: st === 'due' && payable(p) && b.remaining > 0 };
  }).sort((a, b) => b.gross - a.gross || (a.rate == null) - (b.rate == null) || a.name.localeCompare(b.name));
  $: tally = rows.reduce((m, r) => ((m[r.st] = (m[r.st] || 0) + 1), m), {}); $: owed = rows.filter(r => r.due > 0); $: rest = owed.reduce((n, r) => n + r.due, 0); $: can = rows.filter(r => r.can); $: canSum = can.reduce((n, r) => n + r.due, 0);
  let filter = '';
  $: chips = [['paid', 'خالص'], ['rev', 'يحتاج تصحيحاً'], ['rate', 'بلا سعر ساعة'], ['stop', 'الدفع مقفل'], ['over', 'كشف محفوظ'], ['err', 'لم يُحمَّل'], ['none', 'بلا ساعات']].filter(c => tally[c[0]]); $: if (filter && filter !== 'owed' && !tally[filter]) filter = '';
  const hidden = r => !!filter && !(filter === 'owed' ? r.due > 0 : r.st === filter);

  // --- Paiement de plusieurs employés
  let bulk = false, picked = new Set(), method = 'cash', source = '', batchReq = null;
  $: chosen = can.filter(r => picked.has(r.id)); $: chosenSum = chosen.reduce((n, r) => n + r.due, 0); $: fundNeeded = treasury && method === 'cash'; $: noFund = fundNeeded && !source;
  $: origin = method !== 'cash' ? ' (' + METHODS.find(m => m[0] === method)[1] + ')' : fundNeeded && source ? ' من ' + FUNDS.find(f => f[0] === source)[1] : ' نقداً';
  const people = n => (n === 1 ? 'عامل واحد' : n === 2 ? 'عاملين' : n + (n < 11 ? ' عمال' : ' عاملاً'));
  function startBulk() { bulk = true; filter = ''; picked = new Set(can.map(r => r.id)); }
  function stopBulk() { bulk = false; picked = new Set(); }
  function tap(r) { if (!bulk) return open(r.id); if (!r.can) return; const s = new Set(picked); s.has(r.id) ? s.delete(r.id) : s.add(r.id); picked = s; }
  async function payBulk() {
    if (busy || !ready || !chosen.length || noFund) return; const list = chosen, total = chosenSum, items = list.map(r => ({ ...batchItem(r.p), method })), k = JSON.stringify([items, source]);
    if (!batchReq || batchReq.k !== k) batchReq = { k, items: items.map(x => ({ ...x, request: crypto.randomUUID() })) };
    if (!await confirmAction('هل دفعت فعلاً ' + money(total) + ' دج إلى ' + people(list.length) + origin + '؟ يُقفل كشف ' + spanName(from, to) + ' لكل واحد منهم.')) return;
    busy = true; err = '';
    try { const slips = await rpc('dtf_treasury_payroll_batch', { p_items: batchReq.items, p_source: fundNeeded ? source : null }); batchReq = null; stopBulk(); toast('سُجّل الدفع لـ ' + people(slips.length) + '. كل كشف جاهز للطباعة في سجل العامل.'); }
    catch (e) { err = errMsg(e); }
    await refreshLedger(); await Promise.all([loadAll(), loadReport()]); busy = false;
  }

  // --- Un employé
  let sel = '', act = 'pay', day = '', amountText = null, advText = '', advNote = '', advDay = '', rateText = '', rateDay = '', fixing = null, payReq = null, advReq = null;
  $: row = rows.find(r => r.id === sel) || null; $: if (sel && ready && workers.length && !team.some(w => w.id === sel)) sel = ''; $: b = row?.b; $: p = row?.p;
  function open(id) { sel = id; day = ''; amountText = null; advText = ''; advNote = ''; advDay = today; rateText = ''; rateDay = from; err = ''; act = rateAt(ledger, id, to) == null ? 'rate' : 'pay'; void loadOne(id); }
  function close() { sel = ''; scene?.replay(); }
  $: machines = row ? machineNumbers(row.id, $board) : []; $: roleText = row ? [ROLE[row.w.role] || row.w.role, machines.length ? 'آلة ' + machines.join(' و') : '', row.rate == null ? 'بلا سعر ساعة' : money(row.rate) + ' دج للساعة'].filter(Boolean).map(x => '\u2068' + x + '\u2069').join(' · ') : '';
  $: cells = row ? dayCells(p, from, to, today) : []; $: cur = cells.find(c => c.date === day) || cells.find(c => c.review) || [...cells].reverse().find(c => c.min && !c.off) || [...cells].reverse().find(c => !c.off) || null; $: L = cur?.line || null;
  $: bill = !b ? [] : [['g', 'ساعات عادية', hm(b.normalMin), money(b.base)], ['y', 'ساعات إضافية', hm(b.extraMin), money(b.extra)], ['m', 'منحة الوجبة', '', money(b.meal)], ...(b.disc || b.discMin ? [[b.disc < 0 ? 'r' : 'g', 'مكافآت ومخالفات', signed(b.discMin, hm(b.discMin)), signed(b.disc, money(b.disc))]] : []), ...(b.advance ? [['x', 'تسبيقات أخذها', b.carryIn ? 'منها مرحّل ' + money(b.carryIn) : (p.advances || []).length > 1 ? p.advances.length + ' مرات' : p.advances?.[0] ? dayShort(p.advances[0].date) : '', money(-b.advance)]] : []), ...(b.paid ? [['x', 'دُفع له من قبل', '', money(-b.paid)]] : [])];
  $: pipe = !L || !cur ? [] : (() => { const a = dayFraction(L.in, cur.date), z = dayFraction(L.out, cur.date); if (a == null) return []; if (z == null) return [[a, Math.min(1, a + .02), 'gold']]; const m = z - (z - a) * (cur.min ? cur.extra / cur.min : 0); return [[a, m, 'green'], [m, z, 'gold']]; })();
  const clock = v => (v ? algiersClock(v) : '');
  $: overlap = row?.st === 'over' ? (ledger.periods || []).filter(x => x.workerId === sel && x.from <= to && x.to >= from).sort((a, c) => (a.to < c.to ? 1 : -1))[0] : null;
  $: amount = amountText == null ? b?.remaining || 0 : moneyCents(amountText); $: okAmount = Number.isSafeInteger(amount) && amount > 0 && amount <= (b?.remaining || 0); $: locksText = p?.locked ? '' : 'بعد الدفع يُقفل كشف ' + spanName(from, to) + '، ولا تُدفع أيامه مرة ثانية.';
  $: parts = !b ? [] : [['كامل', null], ['النصف', Math.round(b.remaining / 20000) * 10000], ['10000', 1000000], ['20000', 2000000]].filter(x => x[1] == null || (x[1] > 0 && x[1] < b.remaining));
  $: adv = moneyCents(advText); $: okAdv = Number.isSafeInteger(adv) && adv > 0; $: newRate = moneyCents(rateText); $: okRate = Number.isSafeInteger(newRate) && newRate > 0 && !!rateDay;
  $: log = !row ? [] : [...(ledger.slips || []).filter(x => x.workerId === sel).map(x => ({ t: 'دفع أجر ' + spanName(x.from, x.to), at: String(x.at || '').slice(0, 10), v: x.amount, slip: x })), ...(ledger.advances || []).filter(x => x.workerId === sel).map(x => ({ t: 'تسبيق' + (x.note ? '، ' + x.note : ''), at: x.date, v: x.amount }))].sort((x, y) => (x.at < y.at ? 1 : -1));
  $: periods = !row ? [] : (ledger.periods || []).filter(x => x.workerId === sel);
  const say = e => { const t = personnelError(e); return t.startsWith('تعذّر تنفيذ العملية') ? errMsg(e) : t; };
  async function run(fn, args, msg) {
    if (busy || !ready) return false; busy = true; err = ''; let v = false;
    try { v = (await rpc(fn, args)) ?? true; } catch (e) { err = say(e); }
    await refreshLedger(); await Promise.all([loadOne(sel), loadReport()]); busy = false; if (v && msg) toast(msg); return v;
  }
  async function payOne() {
    const zero = row?.st === 'carry'; if (busy || !payable(p) || p.workerId !== sel || p.from !== from || p.to !== to || (!zero && (!okAmount || noFund))) return;
    const v = zero ? 0 : amount, args = settleArgs(p, v, method, fundNeeded && v > 0 ? source : null), k = JSON.stringify(args); if (!payReq || payReq.k !== k) payReq = { k, id: crypto.randomUUID() };
    if (!await confirmAction(zero ? 'تأكيد إغلاق كشف ' + row.name + ' دون دفع، وترحيل فائض التسبيق ' + money(b.carryOut) + ' دج؟' : 'هل سلّمت فعلاً ' + money(v) + ' دج إلى ' + row.name + origin + '؟ سيُسجَّل الدفع ويصدر الكشف.')) return;
    const slip = await run('dtf_treasury_payroll_settle', { ...args, p_request: payReq.id }, 'سُجّل الدفع'); if (!slip) return; payReq = null; amountText = null;
    if (await confirmAction('حُفظ كشف الأجر. هل تريد طباعته الآن؟')) print(slip);
  }
  async function giveAdvance() {
    if (busy || !okAdv || noFund) return; const args = { p_worker: sel, p_day: fundNeeded ? today : advDay || today, p_amount: adv, p_note: advNote.trim(), p_method: method, p_source: fundNeeded ? source : null }, k = JSON.stringify(args); if (!advReq || advReq.k !== k) advReq = { k, id: crypto.randomUUID() };
    if (!await confirmAction('هل سلّمت فعلاً تسبيقاً بقيمة ' + money(adv) + ' دج إلى ' + row.name + origin + '؟')) return;
    if (await run('dtf_treasury_payroll_advance', { ...args, p_request: advReq.id }, 'سُجّل التسبيق')) { advReq = null; advText = ''; advNote = ''; }
  }
  async function saveRate() { if (busy || !okRate) return; if (await run('chronos_personnel_rate', { p_kind: row.w.kind || 'account', p_id: sel, p_effective: rateDay, p_rate: newRate }, 'حُفظ سعر الساعة')) { rateText = ''; act = 'pay'; } }
  const print = s => printHtml(slipHtml(s, $settings?.workshop_name || 'debieb Graphic'));
  const printAccount = () => p && print({ ...p, previewOnly: true, workerName: p.workerName || row.name, id: '', at: new Date().toISOString(), previous: p.paid || 0, amount: 0, method: 'preview' });
  function csv() {
    const c = v => (v == null ? '' : v / 100), text = ['التاريخ;الدقائق;سعر الساعة (دج);الأجر (دج);مراجعة;دقائق عادية;دقائق إضافية;منحة الوجبة (دج);أجر إضافي (دج)', ...p.lines.map(x => [x.date, x.minutes, c(x.rate), c(x.amount), x.review ? 'نعم' : 'لا', x.normal_minutes ?? '', x.overtime_minutes ?? '', c(x.meal_amount), c(x.overtime_amount)].join(';'))].join('\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = 'payroll-' + p.from + '-' + p.to + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function key(e) { if (e.key !== 'Escape' || fixing || document.querySelector('dialog[open]')) return; if (bulk) stopBulk(); else if (sel) close(); }

  // --- Mise en page
  let winW = innerWidth, winH = innerHeight, layout = { unit: 0, nameB: 24, nameH: 40 }, colsW = 0;
  $: low = winH < 760; $: narrow = winW < 1240; $: macW = narrow ? 0 : low ? 196 : 268; $: cw = colsW / Math.max(1, rows.length);
  const split = n => String(n).trim().replace(/\s+/, '\n'), fit = (n, w) => Math.max(8.5, Math.min(12, (w - 5) / (Math.max(...split(n).split('\n').map(x => x.length)) * (/[A-Za-z]/.test(n) ? .74 : .56))));
  function snapshot() {
    if (sel && row) return { kind: 'one', key: sel + spanKey, person: { st: row.st, gross: row.gross, parts: row.parts }, days: cells, day: cur?.date, pipe, still: JSON.stringify([sel, cur?.date, cells.map(c => [c.min, c.extra, c.review, c.off]), pipe]) };
    const list = rows.map(r => ({ id: r.id, st: r.st, gross: r.gross, parts: r.parts, top: r.top, on: bulk && picked.has(r.id), dim: hidden(r) || (bulk && !r.can && r.st !== 'paid') }));
    return { kind: 'team', people: list, bulk, picked: chosen.length, still: JSON.stringify([list, bulk]) };
  }
</script>
<svelte:window bind:innerWidth={winW} bind:innerHeight={winH} on:keydown={key}/>
{#if fixing}<ChronosCorrect target={fixing} onClose={() => (fixing = null)} onSaved={() => { void loadOne(sel); void loadReport(); }}/>{/if}
<div class="s3 pay3" class:s3-low={low} bind:this={root}>
  {#if err}<p class="s3-msg" role="alert">{err}<span class="s3-sp"></span><button type="button" class="s3-btn" on:click={async () => { err = ''; if (await refreshLedger()) void loadAll(); }}>أعد المحاولة</button></p>{/if}
  {#if ready && readiness && !(readiness.sync_ready && readiness.verified_at)}<p class="s3-msg s3-info" role="status">مزامنة آلة البصمة غير مكتملة، والدفع مقفل حتى تكتمل.</p>{/if}
  {#if !row}
    <section class="p-stage" aria-label="أجور العمال" aria-busy={loadingAll}>
      <div class="p-head">
        <button type="button" class="p-big" aria-pressed={filter === 'owed'} on:click={() => (filter = filter === 'owed' ? '' : 'owed')}><b>{owed.length}</b><span><strong>{owed.length === 1 ? 'ينتظر أجره' : 'ينتظرون أجرهم'}</strong><small>من {rows.length} عاملاً{archive ? ' موقوفاً' : ''}</small></span></button>
        {#each chips as [id, t] (id)}<button type="button" class="p-chip" class:p-warn={ALERT.has(id)} class:p-on={filter === id} aria-pressed={filter === id} on:click={() => (filter = filter === id ? '' : id)}><b>{tally[id]}</b>{t}</button>{/each}
        <span class="s3-sp"></span>
        {#if stopped}<button type="button" class="s3-btn" aria-pressed={archive} on:click={() => { archive = !archive; stopBulk(); filter = ''; }}>{archive ? 'العمال النشطون ' + active : 'الموقوفون ' + stopped}</button>{/if}
        {#if report && winW >= 1360}<span class="p-sum"><small>الأجر المحتسب</small><b dir="ltr">{whole(report.gross)}</b></span><span class="p-sum" title="حسب تاريخ تسجيلها داخل الفترة"><small>التسبيقات</small><b dir="ltr">{whole(report.advances)}</b></span><span class="p-sum s3-amber" title="تسبيقات ودفعات سُلّمت نقداً داخل الفترة"><small>خرج نقداً</small><b dir="ltr">{whole(Number(report.cash_advances || 0) + Number(report.cash_payments || 0))}</b></span>{/if}
      </div>
      {#if macW}
        <div class="p-mac" data-mac style="width:{macW}px;bottom:{low ? -8 : -14}px"><div aria-live="polite"><b dir="ltr" style="font-size:{low ? 17 : 22}px">{loadingAll && !rest ? '…' : whole(bulk ? chosenSum : rest)}</b><span>{bulk ? 'المحدّد للدفع' : 'الباقي للدفع'}</span></div></div>
        {#if winH >= 850}<div class="p-legend"><p><i style="background:#3BD45F"></i>ساعات عادية</p><p><i style="background:#F0AC2E"></i>ساعات إضافية</p><p><i style="background:#DCEBDF"></i>منحة الوجبة</p><p><i class="p-gone"></i>أخذها من قبل</p>{#if layout.unit}<small>الرزمة الواحدة <span dir="ltr">{layout.unit}</span> دج</small>{/if}</div>{/if}
      {/if}
      {#if !rows.length}<p class="p-void">{ready ? 'لا يوجد عمال هنا' : err ? '' : 'جارٍ تحميل الأجور…'}</p>
      {:else}<div class="p-cols" data-cols bind:clientWidth={colsW} style="left:{macW ? macW + (low ? 10 : 18) : 0}px;grid-template-columns:repeat({rows.length},minmax(0,1fr));max-width:{rows.length * 170}px">
        {#each rows as r (r.id)}<button type="button" class="p-col" class:p-dim={hidden(r) || (bulk && !r.can)} aria-pressed={bulk ? picked.has(r.id) : undefined} aria-label="{r.name}{r.b ? '، الباقي ' + money(r.due) + ' دينار' : ''}، {r.label}" on:click={() => tap(r)}>
          <span class="p-nm" style="bottom:{layout.nameB}px;height:{layout.nameH}px;font-size:{fit(r.name, cw * .9)}px">{split(r.name)}</span>
          <span class="p-st"><em class:p-warn={ALERT.has(r.st)} class:s3-lime={r.st === 'paid'}>{bulk && picked.has(r.id) ? 'محدّد' : r.label}</em></span>
        </button>{/each}
      </div>{/if}
    </section>
    <section class="p-tray s3-glass" aria-label="دفع الأجور">
      {#if bulk}
        <button type="button" class="s3-btn s3-round" aria-label="ارجع" on:click={stopBulk}>✕</button>
        <div class="p-pickd"><b>{chosen.length ? people(chosen.length).replace('عاملين', 'عاملان') : 'لم تحدّد أحداً'}{#if chosen.length}، <span dir="ltr">{money(chosenSum)}</span> دج{/if}</b><button type="button" on:click={() => (picked = chosen.length === can.length ? new Set() : new Set(can.map(r => r.id)))}>{chosen.length === can.length ? 'ألغِ التحديد' : 'حدّد الكل'}</button></div>
        <div class="s3-well" role="group" aria-label="طريقة الدفع">{#each METHODS as [k, t]}<button type="button" class:s3-on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{t}</button>{/each}</div>
        <div class="s3-pick s3-sp" role="group" aria-label="من أين المال">{#if fundNeeded}{#each FUNDS as [k, t]}<button type="button" class:s3-on={source === k} aria-pressed={source === k} on:click={() => (source = k)}>{t}</button>{/each}{/if}</div>
        <button type="button" class="s3-btn s3-go" disabled={busy || !chosen.length || noFund} on:click={payBulk}>{busy ? 'جارٍ التسجيل…' : !chosen.length ? 'حدّد العمال' : noFund ? 'اختر من أين تدفع' : 'سجّل دفع ' + people(chosen.length)}</button>
      {:else}
        <div class="p-say"><b>{#if loadingAll && !can.length}جارٍ حساب الأجور…{:else if !can.length}لا أحد جاهز للدفع الآن{:else}{can.length === 1 ? 'عامل واحد جاهز للدفع، له' : can.length === 2 ? 'عاملان جاهزان للدفع، مجموعهما' : people(can.length) + ' جاهزون للدفع، مجموعهم'} <span dir="ltr">{money(canSum)}</span> دج{/if}</b><small>اضغط على رزمة عامل لترى كشفه، أو ادفع للجميع مرة واحدة</small></div>
        <button type="button" class="p-old" on:click={() => out('classic')}>الشكل القديم</button>
        <button type="button" class="s3-btn s3-go" disabled={!can.length || busy || loadingAll} on:click={startBulk}>ادفع للجميع</button>
      {/if}
    </section>
  {:else}
    <div class="p-bar">
      <div class="p-balls s3-scroll">{#each rows as r (r.id)}<button type="button" class="s3-ball" class:s3-dim={r.rate == null || r.st === 'none'} style="--c:{avatarColor(r.id)};{r.id === sel ? '--rw:3px;--ring:#8CFFA6' : ALERT.has(r.st) ? '--rw:2px;--ring:#FFC93C' : ''}" title={r.name} aria-label={r.name} aria-pressed={r.id === sel} on:click={() => open(r.id)}>{initials(r.name)}</button>{/each}</div>
      <span class="s3-sp"></span>
      <button type="button" class="s3-btn" disabled={!p} on:click={printAccount}><Icon name="invoice" size={19} stroke={1.9}/>كشف الحساب</button><button type="button" class="s3-btn" disabled={!p?.lines?.length} on:click={csv}>CSV</button><button type="button" class="s3-btn s3-round" aria-label="ارجع إلى كل العمال" on:click={close}>✕</button>
    </div>
    <div class="p-one">
      <div class="p-main">
        <div class="p-up">
          {#if !narrow}<div class="p-hero" data-hero></div>{/if}
          <section class="p-bill" aria-label="حساب الأجر">
            <h1 dir="auto">{row.name}</h1><small class="s3-soft">{roleText}</small>
            <div class="p-lines">{#each bill as [k, t, m, v]}<div><i class="k-{k}"></i><span>{t}</span><small dir="auto">{m}</small><b dir="ltr" class:s3-red={k === 'r'}>{v}</b></div>{:else}<p class="s3-soft">{row.st === 'load' ? 'جارٍ حساب الأجر…' : sheets[sel]?.err || ''}</p>{/each}</div>
            {#if b}<div class="p-rem"><span>{b.remaining || !b.gross ? 'الباقي له' : 'خالص'}</span><span><b dir="ltr" class:s3-lime={!b.remaining}>{money(b.remaining)}</b> دج</span></div>{/if}
          </section>
          {#if cur}<section class="p-day s3-glass" aria-label={dayName(cur.date)}>
            <div class="p-dh"><h2>{dayName(cur.date)}</h2><b dir="ltr">{cur.review ? '؟' : cur.min ? hm(cur.min) : ''}</b></div>
            {#if L}<canvas data-day aria-hidden="true"></canvas><div class="p-io"><span>دخول<b dir="ltr">{clock(L.in) || '؟'}</b></span><span>خروج<b dir="auto">{clock(L.out) || 'ناقص'}</b></span></div>
              {#if L.smart_policy}<div class="p-dl"><span>عادي<b dir="ltr">{hm(L.normal_minutes)}</b></span><span>إضافي<b dir="ltr">{hm(L.overtime_minutes)}</b></span><span>وجبة<b dir="ltr">{money(L.meal_amount)}</b></span></div>{/if}
            {:else}<p class="s3-soft p-none">{cur.friday ? 'يوم الجمعة، لا بصمة' : 'لا توجد بصمة في هذا اليوم'}</p>{/if}
            <div class="p-df"><b class="s3-amber">{L ? (L.amount == null ? (cur.review ? 'لا يُحسب قبل التصحيح' : 'بلا سعر ساعة') : money(L.amount) + ' دج') : ''}</b>{#if !p?.locked && !cur.off}<button type="button" class="s3-btn" class:s3-warn={cur.review} on:click={() => (fixing = { worker: sel, name: row.name, day: cur.date, rate: L?.rate ?? rateAt(ledger, sel, cur.date) })}>{cur.review ? 'أدخل ساعة الخروج' : L ? 'صحّح بصمات اليوم' : 'أضف بصمة ناقصة'}</button>{:else if p?.locked}<small class="s3-soft">كشف محفوظ</small>{/if}</div>
          </section>{/if}
        </div>
        {#if cells.length}<section class="p-month s3-glass" aria-label="أيام العمل"><canvas data-month aria-hidden="true"></canvas>
          <div class="p-mh"><h2>{from.slice(0, 7) === to.slice(0, 7) ? monthName(from) : spanName(from, to)}</h2>{#if b}<span class="s3-soft">{b.days === 1 ? 'يوم عمل واحد' : b.days === 2 ? 'يوما عمل' : b.days + (b.days < 11 ? ' أيام عمل' : ' يوم عمل')}، <b dir="ltr">{hm(b.minutes)}</b> ساعة</span>{/if}<span class="s3-sp"></span>{#if winW >= 1360}<small class="s3-soft">اضغط على يوم لتراه أو تصحّح بصماته</small>{/if}</div>
          <div class="p-days" style="grid-template-columns:repeat({cells.length},minmax(0,1fr))">{#each cells as c (c.date)}<button type="button" class:p-off={c.off} class:p-rev={c.review} class:p-fri={c.friday} aria-pressed={cur?.date === c.date} disabled={c.off} aria-label="{dayName(c.date)}، {c.review ? 'يحتاج تصحيحاً' : c.min ? hm(c.min) : 'لا بصمة'}" on:click={() => (day = c.date)}><span data-t style="height:{low ? 92 : 150}px"></span><b>{c.n}</b><small aria-hidden="true">{c.w}</small></button>{/each}</div>
        </section>{/if}
      </div>
      <aside class="p-panel s3-glass" aria-label="دفع وتسبيق">
        <div class="s3-well p-tabs" role="group" aria-label="ماذا تفعل">{#each ACTS as [k, t]}<button type="button" class:s3-on={act === k} aria-pressed={act === k} on:click={() => { act = k; err = ''; }}>{t}</button>{/each}</div>
        {#if act === 'pay' && row.st === 'due' && b}
          <div class="p-amt"><input dir="ltr" inputmode="decimal" autocomplete="off" aria-label="المبلغ المدفوع" value={amountText ?? money(b.remaining)} on:input={e => (amountText = e.currentTarget.value)}/><span>دج</span></div>
          <div class="s3-pick">{#each parts as [t, v]}<button type="button" class:s3-on={v == null ? amountText == null : amount === v} on:click={() => (amountText = v == null ? null : money(v))}>{t}</button>{/each}</div>
          <div class="s3-well" role="group" aria-label="طريقة الدفع">{#each METHODS as [k, t]}<button type="button" class:s3-on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{t}</button>{/each}</div>
          {#if fundNeeded}<h3>من أين المال</h3><div class="s3-pick p-funds">{#each FUNDS as [k, t]}<button type="button" class:s3-on={source === k} aria-pressed={source === k} on:click={() => (source = k)}>{t}</button>{/each}</div>{/if}
          <span class="s3-sp"></span><p class="p-note" class:s3-red={!okAmount}>{!okAmount ? (amount > b.remaining ? 'المبلغ أكبر من الباقي له' : 'اكتب مبلغاً صحيحاً') : b.remaining - amount > 0 ? 'يبقى له بعد الدفع ' + money(b.remaining - amount) + ' دج' : 'يأخذ أجره كاملاً'}</p>
          <button type="button" class="s3-btn s3-go" disabled={busy || !okAmount || noFund} on:click={payOne}>{busy ? 'جارٍ التسجيل…' : noFund ? 'اختر من أين تدفع' : 'سجّل دفع ' + (okAmount ? money(amount) + ' دج' : '')}</button>{#if locksText}<small class="s3-soft p-fine">{locksText}</small>{/if}
        {:else if act === 'pay'}
          <div class="p-mid">
            {#if row.st === 'paid'}<h2>أخذ أجره كاملاً</h2><p>الكشف محفوظ ولا يتغيّر. تجده للطباعة في السجل.</p><button type="button" class="s3-btn" on:click={() => (act = 'log')}>افتح السجل</button>
            {:else if row.st === 'rev'}<h2>{b.review === 1 ? 'يوم واحد يحتاج تصحيحاً' : b.review + ' أيام تحتاج تصحيحاً'}</h2><p>الدفع مقفل حتى تُصحَّح البصمة الناقصة.</p><button type="button" class="s3-btn s3-warn" on:click={() => (day = cells.find(c => c.review)?.date || day)}>اذهب إلى {dayShort(cells.find(c => c.review)?.date || to)}</button>
            {:else if row.st === 'rate'}<h2>لا يوجد سعر ساعة</h2><p>حدّد سعر ساعته أولاً ليُحسب أجره.</p><button type="button" class="s3-btn s3-warn" on:click={() => (act = 'rate')}>حدّد السعر</button>
            {:else if row.st === 'none'}<h2>لا ساعات في هذه الفترة</h2><p>لا توجد بصمات له من {spanName(from, to)}.</p>
            {:else if row.st === 'stop'}<h2>الدفع مقفل</h2><p>تأكّد أن بصمته مربوطة باسمه، وأن كل أيامه لها سعر ساعة، وأن الآلة متصلة.</p><button type="button" class="s3-btn" on:click={() => out('mode', 'links')}>افتح ربط البصمات</button>
            {:else if row.st === 'carry'}<h2>تسبيقاته أكبر من أجره</h2><p>لا يبقى له شيء. أغلق الكشف ليُرحَّل الفائض {money(b.carryOut)} دج إلى الفترة التالية.</p><button type="button" class="s3-btn s3-go" disabled={busy} on:click={payOne}>أغلق ورحّل الفائض</button>
            {:else if row.st === 'over'}<h2>الفترة فيها كشف محفوظ</h2><p>{overlap ? 'دُفع له كشف ' + spanName(overlap.from, overlap.to) + '.' : 'اختر فترة أخرى من الأعلى.'}</p>{#if overlap}{#if overlap.to < today}<button type="button" class="s3-btn s3-warn" on:click={() => out('span', { from: addDays(overlap.to, 1), to: today })}>احسب من {dayShort(addDays(overlap.to, 1))}</button>{/if}<button type="button" class="s3-btn" on:click={() => out('span', { from: overlap.from, to: overlap.to })}>اعرض الكشف المحفوظ</button>{/if}
            {:else if row.st === 'err'}<h2>تعذّر حساب أجره</h2><p>{sheets[sel]?.err}</p><button type="button" class="s3-btn" on:click={() => loadOne(sel)}>أعد المحاولة</button>{/if}
          </div>
        {:else if act === 'adv'}
          <div class="p-amt"><input dir="ltr" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="مبلغ التسبيق" bind:value={advText}/><span>دج</span></div>
          <div class="s3-pick">{#each [1000, 2000, 5000, 10000] as v}<button type="button" class:s3-on={adv === v * 100} on:click={() => (advText = String(v))}>{v}</button>{/each}</div>
          <div class="s3-well" role="group" aria-label="طريقة الدفع">{#each METHODS as [k, t]}<button type="button" class:s3-on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{t}</button>{/each}</div>
          {#if fundNeeded}<h3>من أين المال</h3><div class="s3-pick p-funds">{#each FUNDS as [k, t]}<button type="button" class:s3-on={source === k} aria-pressed={source === k} on:click={() => (source = k)}>{t}</button>{/each}</div>{:else}<input class="s3-in p-gap" type="date" aria-label="تاريخ التسبيق" bind:value={advDay} max={today}/>{/if}
          {#if !low}<input class="s3-in p-gap" aria-label="ملاحظة" placeholder="ملاحظة، اختيارية" maxlength="200" bind:value={advNote}/>{/if}
          <span class="s3-sp"></span><p class="p-note s3-soft">{okAdv && b && !p.locked ? (b.remaining - adv >= 0 ? 'يبقى له بعد التسبيق ' + money(b.remaining - adv) + ' دج' : 'التسبيق أكبر من الباقي له بـ ' + money(adv - b.remaining) + ' دج') : 'يُخصم من أجره عند الدفع'}</p>
          <button type="button" class="s3-btn s3-go" disabled={busy || !okAdv || noFund} on:click={giveAdvance}>{busy ? 'جارٍ التسجيل…' : !okAdv ? 'اكتب المبلغ' : noFund ? 'اختر من أين المال' : 'سجّل تسبيق ' + money(adv) + ' دج'}</button>
        {:else if act === 'rate'}
          <div class="p-amt p-step"><button type="button" class="s3-btn s3-round" aria-label="أنقص 10 دج" on:click={() => (rateText = money(Math.max(1000, (okRate ? newRate : row.rate || 30000) - 1000)))}><span dir="ltr">–10</span></button><input dir="ltr" inputmode="decimal" autocomplete="off" aria-label="سعر الساعة" placeholder={row.rate == null ? '0' : money(row.rate)} bind:value={rateText}/><button type="button" class="s3-btn s3-round" aria-label="زد 10 دج" on:click={() => (rateText = money((okRate ? newRate : row.rate || 29000) + 1000))}><span dir="ltr">+10</span></button></div>
          <div class="s3-pick">{#each [200, 250, 300, 350] as v}<button type="button" class:s3-on={newRate === v * 100} on:click={() => (rateText = String(v))}>{v}</button>{/each}</div>
          <h3>يبدأ من</h3><input class="s3-in" type="date" aria-label="تاريخ بداية السعر" bind:value={rateDay}/>
          <div class="p-old-rates s3-scroll">{#each [...(ledger.rates[sel] || [])].reverse() as r}<div><span class="s3-soft">منذ {dayShort(r.from)} {r.from.slice(0, 4)}</span><b>{money(r.rate)} دج</b></div>{/each}</div>
          <span class="s3-sp"></span><p class="p-note s3-soft">الكشوف المحفوظة لا تتغيّر.</p>
          <button type="button" class="s3-btn s3-go" disabled={busy || !okRate} on:click={saveRate}>{busy ? 'جارٍ الحفظ…' : okRate ? 'احفظ السعر ' + money(newRate) + ' دج' : 'اكتب السعر'}</button>
        {:else}
          <div class="p-log s3-scroll">
            {#each log as x}<div><span><b>{x.t}</b><small class="s3-soft">{dayShort(x.at)} {x.at.slice(0, 4)}</small></span><b dir="ltr">{money(x.v)}</b>{#if x.slip}<button type="button" class="s3-btn s3-round" aria-label="اطبع الكشف" on:click={() => print(x.slip)}><Icon name="machine" size={18} stroke={1.9}/></button>{/if}</div>{:else}<p class="s3-soft">لا دفعات ولا تسبيقات بعد.</p>{/each}
            {#if periods.length}<h3>كشوف محفوظة</h3>{#each periods as x}<button type="button" class="p-per" on:click={() => out('span', { from: x.from, to: x.to })}><span>{spanName(x.from, x.to)}</span><b dir="ltr">{money(x.gross)}</b></button>{/each}{/if}
          </div>
        {/if}
      </aside>
    </div>
  {/if}
</div>
<style>
  .p-stage { position: relative; flex: 1; min-height: 0; } .p-head { position: absolute; z-index: 1; inset: 0 0 auto; display: flex; align-items: center; gap: 8px; height: 60px; }
  .p-big { display: flex; align-items: center; gap: 12px; margin-inline: 6px 10px; border-radius: 20px; text-align: start; } .p-big b { font-size: 58px; font-weight: 800; line-height: 1; color: #8CFFA6; text-shadow: 0 0 34px #46FF7880; } .s3-low .p-big b { font-size: 46px; } .p-big strong { display: block; font-size: 19px; font-weight: 800; line-height: 1.25; white-space: nowrap; } .p-big small { font-size: 13.5px; color: #C4D8CA; }
  .p-chip { display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 15px; border-radius: 23px; background: #ffffff17; font-size: 14px; font-weight: 600; white-space: nowrap; transition: background .15s, transform .35s cubic-bezier(.3,1.7,.5,1); } .p-chip:hover { background: #ffffff2b; } .p-chip:active { transform: scale(.95); } .p-chip b { font-size: 21px; font-weight: 800; color: #8CFFA6; } .p-chip.p-warn { background: #FFC93C29; } .p-chip.p-warn b { color: #FFC93C; } .p-chip.p-on { background: #ffffff3d; }
  .p-sum { margin-inline-start: 18px; text-align: start; white-space: nowrap; } .p-sum small { display: block; font-size: 13px; color: #C4D8CA; } .p-sum b { display: block; font-size: 21px; font-weight: 800; line-height: 1.2; }
  .p-mac { position: absolute; left: -10px; aspect-ratio: 756 / 810; } .p-mac div { position: absolute; left: 24.5%; right: 24.5%; top: 36.3%; height: 17.6%; display: flex; flex-direction: column; align-items: center; justify-content: center; } .p-mac b { font-weight: 800; line-height: 1.1; white-space: nowrap; } .p-mac span { font-size: 12px; font-weight: 600; line-height: 1.3; color: #8CFFA6; white-space: nowrap; }
  .p-legend { position: absolute; left: 6px; top: 76px; width: 236px; font-size: 13px; font-weight: 600; } .p-legend p { display: flex; align-items: center; gap: 9px; height: 27px; } .p-legend i { width: 22px; height: 11px; border-radius: 3px; } .p-legend .p-gone { border: 1.5px dashed #ffffffa6; } .p-legend small { display: block; margin-top: 6px; font-size: 13px; color: #C4D8CA; }
  .p-cols { position: absolute; top: 62px; bottom: 0; right: 0; display: grid; } .p-col { position: relative; min-width: 0; border-radius: 22px; text-align: center; transition: opacity .3s; } .p-col.p-dim { opacity: .4; } .p-nm { position: absolute; left: 0; right: 0; display: grid; place-items: center; font-weight: 700; line-height: 1.2; white-space: pre-line; text-shadow: 0 1px 3px #000; } .p-col:hover .p-nm { color: #8CFFA6; } .p-st { position: absolute; bottom: 0; left: -8px; right: -8px; display: flex; justify-content: center; } .p-st em { padding: 2px 0; border-radius: 12px; font-size: 12px; font-weight: 700; font-style: normal; white-space: nowrap; color: #C4D8CA; } .p-st .s3-lime { color: #8CFFA6; } .p-st .p-warn { padding: 2px 8px; background: #FFC93C; color: #241A00; }
  .p-void { position: absolute; inset: 0; display: grid; place-items: center; font-size: 17px; font-weight: 600; }
  .p-tray { flex: none; min-height: 92px; display: flex; align-items: center; gap: 16px; padding: 0 20px 0 24px; padding: 0 24px 0 20px; } .s3-low .p-tray { min-height: 74px; } .p-say { flex: 1; min-width: 0; } .p-say b, .p-pickd b { display: block; font-size: 17px; font-weight: 800; } .p-say small { font-size: 13.5px; color: #C4D8CA; } .p-pickd { flex: none; min-width: 170px; } .p-pickd b { white-space: nowrap; } .p-pickd button { font-size: 13.5px; font-weight: 700; color: #8CFFA6; } .p-tray .s3-go { padding: 0 28px; } .p-old { padding: 8px 12px; border-radius: 16px; font-size: 13px; font-weight: 600; color: #C4D8CA; } .p-old:hover { color: #fff; background: #ffffff1a; }
  .p-bar { flex: none; display: flex; align-items: center; gap: 8px; height: 54px; } .p-balls { display: flex; gap: 8px; padding: 4px; overflow: auto hidden; }
  .p-one { flex: 1; min-height: 0; display: flex; gap: 12px; } .p-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; } .p-up { flex: 1; min-height: 0; display: flex; gap: 14px; } .p-hero { flex: 1; min-width: 120px; }
  .p-bill { width: 306px; flex: none; display: flex; flex-direction: column; justify-content: center; } .p-bill h1 { text-align: right; font-size: 23px; font-weight: 800; line-height: 1.25; overflow-wrap: anywhere; } .p-bill > small { font-size: 13.5px; font-weight: 600; } .p-lines { margin-top: 14px; } .p-lines div { display: grid; grid-template-columns: 16px auto minmax(0, 1fr) auto; align-items: center; gap: 8px; height: 38px; border-bottom: 1px solid #ffffff1f; } .p-lines span { font-size: 14px; font-weight: 600; white-space: nowrap; } .p-lines small { overflow: hidden; text-overflow: ellipsis; text-align: left; font-size: 12.5px; color: #C4D8CA; white-space: nowrap; } .p-lines b { min-width: 78px; text-align: right; font-size: 14.5px; font-weight: 800; } .p-lines i { width: 16px; height: 9px; border-radius: 2px; } .k-g { background: #3BD45F; } .k-y { background: #F0AC2E; } .k-m { background: #DCEBDF; } .k-r { background: #FF6B57; } .k-x { border: 1.5px dashed #ffffffa6; } .p-rem { display: flex; align-items: baseline; justify-content: space-between; margin-top: 12px; font-weight: 700; color: #C4D8CA; white-space: nowrap; } .p-rem > span:first-child { font-size: 15.5px; color: #F1F7F3; } .p-rem b { font-size: 31px; font-weight: 800; line-height: 1.1; color: #fff; } .p-rem .s3-lime { color: #8CFFA6; }
  .p-day { width: clamp(300px, 27vw, 392px); flex: none; align-self: center; padding: 18px; border-radius: 28px; } .p-dh { display: flex; align-items: baseline; justify-content: space-between; } .p-dh h2 { font-size: 17px; font-weight: 800; } .p-dh b { font-size: 27px; font-weight: 800; line-height: 1.15; } .p-day canvas { display: block; width: 100%; height: 44px; margin-top: 12px; } .p-io, .p-dl { display: flex; justify-content: space-between; margin-top: 8px; font-size: 12.5px; color: #C4D8CA; } .p-io b { display: block; font-size: 21px; font-weight: 800; line-height: 1.2; color: #fff; } .p-io span:last-child { text-align: left; } .p-dl { justify-content: flex-start; gap: 20px; margin-top: 14px; } .p-dl b { display: block; text-align: right; font-size: 15.5px; font-weight: 800; color: #fff; } .p-none { margin: 16px 0 4px; font-size: 14.5px; } .p-df { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 44px; margin-top: 12px; } .p-df b { font-size: 15.5px; font-weight: 800; }
  .p-month { position: relative; flex: none; padding: 12px 16px 10px; border-radius: 28px; } .p-month canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; } .p-mh { position: relative; display: flex; align-items: baseline; gap: 14px; height: 28px; } .p-mh h2 { font-size: 16px; font-weight: 800; } .p-mh span { font-size: 14px; } .p-mh b { color: #fff; } .p-mh small { font-size: 13px; }
  .p-days { position: relative; display: grid; margin-top: 6px; } .p-days button { display: flex; flex-direction: column; align-items: center; min-width: 0; border-radius: 12px; } .p-days span { width: 100%; } .p-days b { min-width: 22px; margin-top: 5px; padding: 1px 0; border-radius: 9px; text-align: center; font-size: 13px; font-weight: 700; } .p-days small { font-size: 12px; color: #A9BFB1; } .p-days .p-off { opacity: .4; } .p-days .p-fri b { color: #8FA698; } .p-days .p-rev b { color: #FFC93C; } .p-days button:hover:not(:disabled) b { background: #ffffff2b; } .p-days [aria-pressed=true] b, .p-days [aria-pressed=true]:hover b { color: #06240F !important; background: #8CFFA6 !important; }
  .p-panel { width: 372px; flex: none; display: flex; flex-direction: column; padding: 18px; animation: in .45s cubic-bezier(.2,.9,.25,1); } @keyframes in { from { transform: translateX(-50px); opacity: 0; } } .p-panel .s3-well { flex: none; } .p-panel .s3-well:not(.p-tabs) { margin-top: 14px; } .p-tabs button { padding: 0 9px; } .p-panel h3 { margin: 14px 4px 6px; font-size: 14px; font-weight: 700; } .p-funds button { padding: 0 3px; font-size: 12px; }
  .p-amt { flex: none; display: flex; align-items: center; justify-content: center; gap: 8px; height: 66px; margin: 14px 0 8px; border-radius: 28px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .p-panel .p-amt input { width: 200px; height: 100%; min-height: 0; padding: 0; border: 0; background: none; box-shadow: none; text-align: center; color: #fff; font: 800 34px/1 'Alexandria Nav', var(--font); } .p-amt input::placeholder { color: #C4D8CA80; } .p-amt span { font-weight: 700; color: #C4D8CA; } .p-amt.p-step { justify-content: space-between; padding: 0 8px; border-radius: 34px; } .p-amt.p-step input { width: 130px; } .p-amt .s3-round { width: 52px; height: 52px; border-radius: 26px; } .p-amt .s3-round span { color: #fff; }
  .p-gap { margin-top: 10px; } .p-note { margin: 8px 4px; font-size: 14px; font-weight: 600; } .p-fine { margin: 9px 4px 0; font-size: 12.5px; } .p-mid { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 8px; } .p-mid h2 { font-size: 21px; font-weight: 800; line-height: 1.3; } .p-mid p { margin-bottom: 10px; font-size: 14.5px; color: #C4D8CA; } .p-mid .s3-btn { height: 52px; border-radius: 26px; font-size: 15px; }
  .p-old-rates { margin: 12px 4px 0; } .p-old-rates div { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; } .p-log { flex: 1; display: flex; flex-direction: column; gap: 6px; margin-top: 14px; } .p-log > div, .p-per { flex: none; display: flex; align-items: center; gap: 10px; min-height: 58px; padding: 6px 16px; border-radius: 20px; background: #ffffff12; } .p-log span { flex: 1; min-width: 0; text-align: start; } .p-log span b { display: block; font-size: 14px; font-weight: 700; } .p-log small { font-size: 13px; } .p-log > div > b, .p-per b { font-size: 16.5px; font-weight: 800; } .p-per { min-height: 48px; font-size: 14px; font-weight: 600; } .p-per:hover { background: #ffffff24; }
  .s3-low .p-lines { margin-top: 6px; } .s3-low .p-lines div { height: 29px; } .s3-low .p-lines span, .s3-low .p-lines b { font-size: 13.5px; } .s3-low .p-bill h1 { font-size: 18px; } .s3-low .p-rem { margin-top: 6px; } .s3-low .p-rem b { font-size: 25px; } .s3-low .p-bill { width: 278px; } .s3-low .p-main { gap: 6px; } .s3-low .p-day { padding: 12px 18px; } .s3-low .p-day canvas { height: 26px; margin-top: 6px; } .s3-low .p-io { margin-top: 4px; } .s3-low .p-io b { font-size: 15px; } .s3-low .p-dl { margin-top: 4px; } .s3-low .p-df { margin-top: 4px; } .s3-low .p-panel { width: 344px; padding: 12px 18px; } .s3-low .p-amt { height: 52px; margin: 8px 0 6px; } .s3-low .p-panel .s3-well:not(.p-tabs) { margin-top: 8px; } .s3-low .p-panel h3 { margin: 6px 4px 4px; } .s3-low .p-panel .s3-go { min-height: 48px; } .s3-low .p-note { margin: 4px; } .s3-low .p-fine { margin-top: 5px; font-size: 12px; line-height: 1.3; } .s3-low .p-bar { height: 50px; }
  @media (max-width: 1360px) { .p-bill { width: 278px; } .p-panel { width: 344px; } } @media (max-width: 1239px) { .p-panel { width: 318px; } .p-day { width: 270px; } .p-funds button { font-size: 11px; } }
  @media (prefers-reduced-motion: reduce) { .p-panel { animation: none; } }
</style>
