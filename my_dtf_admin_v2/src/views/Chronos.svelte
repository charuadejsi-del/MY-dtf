<script>
  // NEXUS CHRONOS — attendance reports and audited link correction (admin only). No effect on PIN clock-in or payroll.
  import { onMount, onDestroy } from 'svelte';
  import { sb, q, errMsg } from '../lib/sb.js';
  import { staff } from '../lib/store.js';
  import ChronosPersonnel from './ChronosPersonnel.svelte';
  import NexusPayroll from './NexusPayroll.svelte';
  import ChronosSmartSettings from './ChronosSmartSettings.svelte';
  import WorkforceDiscipline from './WorkforceDiscipline.svelte';
  import ChronosCorrect from '../components/ChronosCorrect.svelte';
  import AttendanceNav from '../components/AttendanceNav.svelte';
  import AttendanceStage from '../components/AttendanceStage.svelte';
  import PayrollStage from '../components/PayrollStage.svelte';
  import RewardStage from '../components/RewardStage.svelte';
  import { monthStart } from '../lib/payrollStage.js';
  import { stationDesktop } from '../lib/nexusStation.js';
  import { algeriaDay, chronosRoute } from '../lib/chronosPersonnel.js';
  import { time, dt, ymd } from '../lib/fmt.js';
  import { hm, shiftDay, personStatus, isLiveOpen, STATUS_LABEL, liveMinutes, daySummary, periodRows, anomalyLabel, NO_ACCOUNT, pinKey, linkDraft, activeLinkStaff, linkPayload, linkError, activeChronosRoster, currentLinkName, auditPeriod, chronosWeekday, chronosTime, auditBreakMinutes, timelineHour, timelineSpan, timelineTicks, timelinePosition, timelineBars, timelineSort, timelineRange, timelineSegments } from '../lib/chronosView.js';

  let today = algeriaDay();
  let route = chronosRoute(location.hash), payrollWorker = route.worker;
  let day = today, mode = route.mode, data = null, err = '', loading = false, now = Date.now();
  let period = null, periodDays = 7, openPin = null, events = null;
  let detail=null,detailEvents=[],detailError='',detailLoading=false,detailSeq=0,periodSearch='',reviewOnly=false;
  let seq = 0, fixing = null;
  // Site admin sur ordinateur : tubes 3D. Programme Windows et téléphone : page d'origine.
  const wideQuery = matchMedia('(min-width: 901px) and (pointer: fine), (min-width: 1101px)');
  let wide = wideQuery.matches, pick = null;
  const onWide = e => { wide = e.matches; };
  $: stage3d = wide && !stationDesktop(); $: onStage = stage3d && (mode === 'day' || mode === 'period');
  // Paie et récompenses en 3D, avec retour possible à l'ancienne page.
  let paySpan = { from: monthStart(today), to: today }, rewardView = 'scale', classic = false; try { classic = localStorage.getItem('mydtf.pay3d') === 'off'; } catch (_) { /* 3D par défaut */ }
  function setClassic(v) { classic = v; try { localStorage.setItem('mydtf.pay3d', v ? 'off' : 'on'); } catch (_) { /* valable jusqu'à la fermeture */ } }
  $: onMoney = stage3d && !classic && (mode === 'payroll' || mode === 'discipline');
  function stageRange(e) { if (e.detail.mode === 'day') { mode = 'day'; day = today; } else { periodDays = e.detail.days; mode = 'period'; } }
  function stageMode(e) { if (e.detail === 'payroll') openPayroll(); else mode = e.detail; }
  let pins = null, drafts = {}, linkSaving = '', linkErrors = {}, linkNotice = '', linkLoadError = '';
  $: linkStaff = activeLinkStaff($staff);
  let identitySearch='', identityFilter='all', selectedIdentity='';
  $: linkedCount=(pins||[]).filter(p=>!!p.link).length;
  $: identityRows=(pins||[]).filter(p=>(identityFilter==='all'||(identityFilter==='linked'?!!p.link:!p.link))&&[p.pin,p.serial,currentLinkName(p,$staff)].some(v=>String(v??'').toLowerCase().includes(identitySearch.trim().toLowerCase())));
  $: if(!identityRows.some(p=>pinKey(p)===selectedIdentity)) selectedIdentity=identityRows.length?pinKey(identityRows[0]):'';

  async function loadPins() {
    const my = ++seq; loading = true; linkLoadError = ''; err = '';
    try {
      const rows = await q(sb.rpc('chronos_pins'));
      if (my !== seq) return;
      pins = rows || [];
      drafts = Object.fromEntries(pins.map(p => [pinKey(p), linkDraft(p)]));
      linkErrors = {};
    } catch (e) { if (my === seq) linkLoadError = linkError(e); }
    finally { if (my === seq) loading = false; }
  }
  function editLink(p, field, value) {
    const key = pinKey(p);
    drafts = { ...drafts, [key]: { ...drafts[key], [field]: value } };
    linkErrors = { ...linkErrors, [key]: '' }; linkNotice = '';
  }
  async function saveLink(p) {
    if (linkSaving || loading) return;
    const key = pinKey(p); let payload;
    try { payload = linkPayload(p, drafts[key], $staff); }
    catch (e) { linkErrors = { ...linkErrors, [key]: linkError(e) }; return; }
    if (!window.confirm('هل تؤكد تصحيح ربط هذا الرقم على كامل فترة الربط الحالية؟ لن تتغير الأجور.')) return;
    linkSaving = key; linkNotice = ''; linkErrors = { ...linkErrors, [key]: '' };
    try {
      await q(sb.rpc('chronos_link_correct', payload));
      linkNotice = 'تم حفظ الربط. أُعيد تحميل البيانات من الخادم.';
      data = null; period = null;
      await loadPins();
      if (linkLoadError) linkNotice = 'تم حفظ الربط، لكن تعذّر تحديث القائمة. اضغط تحديث.';
    } catch (e) { linkErrors = { ...linkErrors, [key]: linkError(e) }; }
    finally { linkSaving = ''; }
  }

  async function loadDay() {
    const my = ++seq; loading = true; err = '';
    try { const d = await q(sb.rpc('chronos_dashboard', { p_day: day })); if (my === seq) data = d; }
    catch (e) { if (my === seq) err = errMsg(e); }
    finally { if (my === seq) loading = false; }
  }
  async function loadPeriod() {
    const my = ++seq; loading = true; err = '';
    try {
      const days = Array.from({ length: periodDays }, (_, i) => shiftDay(day, i - periodDays + 1));
      const res = await Promise.all(days.map(d => q(sb.rpc('chronos_dashboard', { p_day: d }))));
      if (my === seq) period = res.map(r => ({ day: r.day, roster: r.roster, anomalies:r.anomalies }));
    } catch (e) { if (my === seq) err = errMsg(e); }
    finally { if (my === seq) loading = false; }
  }
  async function toggleEvents(p) {
    if (openPin === p.pin) { openPin = null; events = null; return; }
    openPin = p.pin; events = null;
    try { events = await q(sb.rpc('chronos_events', { p_day: day, p_serial: p.serial, p_pin: p.pin })); }
    catch (e) { events = []; err = errMsg(e); }
  }
  function go(delta) { const next=shiftDay(day,delta*(mode==='period'?periodDays:1));day=next>today?today:next; }
  function closeDetail(){detailSeq++;detail=null;detailEvents=[];detailLoading=false;detailError='';}
  async function openDetail(r,d){closeDetail();const cell=r.days[d];detail={row:r,day:d,cell};if(!cell?.pins.length)return;const n=++detailSeq;detailLoading=true;try{const all=await Promise.all(cell.pins.map(p=>q(sb.rpc('chronos_events',{p_day:d,p_serial:p.serial,p_pin:p.pin})).then(items=>(items||[]).map(e=>({...e,pin:p.pin})))));if(n===detailSeq)detailEvents=all.flat().sort((a,b)=>String(a.at).localeCompare(String(b.at)));}catch(e){if(n===detailSeq)detailError=errMsg(e);}finally{if(n===detailSeq)detailLoading=false;}}
  function exportAudit(){if(!audit)return;const cell=x=>'"'+String(x??'').replace(/"/g,'""')+'"';const out=[['العامل','التاريخ','اليوم','الساعات المكتملة','الحالة'],...auditRows.flatMap(r=>audit.days.map(d=>[r.name,d,chronosWeekday(d),r.days[d]?hm(r.days[d].mins):'',!r.days[d]?'غير مربوط':r.days[d].review?'مراجعة':r.days[d].sessions.length?'مكتمل':'لا بصمة']))].map(r=>r.map(cell).join(';')).join('\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+out],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='chronos-audit-'+day+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

  $: day, mode, periodDays, (openPin = null), closeDetail(), (mode === 'people' || mode === 'payroll' || mode === 'smart-settings' || mode === 'discipline' ? (++seq, loading=false) : mode === 'links' ? loadPins() : mode === 'day' ? loadDay() : loadPeriod());
  // Local counter tick only; light refresh of today's view once a minute.
  let signalChannel=null, signalTimer=null;
  function signalRefresh() {
    clearTimeout(signalTimer);
    if(mode!=='day'||day!==today||document.hidden)return;
    signalTimer=setTimeout(()=>{if(loading){signalRefresh();return;}if(mode==='day'&&day===today&&!document.hidden)loadDay();},300);
  }
  function syncChronosRoute(){const r=chronosRoute(location.hash);if(location.hash==='#chronos'||location.hash==='#payroll'||location.hash.startsWith('#chronos/payroll')){mode=r.mode;payrollWorker=r.worker;}}
  function openPayroll(id=''){payrollWorker=id;mode='payroll';}
  onMount(()=>{wideQuery.addEventListener('change',onWide);window.addEventListener('hashchange',syncChronosRoute);signalChannel=sb.channel('chronos-admin-refresh').on('postgres_changes',{event:'UPDATE',schema:'public',table:'chronos_refresh_signal'},signalRefresh).subscribe();document.addEventListener('visibilitychange',signalRefresh);});
  const tick = setInterval(() => { now = Date.now();const next=algeriaDay(new Date(now));if(next!==today){if(day===today)day=next;today=next;} }, 30000);
  const refresh = setInterval(() => { if (mode === 'day' && day === today && !loading && !document.hidden) loadDay(); }, 60000);
  onDestroy(() => { clearInterval(tick); clearInterval(refresh);clearTimeout(signalTimer);wideQuery.removeEventListener('change',onWide);window.removeEventListener('hashchange',syncChronosRoute);document.removeEventListener('visibilitychange',signalRefresh);if(signalChannel)void sb.removeChannel(signalChannel);seq++; });

  $: roster = activeChronosRoster(data?.roster, $staff).map(p=>day===today?p:{...p,open_since:null});
  $: audit = period ? auditPeriod(period.map(r=>({...r,roster:activeChronosRoster(r.roster,$staff)}))) : null;
  $: auditRows=(audit?.rows||[]).filter(r=>String(r.name||'').toLocaleLowerCase().includes(periodSearch.trim().toLocaleLowerCase())&&(!reviewOnly||r.reviewDays>0));
  $: sum = daySummary(roster, now);
  $: station = data?.stations?.[0];
  $: total = roster.length || 1;
  $: timelineNow = day === today ? now : null;
  let tlFull = false;
  $: span = timelineRange(timelineSpan(roster, day, timelineNow), tlFull);
  $: tlRows = timelineSort(roster, now);
  $: ticks = timelineTicks(span);
  $: nowNear = t => nowH !== null && Math.abs(t - nowH) < (span.hi - span.lo) / 18;
  $: nowH = timelineNow === null ? null : timelineHour(timelineNow, day);
  $: alerts = roster.flatMap(p => { const st = personStatus(p, now); const out = []; for (const s of p.sessions) { if (s.state === 'anomaly' || (s.state === 'open' && !isLiveOpen({ open_since: s.in_at }, now))) out.push({ p, text: s.issue === 'too_long' ? `جلسة أطول من 12 ساعة (${time(s.in_at)} → ${time(s.out_at)})` : s.auto_in ? 'أكمل العمل بعد منتصف الليل ولم يبصم خروجه قبل 08:00' : `دخل ${time(s.in_at)} ولم يبصم خروجه` }); } if (!out.length && st === 'review') out.push({ p, text: 'حالة تحتاج مراجعة' }); return out; });
  const initials = n => String(n || '؟').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const HUES = ['#2FA463', '#5B9DF9', '#A78BFA', '#FB923C', '#2DD4BF', '#F472B6', '#FBBF24', '#818CF8'];
  const hue = k => HUES[[...String(k)].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length];
  const ring = (v, t) => { const c = 2 * Math.PI * 22; return `${c * Math.min(1, v / (t || 1))} ${c}`; };
  function fix(p) { fixing = { serial: p.serial, pin: p.pin, name: p.name, day }; }
  $: anomaliesByPin = (data?.anomalies || []).reduce((m, a) => ((m[a.pin] = m[a.pin] || []).push(a), m), {});
</script>

{#if stage3d}
<div class="cx-top" class:inner={!onStage && !onMoney}><AttendanceNav {mode} {periodDays} {day} {today} unlinked={data?.unlinked_events_7d || 0} busy={!!linkSaving} span={onMoney && mode === 'payroll' ? paySpan : null} tabs={onMoney && mode === 'discipline' ? [['scale', 'الميزان', rewardView === 'scale'], ['log', 'السجل', rewardView === 'log']] : null} on:span={e => (paySpan = e.detail)} on:tab={e => (rewardView = e.detail)} on:range={stageRange} on:day={e => (day = e.detail)} on:mode={stageMode}/></div>
{#if onStage}<AttendanceStage {data} {audit} {roster} {day} {today} {mode} {periodDays} {loading} {err} {now} bind:pick on:reload={() => (mode === 'day' ? loadDay() : loadPeriod())} on:payroll={e => openPayroll(e.detail)} on:export={exportAudit} on:open={e => { pick = e.detail; day = e.detail.day; mode = 'day'; }}/>{/if}
{#if onMoney && mode === 'payroll'}{#key payrollWorker}<PayrollStage from={paySpan.from} to={paySpan.to} {today} initialWorker={payrollWorker} on:span={e => (paySpan = e.detail)} on:mode={stageMode} on:classic={() => setClassic(true)}/>{/key}
{:else if onMoney}<RewardStage {today} view={rewardView} on:view={e => (rewardView = e.detail)} on:classic={() => setClassic(true)}/>
{:else if stage3d && classic && (mode === 'payroll' || mode === 'discipline')}<div class="row" style="justify-content:flex-end;margin-bottom:10px"><button class="btn quiet" on:click={() => setClassic(false)}>الشكل الجديد 3D</button></div>{/if}
{:else}
<div class="row between wrap" style="margin-bottom:12px;gap:8px">
  <div class="seg cx-nav">
    <button disabled={!!linkSaving} class:on={mode === 'day'} on:click={() => (mode = 'day')}>يوم</button>
    <button disabled={!!linkSaving} class:on={mode === 'period' && periodDays === 7} on:click={() => { mode = 'period'; periodDays = 7; }}>7 أيام</button>
    <button disabled={!!linkSaving} class:on={mode === 'period' && periodDays === 30} on:click={() => { mode = 'period'; periodDays = 30; }}>30 يومًا</button>
    <button disabled={!!linkSaving} class:on={mode === 'links'} on:click={() => (mode = 'links')}>ربط الأرقام بالعمال</button>
    <button disabled={!!linkSaving} class:on={mode === 'people'} on:click={() => (mode = 'people')}>إدارة العمال</button>
    <button disabled={!!linkSaving} class:on={mode === 'payroll'} on:click={() => openPayroll()}>الأجور والتسبيقات والتسديدات</button>
    <button disabled={!!linkSaving} class:on={mode === 'smart-settings'} on:click={() => (mode = 'smart-settings')}>إعدادات الأجور</button>
    <button disabled={!!linkSaving} class:on={mode === 'discipline'} on:click={() => (mode = 'discipline')}>المكافآت والانضباط</button>
  </div>
  {#if mode !== 'links' && mode !== 'people' && mode !== 'payroll' && mode !== 'smart-settings' && mode !== 'discipline'}<div class="row" style="gap:6px">
    <button class="btn quiet" on:click={() => go(-1)} aria-label="اليوم السابق">›</button>
    <input type="date" bind:value={day} max={today} class="ltr">
    <button class="btn quiet" on:click={() => go(1)} disabled={day >= today} aria-label="اليوم التالي">‹</button>
    {#if day !== today}<button class="btn quiet" on:click={() => (day = today)}>اليوم</button>{/if}
  </div>{/if}
</div>

{/if}

{#if !onStage && !onMoney}
{#if !stage3d && data && mode !== 'links' && mode !== 'people' && mode !== 'payroll' && mode !== 'smart-settings' && mode !== 'discipline'}
  <div class="card small" style="margin-bottom:12px">
    <div class="row between wrap">
      <span><b>محطة البصمة:</b> {#if station}{station.label} · <span class:teal={station.online} class:red={!station.online}>{station.online ? 'متصلة' : 'غير متصلة'}</span>{:else}<span class="red">غير مسجّلة</span>{/if}</span>
      <span class="chip">المصدر المالي: ZKTeco فقط</span>
    </div>
    {#if station}<div class="faint tiny" style="margin-top:4px">آخر اتصال: {dt(station.last_seen_at)} · آخر بصمة مستلمة: {dt(station.last_event_at)}{#if station.health} · في الانتظار: {(station.health.pending || 0) + (station.health.retry || 0)}{/if}</div>{/if}
  </div>
{/if}

{#if err}<div class="card red small" style="margin-bottom:12px">{err}</div>{/if}
{#if fixing}<ChronosCorrect target={fixing} onClose={() => (fixing = null)} onSaved={() => { if (mode === 'day') loadDay(); else if (mode === 'period') loadPeriod(); }}/>{/if}

{#if mode === 'discipline'}
  <WorkforceDiscipline/>
{:else if mode === 'smart-settings'}
  <ChronosSmartSettings/>
{:else if mode === 'payroll'}
  {#key payrollWorker}<NexusPayroll initialWorker={payrollWorker} onAttendance={d=>{day=d;mode='day';}}/>{/key}
{:else if mode === 'people'}
  <ChronosPersonnel onPayroll={openPayroll}/>
{:else if mode === 'links'}
  <div class="card small" style="margin-bottom:12px">
    <div class="row between wrap"><div><span class="identity-eyebrow">NEXUS CHRONOS · SIGNATURE</span><h2 class="identity-title">مركز ربط البصمات</h2></div><button class="btn quiet" disabled={loading || !!linkSaving} on:click={loadPins}>تحديث</button></div>
    <p class="faint small">اختر العامل الصحيح لكل رقم. التصحيح يشمل فترة الربط الحالية ويعيد بناء جلسات العرض؛ لا يغيّر الأجور أو نظام الحضور بالرمز PIN.</p>
    {#if linkNotice}<div role="status" class="teal small">{linkNotice}</div>{/if}
    {#if linkLoadError}<div role="alert" class="red small">{linkLoadError}</div>{/if}
  </div>
  {#if loading && !pins}<div class="spinner"></div>{:else if pins}
    <div class="identity-metrics">
      <div><small>معرفات البصمة</small><strong>{pins.length}</strong></div>
      <div><small>مرتبطة</small><strong class="identity-green">{linkedCount}</strong></div>
      <div><small>غير مرتبطة</small><strong class="identity-amber">{pins.length-linkedCount}</strong></div>
      <div><small>اكتمال الربط</small><strong>{pins.length?Math.round(linkedCount/pins.length*100):0}%</strong><progress max={Math.max(1,pins.length)} value={linkedCount} aria-label="اكتمال الربط"></progress></div>
    </div>
    <div class="cx-card identity-tools">
      <input bind:value={identitySearch} placeholder="بحث بالاسم أو رقم البصمة أو الجهاز" aria-label="بحث في البصمات" disabled={!!linkSaving}/>
      <div class="identity-filters" aria-label="تصفية البصمات">
        {#each [['all','الكل'],['linked','مرتبطة'],['unlinked','غير مرتبطة']] as [value,label]}
          <button type="button" class:identity-active={identityFilter===value} aria-pressed={identityFilter===value} disabled={!!linkSaving} on:click={()=>identityFilter=value}>{label}</button>
        {/each}
      </div>
    </div>
    <div class="identity-layout">
      <div class="identity-grid">
        {#each identityRows as p (pinKey(p))}
          <button type="button" class="identity-pin" class:identity-unlinked={!p.link} class:identity-active={selectedIdentity===pinKey(p)} aria-pressed={selectedIdentity===pinKey(p)} disabled={!!linkSaving} on:click={()=>selectedIdentity=pinKey(p)}>
            <small>{p.link?'مرتبط':'غير مربوط'}</small><strong dir="ltr">#{p.pin}</strong><b>{currentLinkName(p,$staff)}</b><small>{p.punches} سجل · {p.serial||'—'}</small>
          </button>
        {:else}<p class="faint">لا توجد نتائج مطابقة.</p>{/each}
      </div>
      <div class="cx-card cx-links identity-detail">
      {#each identityRows.filter(p=>pinKey(p)===selectedIdentity) as p (pinKey(p))}{@const key = pinKey(p)}{@const draft = drafts[key] || linkDraft(p)}{@const changed = draft.worker !== linkDraft(p).worker || (draft.worker === NO_ACCOUNT && draft.label !== linkDraft(p).label)}
        <div class="cx-lrow" class:dirty={changed}>
          <span class="cx-pin ltr">#{p.pin}</span>
          <span class="cx-name"><b>{currentLinkName(p,$staff)}</b><small>{p.last_at ? 'آخر بصمة ' + dt(p.last_at) : 'لا بصمات'}{#if p.link?.valid_from} · منذ {p.link.valid_from}{/if}</small></span>
          <span class="cx-count">{p.punches} سجل حضور</span>
          <span class="cx-sel">
            <select aria-label={'العامل للرقم ' + p.pin} value={draft.worker} disabled={loading || !!linkSaving} on:change={e => editLink(p, 'worker', e.currentTarget.value)}>
              <option value="" disabled>اختر العامل</option>
              {#if draft.worker && draft.worker !== NO_ACCOUNT && !linkStaff.some(s => s.id === draft.worker)}<option value={draft.worker} disabled>الحساب الحالي غير نشط</option>{/if}
              {#each linkStaff as s (s.id)}<option value={s.id}>{s.full_name}</option>{/each}
              <option value={NO_ACCOUNT}>بدون حساب</option>
            </select>
            {#if draft.worker === NO_ACCOUNT}<input aria-label={'اسم العامل للرقم ' + p.pin} maxlength="80" placeholder="اسم العامل" value={draft.label} disabled={loading || !!linkSaving} on:input={e => editLink(p, 'label', e.currentTarget.value)}>{/if}
            {#if linkErrors[key]}<small class="red" role="alert">{linkErrors[key]}</small>{/if}
          </span>
          <span>{#if changed}<button class="btn sm" disabled={loading || !!linkSaving || !draft.worker || (draft.worker === NO_ACCOUNT && !draft.label.trim())} on:click={() => saveLink(p)}>{linkSaving === key ? '…' : 'حفظ'}</button>{:else}<span class="cx-chip" class:acc={p.link?.worker_id}>{p.link?.worker_id ? 'حساب' : p.link ? 'بدون حساب' : 'غير مربوط'}</span>{/if}</span>
        </div>
      {:else}<div class="empty">اختر رقم بصمة لعرض بياناته وإدارة الربط.</div>{/each}
      </div>
    </div>
  {/if}
{:else if mode === 'day'}
  {#if !data && loading}<div class="spinner"></div>{:else if data}
    <div class="cx-kpis">
      {#each [['حاضر الآن', sum.present, 'var(--accent2)'], ['خرج', sum.out, 'var(--blue)'], ['لم يبصم', sum.absent, 'var(--red)'], ['يحتاج مراجعة', sum.anomalies, 'var(--amber)']] as [label, v, c]}
        <div class="cx-kpi"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="22" class="trk"/><circle cx="26" cy="26" r="22" stroke={c} stroke-dasharray={ring(v, total)} class="val"/></svg><div><small>{label}</small><b style="color:{c}">{v}<span> / {roster.length}</span></b></div></div>
      {/each}
    </div>

    {#if alerts.length}
      <div class="cx-alerts">
        {#each alerts as al}
          <div class="cx-alert"><span class="cx-av" style="background:{hue(al.p.pin)}">{initials(al.p.name)}</span><div class="grow"><b>{al.p.name}</b><small>{al.text} · لن يُحتسب هذا اليوم في الأجر حتى التصحيح</small></div><button class="btn warn" on:click={() => fix(al.p)}>صحّح</button></div>
        {/each}
      </div>
    {/if}

    <section class="cx-card">
      <div class="cx-head"><div><h3>الخط الزمني لليوم</h3><small class="faint">من يعمل الآن وكم عمل كل عامل اليوم</small></div><div class="row wrap" style="gap:8px">{#if nowH !== null}<span class="cx-nowpill"><i></i>الآن {chronosTime(timelineNow).slice(0, 5)}</span>{/if}<div class="seg cx-range" role="group" aria-label="مدى الخط الزمني"><button class:on={!tlFull} on:click={() => (tlFull = false)}>ساعات العمل</button><button class:on={tlFull} on:click={() => (tlFull = true)}>24 ساعة</button></div></div></div>
      <div class="cx-tl">
        <div class="cx-tl-row cx-tl-axis"><span class="cx-who faint tiny">العامل</span><div class="cx-lane">{#each ticks as t}{#if !nowNear(t)}<span class="cx-tick" class:first={t === span.lo} class:last={t === span.hi} style="right:{timelinePosition(t, span)}%">{String(t).padStart(2, '0')}:00</span>{/if}{/each}{#if nowH !== null && nowH >= span.lo && nowH <= span.hi}<span class="cx-nowtag" style="right:{timelinePosition(nowH, span)}%">الآن</span>{/if}</div><span class="cx-dur faint tiny">ساعات اليوم</span></div>
        {#each tlRows as p (p.serial + p.pin)}{@const st = personStatus(p, now)}{@const mins = p.sessions.length ? liveMinutes(p, now) : 0}
          <div class="cx-tl-row" class:review={st === 'review'}>
            <button class="cx-who" on:click={() => fix(p)} title="فتح بصمات اليوم">
              <span class="cx-av" class:off={st === 'absent'} style="background:{hue(p.pin)}">{initials(p.name)}</span>
              <span class="cx-name"><b>{p.name}</b><span class="cx-chip {st}"><i></i>{STATUS_LABEL[st]}{#if isLiveOpen(p, now)} · منذ {time(p.open_since)}{/if}</span><small>#{p.pin}{#if !p.has_account} · بدون حساب{/if}</small></span>
            </button>
            <div class="cx-lane">
              {#each ticks as t}<span class="cx-grid" style="right:{timelinePosition(t, span)}%"></span>{/each}
              {#if nowH !== null && nowH >= span.lo && nowH <= span.hi}<span class="cx-now" style="right:{timelinePosition(nowH, span)}%"></span>{/if}
              {#each timelineSegments(p, day, timelineNow, span) as b}<span class="cx-bar {b.kind}" class:over={b.over} class:pulse={b.kind === 'live' && b.tail} style="right:{b.right}%;width:{b.width}%" title={`${chronosTime(b.session.in_at).slice(0, 5)} → ${b.session.out_at ? chronosTime(b.session.out_at).slice(0, 5) : b.kind === 'live' ? 'الآن' : 'خروج غير مسجل'} · ${hm(b.minutes)}`}></span>{/each}
              {#if !p.sessions.length}<span class="cx-none">لا توجد بصمة اليوم</span>{/if}
            </div>
            <div class="cx-dur"><b class="ltr" class:amber={st === 'review'}>{p.sessions.length ? hm(mins) : '—'}</b>{#if mins > 480}<small class="cx-over ltr">+{hm(mins - 480)}</small>{/if}<span class="cx-goal" title="الهدف 8 ساعات"><i class:over={mins > 480} style="width:{Math.min(100, mins / 4.8)}%"></i></span></div>
          </div>
        {:else}<div class="empty">لا يوجد عمّال مربوطون بالآلة</div>{/each}
      </div>
      <div class="cx-legend cx-foot"><span><i class="done"></i>عمل</span><span><i class="live"></i>يعمل الآن</span><span><i class="over"></i>بعد 8 ساعات</span><span><i class="bad"></i>بصمة ناقصة</span><span class="tiny faint">اضغط على اسم العامل لعرض بصماته وتصحيحها · مرّر على الشريط لرؤية المدة · بتوقيت الجزائر</span></div>
    </section>
    {#if data.unlinked_events_7d > 0}<div class="cx-alert soft"><div class="grow"><b>بصمات غير مربوطة هذا الأسبوع: {data.unlinked_events_7d}</b><small>أرقام في الآلة غير مربوطة بعامل.</small></div><button class="btn quiet" on:click={() => (mode = 'links')}>الربط</button></div>{/if}
  {/if}
{:else}
  {#if loading}<div class="spinner"></div>{:else if audit}
    <div class="card" style="margin-bottom:12px">
      <div class="row between wrap"><div><h3>تدقيق الحضور · {periodDays} يوماً</h3><div class="faint small ltr">{audit.days[0]} — {audit.days[audit.days.length-1]}</div></div><button class="btn quiet" on:click={exportAudit}>تصدير CSV</button></div>
      <div class="grid g4"><div><small class="faint">مجموع الساعات المكتملة</small><h3>{hm(audit.totals.closed)}</h3></div><div><small class="faint">ساعات بلا ملاحظات</small><h3 class="teal">{hm(audit.totals.confirmed)}</h3></div><div><small class="faint">أيام للمراجعة</small><h3 class="red">{audit.totals.review}</h3></div><div><small class="faint">أيام بلا جلسات</small><h3>{audit.totals.noSession}</h3></div></div>
      <div class="row wrap"><input bind:value={periodSearch} placeholder="البحث عن عامل" aria-label="البحث في الحضور"/><label class="row small"><input type="checkbox" style="width:auto" bind:checked={reviewOnly}/> حالات المراجعة فقط</label></div>
      <p class="small faint">اضغط على أي تاريخ لعرض جميع الجلسات والبصمات الخام. لا تعتبر الأيام دون بصمة غياباً دون جدول عمل. الأوقات بتوقيت الجزائر.</p>
    </div>
    <div class="card table-wrap audit-table">
      <table><thead><tr><th>العامل</th>{#each audit.days as d}<th><div class="tiny">{chronosWeekday(d)}</div><div class="ltr tiny">{d.slice(5)}</div></th>{/each}<th>المكتمل</th><th>مراجعة</th><th>بلا جلسات</th></tr></thead><tbody>
        {#each auditRows as r (r.key)}
          <tr><td><b>{r.name}</b><div class="faint tiny">{r.pins.map(p=>'#'+p.pin).join('، ')}{!r.has_account?' · بدون حساب':''}</div></td>
          {#each audit.days as d}{@const c=r.days[d]}<td><button class="audit-day" class:worked={c?.sessions.length&&!c.review} class:review={c?.review} on:click={()=>openDetail(r,d)} title={chronosWeekday(d)+' '+d}><b class="ltr">{c?.mins?hm(c.mins):'—'}</b><small>{!c?'غير مربوط':c.review?'مراجعة':c.sessions.length?'مكتمل':'لا بصمة'}</small></button></td>{/each}
          <td class="ltr"><b>{hm(r.total)}</b></td><td>{r.reviewDays}</td><td>{r.noSession}</td></tr>
        {:else}<tr><td colspan={audit.days.length+4}>لا توجد نتائج</td></tr>{/each}
      </tbody></table>
    </div>
    {#if detail}
      <section class="card" style="margin-top:12px" aria-label="تفاصيل اليوم">
        <div class="row between wrap"><div><h3>{detail.row.name}</h3><b>{chronosWeekday(detail.day)} · {detail.day}</b></div>{#if detail.cell?.pins?.length}<button class="btn" on:click={() => { const pp = detail.cell.pins[0]; fixing = { serial: pp.serial, pin: pp.pin, name: detail.row.name, day: detail.day }; }}>صحّح هذا اليوم</button>{/if}<button class="btn quiet" on:click={closeDetail}>إغلاق التفاصيل</button></div>
        {#if detail.cell}
          <div class="grid g3"><div><small class="faint">المدة المكتملة</small><h3>{hm(detail.cell.mins)}</h3></div><div><small class="faint">الفواصل بين الجلسات</small><h3>{hm(auditBreakMinutes(detail.cell.sessions))}</h3></div><div><small class="faint">الحالة</small><h3>{detail.cell.review?'مراجعة':detail.cell.sessions.length?'مكتمل':'لا بصمة'}</h3></div></div>
          <h4>جلسات العمل</h4>
          {#each detail.cell.sessions as s}<div class="row between wrap audit-line"><span>#{s.pin} · <span class="ltr">{chronosTime(s.in_at)} → {chronosTime(s.out_at)}</span></span><b>{s.state==='closed'?hm(s.minutes):anomalyLabel(s.issue||'missing_out')}</b></div>{:else}<p class="faint small">لا توجد جلسات.</p>{/each}
          <h4>التنبيهات</h4>{#each detail.cell.anomalies as a}<div class="small" class:red={a.severity==='review'}>{anomalyLabel(a.kind)} · {chronosTime(a.ref_at)}</div>{:else}<p class="faint small">لا توجد تنبيهات مسجلة لهذا اليوم.</p>{/each}
          <h4>البصمات الخام</h4>{#if detailLoading}<div class="spinner"></div>{:else if detailError}<p class="red">{detailError}</p>{:else}{#each detailEvents as e}<div class="row between small audit-line"><span>#{e.pin} · {chronosTime(e.at)}</span><span>{e.source==='historical'?'من أرشيف الجهاز':e.source==='manual'?'تصحيح موثق':e.source==='auto'?'تلقائي عند منتصف الليل':'مباشر'}{e.ignored?' · ملغاة':''}</span></div>{:else}<p class="faint small">لا توجد بصمات خام في هذا اليوم.</p>{/each}{/if}
        {:else}<p>لا يوجد ارتباط صالح لهذا العامل في هذا التاريخ.</p>{/if}
      </section>
    {/if}
  {/if}
{/if}
{/if}

<style>
  .cx-links{padding:8px 16px}
  .cx-lrow{display:grid;grid-template-columns:56px minmax(140px,1.2fr) 70px minmax(180px,1.4fr) 90px;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid #1a2620}
  .cx-lrow.dirty{background:linear-gradient(90deg,transparent,#2FA46312)}
  .cx-lhead{font-size:.74rem;color:var(--faint);padding:6px 0}
  .cx-pin{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:var(--card2);border:1px solid var(--line2);font-weight:800}
  .cx-count{color:var(--muted);font-size:.85rem}
  .cx-sel{display:flex;flex-direction:column;gap:6px}.cx-sel select,.cx-sel input{width:100%;min-width:0}
  .cx-chip{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.72rem;border:1px solid var(--line2);color:var(--muted)}.cx-chip.acc{border-color:var(--accent-line);color:var(--accent3)}
  @media(max-width:800px){.cx-lrow{grid-template-columns:46px 1fr 90px}.cx-lrow .cx-count,.cx-lhead{display:none}.cx-sel{grid-column:1/-1}}

  .cx-top.inner{margin-bottom:16px}
  .cx-nav{flex-wrap:wrap}
  .cx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:14px}
  .cx-kpi{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:16px;background:linear-gradient(180deg,#131C17,#101914);border:1px solid var(--line)}
  .cx-kpi svg{width:52px;height:52px;transform:rotate(-90deg);flex-shrink:0}.cx-kpi .trk{fill:none;stroke:#1F2E25;stroke-width:5}.cx-kpi .val{fill:none;stroke-width:5;stroke-linecap:round;transition:stroke-dasharray .4s}
  .cx-kpi small{display:block;color:var(--muted);font-size:.78rem}.cx-kpi b{font-size:1.7rem;line-height:1.1}.cx-kpi b span{font-size:.8rem;color:var(--faint);font-weight:500}
  .cx-alerts{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
  .cx-alert{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid #FBBF2455;background:linear-gradient(90deg,#FBBF2414,#121B16)}
  .cx-alert.soft{border-color:var(--line);background:var(--card);margin-top:12px}
  .cx-alert small{display:block;color:var(--muted);font-size:.8rem}.cx-alert .grow{flex:1;min-width:0}
  .btn.warn{background:linear-gradient(180deg,#FCD34D,#F59E0B);color:#1a1204}
  .cx-card{background:linear-gradient(180deg,#131C17,#101914);border:1px solid var(--line);border-radius:16px;padding:16px}
  .cx-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px}.cx-head h3{margin:0}
  .cx-legend{display:flex;gap:12px;font-size:.75rem;color:var(--muted)}.cx-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-left:5px;vertical-align:middle}
  .cx-legend i.done,.cx-bar.done{background:var(--accent)}.cx-legend i.live,.cx-bar.live{background:var(--accent3)}.cx-legend i.bad,.cx-bar.bad{background:var(--amber)}
  .cx-tl{display:flex;flex-direction:column;min-width:0;container-type:inline-size}
  .cx-tl-row{display:grid;grid-template-columns:minmax(150px,230px) minmax(0,1fr) 96px;align-items:center;gap:12px;min-height:50px;border-bottom:1px solid #1a2620}
  .cx-tl-row.review{background:linear-gradient(90deg,transparent,#FBBF240a)}
  .cx-tl-axis{min-height:28px;border-bottom:1px solid var(--line2)}
  .cx-who{display:flex;align-items:center;gap:10px;background:none;border:0;color:inherit;text-align:right;padding:4px 0;cursor:pointer;min-width:0}
  .cx-who:hover b{color:var(--accent2)}
  .cx-av{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;font-size:.72rem;font-weight:800;color:#06140c;flex-shrink:0}
  .cx-name{display:flex;flex-direction:column;min-width:0}.cx-name b{font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cx-name small{font-size:.7rem;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .cx-lane{position:relative;height:100%;min-height:26px;min-width:0;overflow:hidden}
  .cx-tick{position:absolute;top:6px;transform:translateX(50%);font-size:.68rem;color:var(--faint)}
  .cx-tick.first{transform:none}.cx-tick.last{transform:translateX(100%)}
  .cx-grid{position:absolute;top:0;bottom:0;width:1px;background:#1a2620}
  .cx-now{position:absolute;top:2px;bottom:2px;width:2px;background:var(--red);border-radius:2px;box-shadow:0 0 8px #F05A5A88}
  .cx-bar{position:absolute;top:50%;height:12px;margin-top:-6px;border-radius:6px}.cx-bar.live{box-shadow:0 0 10px #A8E2BF66}
  .cx-dur{text-align:left;font-size:.92rem;display:flex;flex-direction:column;align-items:flex-end;gap:4px}
  .cx-foot{flex-wrap:wrap;margin-top:10px;align-items:center}.cx-legend i.over{background:#FF9F45}
  .cx-over{color:#FF9F45;font-size:.68rem;font-weight:700}
  .cx-goal{display:block;width:100%;max-width:90px;height:5px;border-radius:9px;background:#1d2c23;overflow:hidden;direction:ltr}
  .cx-goal i{display:block;height:100%;border-radius:9px;background:var(--accent)}.cx-goal i.over{background:linear-gradient(90deg,var(--accent) 80%,#FF9F45)}
  .cx-bar.over{background:#FF9F45}
  .cx-bar.done,.cx-bar.live,.cx-bar.bad{transition:width .6s ease}
  .cx-bar.pulse{background:linear-gradient(270deg,var(--accent),#8FF0B8);animation:cxpulse 1.6s ease-in-out infinite}
  .cx-bar.bad{background:repeating-linear-gradient(135deg,#FBBF2455 0 6px,transparent 6px 12px);border:1px dashed var(--amber)}
  @keyframes cxpulse{50%{box-shadow:0 0 0 4px #2FD07A2e}}
  .cx-none{position:absolute;inset:0;display:flex;align-items:center;padding-inline-start:12px;font-size:.7rem;color:var(--faint)}
  .cx-chip{display:inline-flex;align-items:center;gap:5px;width:max-content;max-width:100%;font-size:.68rem;padding:1px 8px;border-radius:999px;margin:2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .cx-chip i{width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
  .cx-chip.present{color:#5BE39A;background:#0F2A1B}.cx-chip.present i{box-shadow:0 0 0 3px #2FD07A33}
  .cx-chip.out{color:#8CC4F0;background:#14202A}.cx-chip.review{color:var(--amber);background:#2A2213}.cx-chip.absent{color:#9AA8A0;background:#1A1F1C}
  .cx-av.off{background:#26312B !important;color:#A9B7AF;border:1px solid #3A463F}
  .cx-nowpill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;background:#0F2A1B;border:1px solid #2FD07A55;color:#7FE0A5;font-weight:700;font-size:.8rem}
  .cx-nowpill i{width:8px;height:8px;border-radius:50%;background:#2FD07A;animation:cxblink 1.6s ease-in-out infinite}
  @keyframes cxblink{50%{opacity:.35}}
  .cx-nowtag{position:absolute;top:4px;transform:translateX(50%);font-size:.66rem;font-weight:800;background:var(--red);color:#1A0A0D;border-radius:6px;padding:0 6px}
  .cx-range button{padding:6px 12px;min-height:34px}
  .cx-tl-row:not(.cx-tl-axis):hover{background:#16221B}
  @media(prefers-reduced-motion:reduce){.cx-bar.pulse,.cx-nowpill i{animation:none}.cx-bar{transition:none}}
  @media(max-width:700px){.cx-av{display:none}}
  @container(max-width:700px){.cx-tl-row{grid-template-columns:minmax(0,min(120px,32%)) minmax(0,1fr) 64px;gap:6px}.cx-who .cx-av{display:none}}
  @container(max-width:540px){.cx-tick:not(.first):not(.last):nth-child(even){display:none}}
  @container(max-width:340px){.cx-tick:not(.first):not(.last):not(:nth-child(4n+1)){display:none}}
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--faint); }
  .dot.present { background: var(--teal); } .dot.absent { background: var(--red); } .dot.review { background: orange; }
  .wrap { flex-wrap: wrap; }
  input[type=date] { padding: 6px 8px; }
  .link-card { display: flex; flex-direction: column; gap: 8px; }
  .link-card select, .link-card input { width: 100%; min-width: 0; }
  .audit-table{overflow:auto}.audit-table th:first-child,.audit-table td:first-child{position:sticky;right:0;z-index:1;background:#14261f;min-width:140px}.audit-day{min-width:70px;padding:6px 4px;border:1px solid #3b4c43;border-radius:6px;color:inherit;background:transparent}.audit-day small{display:block;font-size:10px}.audit-day.worked{border-color:#397b53;background:#183f2b}.audit-day.review{border-color:#a76d24;background:#493820}.audit-line{padding:6px 0;border-bottom:1px solid #3b4c43}
  .identity-eyebrow{display:block;color:var(--accent3);font-size:.72rem;letter-spacing:.08em;font-weight:800}
  .identity-title{margin:4px 0}
  .identity-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:12px 0}
  .identity-metrics>div{background:var(--card);border:1px solid var(--line);border-radius:15px;padding:16px;display:flex;flex-direction:column;gap:5px}
  .identity-metrics strong{font-size:1.7rem}.identity-metrics small{color:var(--muted)}
  .identity-green{color:var(--accent3)}.identity-amber{color:var(--amber)}
  .identity-metrics progress{width:100%;height:6px;accent-color:var(--accent)}
  .identity-tools{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
  .identity-tools input{flex:1;min-width:160px}
  .identity-filters{display:flex;gap:6px;flex-wrap:wrap}
  .identity-filters button,.identity-pin{border:1px solid var(--line2);border-radius:10px;background:var(--card2);color:inherit;padding:9px 12px;cursor:pointer}
  .identity-filters button.identity-active,.identity-pin.identity-active{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
  .identity-layout{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:12px;align-items:start}
  .identity-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px}
  .identity-pin{display:flex;flex-direction:column;gap:7px;align-items:center;min-width:0;overflow:hidden;padding:14px 8px;background:linear-gradient(145deg,#142a1e,#101914)}
  .identity-pin strong{font-size:1.8rem;color:var(--accent3)}.identity-pin small{font-size:.72rem;color:var(--muted);overflow-wrap:anywhere}
  .identity-pin b{max-width:100%;font-size:.82rem;overflow-wrap:anywhere}.identity-pin.identity-unlinked{background:linear-gradient(145deg,#2b2416,#171912);border-color:#705829}
  .identity-pin.identity-unlinked strong{color:var(--amber)}
  .identity-pin:focus-visible,.identity-filters button:focus-visible{outline:2px solid var(--accent3);outline-offset:2px}
  .identity-detail{padding:16px;min-width:0}.identity-detail .cx-lrow{display:flex;align-items:stretch;flex-direction:column;border:0;gap:12px}
  .identity-detail .cx-name b,.identity-detail .cx-name small{white-space:normal;overflow-wrap:anywhere}
  .identity-detail .cx-count{display:block}.identity-detail .cx-pin{width:58px;height:58px;font-size:1.4rem}
  @media(max-width:850px){.identity-layout{grid-template-columns:1fr}.identity-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
