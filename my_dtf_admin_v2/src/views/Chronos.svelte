<script>
  // NEXUS CHRONOS — attendance reports and audited link correction (admin only). No effect on PIN clock-in or payroll.
  import { onMount, onDestroy } from 'svelte';
  import { sb, q, errMsg } from '../lib/sb.js';
  import { staff } from '../lib/store.js';
  import ChronosPersonnel from './ChronosPersonnel.svelte';
  import NexusPayroll from './NexusPayroll.svelte';
  import { algeriaDay, chronosRoute } from '../lib/chronosPersonnel.js';
  import { time, dt, ymd } from '../lib/fmt.js';
  import { hm, shiftDay, personStatus, isLiveOpen, STATUS_LABEL, liveMinutes, daySummary, periodRows, anomalyLabel, NO_ACCOUNT, pinKey, linkDraft, activeLinkStaff, linkPayload, linkError, activeChronosRoster, currentLinkName } from '../lib/chronosView.js';

  let today = algeriaDay();
  let route = chronosRoute(location.hash), payrollWorker = route.worker;
  let day = today, mode = route.mode, data = null, err = '', loading = false, now = Date.now();
  let period = null, periodDays = 7, openPin = null, events = null;
  let seq = 0;
  let pins = null, drafts = {}, linkSaving = '', linkErrors = {}, linkNotice = '', linkLoadError = '';
  $: linkStaff = activeLinkStaff($staff);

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
      if (my === seq) period = res.map(r => ({ day: r.day, roster: r.roster }));
    } catch (e) { if (my === seq) err = errMsg(e); }
    finally { if (my === seq) loading = false; }
  }
  async function toggleEvents(p) {
    if (openPin === p.pin) { openPin = null; events = null; return; }
    openPin = p.pin; events = null;
    try { events = await q(sb.rpc('chronos_events', { p_day: day, p_serial: p.serial, p_pin: p.pin })); }
    catch (e) { events = []; err = errMsg(e); }
  }
  function go(delta) { day = shiftDay(day, delta); }

  $: day, mode, periodDays, (openPin = null), (mode === 'people' || mode === 'payroll' ? (++seq, loading=false) : mode === 'links' ? loadPins() : mode === 'day' ? loadDay() : loadPeriod());
  // Local counter tick only; light refresh of today's view once a minute.
  let signalChannel=null, signalTimer=null;
  function signalRefresh() {
    clearTimeout(signalTimer);
    if(mode!=='day'||day!==today||document.hidden)return;
    signalTimer=setTimeout(()=>{if(loading){signalRefresh();return;}if(mode==='day'&&day===today&&!document.hidden)loadDay();},300);
  }
  function syncChronosRoute(){const r=chronosRoute(location.hash);if(location.hash==='#chronos'||location.hash==='#payroll'||location.hash.startsWith('#chronos/payroll')){mode=r.mode;payrollWorker=r.worker;}}
  function openPayroll(id=''){payrollWorker=id;mode='payroll';}
  onMount(()=>{window.addEventListener('hashchange',syncChronosRoute);signalChannel=sb.channel('chronos-admin-refresh').on('postgres_changes',{event:'UPDATE',schema:'public',table:'chronos_refresh_signal'},signalRefresh).subscribe();document.addEventListener('visibilitychange',signalRefresh);});
  const tick = setInterval(() => { now = Date.now();const next=algeriaDay(new Date(now));if(next!==today){if(day===today)day=next;today=next;} }, 30000);
  const refresh = setInterval(() => { if (mode === 'day' && day === today && !loading && !document.hidden) loadDay(); }, 60000);
  onDestroy(() => { clearInterval(tick); clearInterval(refresh);clearTimeout(signalTimer);window.removeEventListener('hashchange',syncChronosRoute);document.removeEventListener('visibilitychange',signalRefresh);if(signalChannel)void sb.removeChannel(signalChannel);seq++; });

  $: roster = activeChronosRoster(data?.roster, $staff).map(p=>day===today?p:{...p,open_since:null});
  $: visiblePeriod = period ? periodRows(period.map(r=>({...r,roster:activeChronosRoster(r.roster,$staff)}))) : null;
  $: sum = daySummary(roster, now);
  $: station = data?.stations?.[0];
  $: anomaliesByPin = (data?.anomalies || []).reduce((m, a) => ((m[a.pin] = m[a.pin] || []).push(a), m), {});
</script>

<div class="row between wrap" style="margin-bottom:12px;gap:8px">
  <div class="seg">
    <button disabled={!!linkSaving} class:on={mode === 'day'} on:click={() => (mode = 'day')}>يوم</button>
    <button disabled={!!linkSaving} class:on={mode === 'period' && periodDays === 7} on:click={() => { mode = 'period'; periodDays = 7; }}>7 أيام</button>
    <button disabled={!!linkSaving} class:on={mode === 'period' && periodDays === 30} on:click={() => { mode = 'period'; periodDays = 30; }}>30 يومًا</button>
    <button disabled={!!linkSaving} class:on={mode === 'links'} on:click={() => (mode = 'links')}>ربط الأرقام بالعمال</button>
    <button disabled={!!linkSaving} class:on={mode === 'people'} on:click={() => (mode = 'people')}>إدارة العمال</button>
    <button disabled={!!linkSaving} class:on={mode === 'payroll'} on:click={() => openPayroll()}>الأجور والتسبيقات والتسديدات</button>
  </div>
  {#if mode !== 'links' && mode !== 'people' && mode !== 'payroll'}<div class="row" style="gap:6px">
    <button class="btn quiet" on:click={() => go(-1)} aria-label="اليوم السابق">›</button>
    <input type="date" bind:value={day} max={today} class="ltr">
    <button class="btn quiet" on:click={() => go(1)} disabled={day >= today} aria-label="اليوم التالي">‹</button>
    {#if day !== today}<button class="btn quiet" on:click={() => (day = today)}>اليوم</button>{/if}
  </div>{/if}
</div>

{#if data && mode !== 'links' && mode !== 'people' && mode !== 'payroll'}
  <div class="card small" style="margin-bottom:12px">
    <div class="row between wrap">
      <span><b>محطة البصمة:</b> {#if station}{station.label} · <span class:teal={station.online} class:red={!station.online}>{station.online ? 'متصلة' : 'غير متصلة'}</span>{:else}<span class="red">غير مسجّلة</span>{/if}</span>
      <span class="chip">الوضع: {data.mode === 'LEGACY' ? 'عرض فقط — بدون أثر على الأجور' : data.mode}</span>
    </div>
    {#if station}<div class="faint tiny" style="margin-top:4px">آخر اتصال: {dt(station.last_seen_at)} · آخر بصمة مستلمة: {dt(station.last_event_at)}{#if station.health} · في الانتظار: {(station.health.pending || 0) + (station.health.retry || 0)}{/if}</div>{/if}
  </div>
{/if}

{#if err}<div class="card red small" style="margin-bottom:12px">{err}</div>{/if}

{#if mode === 'payroll'}
  {#key payrollWorker}<NexusPayroll initialWorker={payrollWorker}/>{/key}
{:else if mode === 'people'}
  <ChronosPersonnel onPayroll={openPayroll}/>
{:else if mode === 'links'}
  <div class="card small" style="margin-bottom:12px">
    <div class="row between wrap"><b>ربط الأرقام بالعمال</b><button class="btn quiet" disabled={loading || !!linkSaving} on:click={loadPins}>تحديث</button></div>
    <p class="faint small">اختر العامل الصحيح لكل رقم. التصحيح يشمل فترة الربط الحالية ويعيد بناء جلسات العرض؛ لا يغيّر الأجور أو نظام الحضور بالرمز PIN.</p>
    {#if linkNotice}<div role="status" class="teal small">{linkNotice}</div>{/if}
    {#if linkLoadError}<div role="alert" class="red small">{linkLoadError}</div>{/if}
  </div>
  {#if loading && !pins}<div class="spinner"></div>{:else if pins}
    <div class="grid g3">
      {#each pins as p (pinKey(p))}{@const key = pinKey(p)}{@const draft = drafts[key] || linkDraft(p)}
        <div class="card link-card">
          <div class="row between wrap"><b>رقم ZKTeco <span class="ltr">{p.pin}</span></b><span class="chip">{p.punches} بصمة</span></div>
          <div class="faint tiny ltr">{p.serial}</div>
          <div class="small">أول بصمة: {dt(p.first_at)} <span class="faint">·</span> آخر بصمة: {dt(p.last_at)}</div>
          <div class="small">الربط الحالي: <b>{currentLinkName(p,$staff)}</b>{#if p.link?.valid_from}<div class="faint tiny">منذ {p.link.valid_from}</div>{/if}</div>
          <label class="small" for={'link-worker-' + key}>العامل</label>
          <select id={'link-worker-' + key} aria-label={'العامل للرقم ' + p.pin} value={draft.worker} disabled={loading || !!linkSaving} on:change={e => editLink(p, 'worker', e.currentTarget.value)}>
            <option value="" disabled>اختر العامل</option>
            {#if draft.worker && draft.worker !== NO_ACCOUNT && !linkStaff.some(s => s.id === draft.worker)}<option value={draft.worker} disabled>الحساب الحالي غير نشط</option>{/if}
            {#each linkStaff as s (s.id)}<option value={s.id}>{s.full_name}</option>{/each}
            <option value={NO_ACCOUNT}>بدون حساب</option>
          </select>
          {#if draft.worker === NO_ACCOUNT}<input aria-label={'اسم العامل للرقم ' + p.pin} maxlength="80" placeholder="اسم العامل" value={draft.label} disabled={loading || !!linkSaving} on:input={e => editLink(p, 'label', e.currentTarget.value)}>{/if}
          {#if linkErrors[key]}<div class="red small" role="alert">{linkErrors[key]}</div>{/if}
          <button class="btn" disabled={loading || !!linkSaving || !draft.worker || (draft.worker === NO_ACCOUNT && !draft.label.trim())} on:click={() => saveLink(p)}>{linkSaving === key ? 'جارٍ الحفظ…' : 'حفظ'}</button>
        </div>
      {:else}<div class="card empty">لا توجد أرقام بصمة مسجلة</div>{/each}
    </div>
  {/if}
{:else if mode === 'day'}
  {#if !data && loading}<div class="spinner"></div>{:else if data}
    <div class="grid g4" style="margin-bottom:14px">
      <div class="card"><div class="faint tiny">حاضر الآن</div><b class="teal">{sum.present}</b></div>
      <div class="card"><div class="faint tiny">خرج</div><b>{sum.out}</b></div>
      <div class="card"><div class="faint tiny">لم يبصم</div><b class="red">{sum.absent}</b></div>
      <div class="card"><div class="faint tiny">حالات للمراجعة</div><b>{sum.anomalies}</b></div>
    </div>
    <div class="grid g3">
      {#each roster as p (p.serial + p.pin)}{@const st = personStatus(p, now)}
        <div class="card">
          <div class="row between"><b>{p.name}</b><span class="dot {st}"></span></div>
          <div class="faint tiny">رقم ZKTeco {p.pin} · {STATUS_LABEL[st]}{#if !p.has_account} · بدون حساب{/if}</div>
          <div style="margin:8px 0;font-size:1.35em" class="ltr"><b>{hm(liveMinutes(p, now))}</b>{#if isLiveOpen(p, now)}<span class="teal tiny"> ● يعمل منذ {time(p.open_since)}</span>{:else if p.open_since}<span class="red tiny"> دخل {time(p.open_since)} ولم يبصم خروجه</span>{/if}</div>
          {#each p.sessions as s}
            <div class="small">
              <span class="ltr">{time(s.in_at)} → {s.out_at ? time(s.out_at) : '…'}</span>
              {#if s.state === 'closed'}<span class="faint"> · {hm(s.minutes)}</span>{:else if s.state === 'anomaly'}<span class="chip c-red">{anomalyLabel(s.issue)}</span>{:else if s.state === 'open' && !isLiveOpen({ open_since: s.in_at }, now)}<span class="chip c-red">{anomalyLabel('missing_out')}</span>{/if}
            </div>
          {:else}<div class="faint small">لا توجد بصمات في هذا اليوم</div>{/each}
          {#each (anomaliesByPin[p.pin] || []).filter(a => a.severity === 'info') as a}<div class="faint tiny">ⓘ {anomalyLabel(a.kind)} {time(a.ref_at)}</div>{/each}
          <button class="btn quiet tiny" style="margin-top:6px" on:click={() => toggleEvents(p)}>{openPin === p.pin ? 'إخفاء البصمات' : 'البصمات الخام'}</button>
          {#if openPin === p.pin}
            {#if !events}<div class="spinner"></div>{:else}
              {#each events as e}<div class="tiny ltr" class:faint={e.ignored}>{time(e.at)} · {e.source === 'historical' ? 'أرشيف' : e.source === 'manual' ? 'تصحيح' : 'مباشر'}{#if e.ignored} · مُلغاة{/if}</div>{:else}<div class="faint tiny">لا شيء</div>{/each}
            {/if}
          {/if}
        </div>
      {:else}<div class="card empty">لا يوجد عمّال مربوطون بالآلة</div>{/each}
    </div>
  {/if}
{:else}
  {#if !visiblePeriod && loading}<div class="spinner"></div>{:else if visiblePeriod}
    <div class="card table-wrap">
      <table><tbody>
        <tr><th>العامل</th>{#each visiblePeriod.days as d}<th class="ltr tiny">{d.slice(5)}</th>{/each}<th>المجموع</th></tr>
        {#each visiblePeriod.rows as r (r.key)}
          <tr><td><b>{r.name}</b><div class="faint tiny">#{r.pin}</div></td>
            {#each visiblePeriod.days as d}{@const c = r.days[d]}<td class="ltr tiny">{#if c?.mins}{hm(c.mins)}{:else}<span class="faint">—</span>{/if}{#if c?.review}<span class="red"> !</span>{/if}</td>{/each}
            <td class="ltr"><b>{hm(r.total)}</b></td></tr>
        {/each}
      </tbody></table>
      <div class="faint tiny" style="margin-top:8px">المجموع يحسب الفترات المكتملة فقط. علامة <span class="red">!</span> = يوم فيه حالة تحتاج مراجعة (خروج ناقص أو مدة غير طبيعية). هذه الأرقام للعرض فقط ولا تدخل في الأجور الآن.</div>
    </div>
  {/if}
{/if}

<style>
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--faint); }
  .dot.present { background: var(--teal); } .dot.absent { background: var(--red); } .dot.review { background: orange; }
  .wrap { flex-wrap: wrap; }
  input[type=date] { padding: 6px 8px; }
  .link-card { display: flex; flex-direction: column; gap: 8px; }
  .link-card select, .link-card input { width: 100%; min-width: 0; }
</style>
