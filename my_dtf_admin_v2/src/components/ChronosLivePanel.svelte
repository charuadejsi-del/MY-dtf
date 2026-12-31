<script>
  // NEXUS CHRONOS LIVE — pointeuse ZKTeco intégrée au programme Windows (administrateur uniquement).
  // Le jeton de station reste dans le processus principal ; cette page n'envoie que la session admin.
  import { onMount, onDestroy } from 'svelte';
  import { sb, errMsg } from '../lib/sb.js';
  import { toast } from '../lib/store.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import { chronosColor, chronosError, ageText } from '../lib/chronosLive.js';

  const api = typeof window !== 'undefined' ? window.mydtfChronos : null;
  let st = null, form = null, busy = false, logs = null, conn = null, test = null, pilot = null, now = Date.now();
  const token = async () => (await sb.auth.getSession()).data?.session?.access_token || '';

  async function refresh() { try { st = await api.status(); if (!form) form = { ...st.config }; } catch (e) { /* program closing */ } }
  async function act(fn, done) {
    if (busy) return; busy = true;
    try { const r = await fn(await token()); if (r?.ok === false) toast(r.errors ? 'إعداد غير صالح: ' + r.errors.join('، ') : chronosError(r.reason), true); else if (done) toast(done); await refresh(); return r; }
    catch (e) { toast(chronosError(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')), true); }
    finally { busy = false; }
  }
  const toggle = async () => { const on = !st.config.enabled; if (!on && !await liquidConfirm('إيقاف استقبال البصمات؟ البصمات المحلية تبقى محفوظة.')) return; await act(t => api.setEnabled(t, on), on ? 'تم تفعيل الآلة' : 'تم إيقاف الاستقبال'); };
  const saveCfg = () => act(t => api.setConfig(t, form), 'حُفظت إعدادات الآلة');
  const enroll = async () => { if (!await liquidConfirm('تسجيل هذا الحاسوب كمحطة البصمة؟ أي محطة قديمة لنفس الآلة ستُلغى.')) return; await act(t => api.enroll(t, form.label), 'سُجّلت المحطة'); };
  const restart = () => act(t => api.restart(t), 'أُعيد تشغيل المُجمِّع');
  const syncNow = () => act(t => api.syncNow(t), 'تم طلب مزامنة الأرشيف المحلي');
  let recoveryDays=1;
  const recover=()=>act(t=>api.recoverAttendance(t,Number(recoveryDays)),'تم تسجيل طلب الاسترجاع — انتظر رد الآلة');
  const recoveryLabels={queued:'بانتظار طلب الاتصال من الآلة',sent:'أُرسل طلب قراءة البصمات',acknowledged:'الآلة أكدت الأمر — بانتظار البيانات',receiving:'تم استقبال سجلات في الفترة المطلوبة',device_rejected:'الآلة رفضت طلب الاسترجاع',no_poll:'الآلة لم تطلب الأمر خلال المهلة',counts_match:'تطابقت أعداد السجلات لكل يوم — راجع التفاصيل',unverified:'انتهت المهلة — اكتمال الاسترجاع غير مؤكد'};
  $: recoveryActive=['queued','sent','acknowledged','receiving'].includes(st?.recovery?.state);
  async function testCfg() { test = await api.testConfig(); }
  async function testConn() { conn = await api.testConnection(); }
  async function showLogs() { logs = logs ? null : await api.logs(); }
  async function exportDiag() { if (await api.exportDiagnostic()) toast('حُفظ ملف التشخيص'); }
  async function inspectPilot() { pilot = await api.pilotInspect(); }
  const stopPilot = async () => { if (!await liquidConfirm('إيقاف البرنامج القديم NEXUS Attendance لتحرير المنفذ؟')) return; await act(t => api.pilotStop(t, true), 'أُوقف البرنامج القديم'); await inspectPilot(); };
  const importPilot = async () => { const r = await act(t => api.pilotImport(t)); if (r) toast(`الاستيراد: ${r.imported} جديدة · ${r.duplicates} موجودة · ${r.failed} فشل من ${r.total}`, !r.ok); await inspectPilot(); };
  const unAutostart = async () => { if (!await liquidConfirm('منع البرنامج القديم من التشغيل مع Windows؟ لا يُحذف أي ملف.')) return; const r = await act(t => api.pilotDisableAutostart(t, true)); if (r?.ok) toast(r.removed.length ? 'أُلغي التشغيل التلقائي للبرنامج القديم' : 'لم يكن مفعّلاً'); };

  let timer, clock;
  onMount(() => { if (!api) return; refresh(); inspectPilot(); timer = setInterval(refresh, 3000); clock = setInterval(() => (now = Date.now()), 1000); });
  onDestroy(() => { clearInterval(timer); clearInterval(clock); });
  $: color = st ? chronosColor(st.color) : null;
</script>

{#if !api}
  <section class="cc-panel"><p class="muted">هذا القسم متاح في برنامج debieb Graphic على Windows فقط.</p></section>
{:else if !st}
  <div class="spinner"></div>
{:else}
  <section class="cc-panel">
    <div class="row between">
      <div class="row" style="gap:10px"><span class="lamp" style="background:{color.hex}"></span><div><b>{color.label}</b><div class="muted tiny">{st.lastError ? chronosError(st.lastError) : st.phase === 'listening' ? 'المُجمِّع يستمع على ' + st.config.listenIp + ':' + st.config.port : ''}</div></div></div>
      <button class="btn {st.config.enabled ? 'quiet' : ''}" disabled={busy} on:click={toggle}>{st.config.enabled ? 'إيقاف الآلة' : 'تفعيل الآلة'}</button>
    </div>
    {#if st.owner}<div class="cc-hint red">المنفذ {st.config.port} مشغول بـ «{st.owner.name || 'برنامج غير معروف'}»{#if st.owner.isPilot} — البرنامج القديم NEXUS Attendance. أوقفه من قسم الانتقال أدناه.{:else} — لن يُوقف تلقائيًا.{/if}</div>{/if}
  </section>

  <section class="cc-panel">
    <h3>إعدادات الآلة</h3>
    <div class="cc-row"><div><b>الرقم التسلسلي</b><span>كما يظهر في الآلة</span></div><div class="cc-in wide"><input dir="ltr" bind:value={form.serial} maxlength="32" /></div></div>
    <div class="cc-row"><div><b>عنوان الآلة</b><span>IP الآلة على الشبكة المحلية</span></div><div class="cc-in wide"><input dir="ltr" bind:value={form.deviceIp} /></div></div>
    <div class="cc-row"><div><b>عنوان الاستماع</b><span>IP بطاقة Ethernet لهذا الحاسوب</span></div><div class="cc-in wide"><input dir="ltr" bind:value={form.listenIp} /></div></div>
    <div class="cc-row"><div><b>منفذ ADMS</b><span>HTTPS/TLS — نفس إعداد الآلة</span></div><div class="cc-in"><input dir="ltr" inputmode="numeric" bind:value={form.port} /></div></div>
    <div class="cc-row"><div><b>اسم المحطة</b><span>يظهر في صفحة البصمات</span></div><div class="cc-in wide"><input bind:value={form.label} maxlength="60" /></div></div>
    <div class="cc-row"><div><b>تسجيل المحطة</b><span>{st.enrolled ? 'مسجّلة — التوكن محفوظ مشفّرًا ولا يظهر' : 'غير مسجّلة: البصمات تُحفظ محليًا فقط'}</span></div><button class="btn sm {st.enrolled ? 'quiet' : ''}" disabled={busy || !form.serial} on:click={enroll}>{st.enrolled ? 'إعادة التسجيل' : 'تسجيل المحطة'}</button></div>
    <div class="row wrap" style="gap:8px;margin-top:10px">
      <button class="btn" disabled={busy} on:click={saveCfg}>حفظ الإعدادات</button>
      <button class="btn quiet" on:click={testCfg}>اختبار الإعداد</button>
      <button class="btn quiet" on:click={testConn}>اختبار الاتصال</button>
      <button class="btn quiet" disabled={busy || !st.config.enabled} on:click={restart}>إعادة تشغيل المُجمِّع</button>
      <button class="btn quiet" disabled={busy || !st.enrolled} on:click={syncNow}>إعادة المزامنة</button>
      <button class="btn quiet" on:click={showLogs}>{logs ? 'إخفاء السجل' : 'السجل'}</button>
      <button class="btn quiet" on:click={exportDiag}>تصدير تشخيص</button>
    </div>
    {#if test}<div class="cc-hint">الإعداد: {test.errors.length ? 'أخطاء في ' + test.errors.join('، ') : 'سليم'} · المنفذ: {test.port === null ? 'متاح' : test.port === 'in_use_by_this_program' ? 'يستعمله هذا البرنامج' : chronosError(test.port === 'EADDRINUSE' ? 'port_busy' : test.port)} · التشفير: {test.encryption ? 'متاح' : 'غير متاح'}</div>{/if}
    {#if conn}<div class="cc-hint">الآلة على الشبكة: {conn.deviceReachable ? 'تستجيب (' + conn.deviceMs + ' ms)' : 'لا تستجيب'} · آخر اتصال ADMS: {ageText(conn.lastContact, now)} · Supabase: {conn.supabase ? 'متاح' : 'غير متاح'}</div>{/if}
    {#if logs}<pre class="logs" dir="ltr">{logs.join('\n') || '—'}</pre>{/if}
  </section>

  <section class="cc-panel">
    <h3>استرجاع البصمات من ذاكرة الآلة</h3>
    <p class="muted small">قراءة مباشرة عبر ADMS دون USB أو حذف أي سجل. تُحفظ السجلات الأصلية ويُمنع تكرارها. الاسترجاع التلقائي يطلب اليوم والأمس عند تشغيل المجمع.</p>
    {#if typeof api.recoverAttendance==='function'}
      <div class="row wrap"><select bind:value={recoveryDays} disabled={busy||recoveryActive}><option value={1}>اليوم</option><option value={2}>اليوم والأمس</option><option value={7}>آخر 7 أيام</option></select><button class="btn" disabled={busy||recoveryActive||!st.enrolled||st.phase!=='listening'} on:click={recover}>استرجاع البصمات المفقودة</button></div>
      {#if st.recovery}<div class="cc-hint" role="status"><b>{recoveryLabels[st.recovery.state]||st.recovery.state}</b><div dir="ltr">{st.recovery.from} → {st.recovery.to}</div><div>السجلات المستقبلة: {st.recovery.rows} · الأوامر المرسلة: {st.recovery.sent??'—'} · الردود: {st.recovery.completed??'—'}</div>
      {#each st.recovery.daily||[] as d}<div class="small row between wrap"><b dir="ltr">{d.day}</b><span>الآلة: {d.deviceCount??'غير مؤكد'} · الأرشيف المحلي: {d.localCount??'—'} · المستلمة: {d.rows}</span>{#if d.attendanceReturn!==null||d.countReturn!==null}<span>رد القراءة: {d.attendanceReturn??'—'} · رد العد: {d.countReturn??'—'}</span>{/if}</div>{/each}
      {#if st.recovery.localError}<p class="orange">تعذر التحقق من الأرشيف المحلي.</p>{/if}
      <div class="muted small">تطابق الأعداد لا يثبت تطابق جميع السجلات؛ تحقق من المزامنة مع الخادم.</div></div>{/if}
      {#if st.device.polls===0&&(st.device.discardedRecords>0||st.device.biometricRefusals>0)}<p class="orange">الآلة ترسل بيانات غير البصمات (قوالب الوجه/الإصبع أو المستخدمين). تُستقبل وتُحذف فوراً دون حفظ، ثم تنتقل الآلة إلى إرسال البصمات.</p>{/if}
      {#if st.device.polls!==undefined}<div class="cc-hint"><b>تشخيص ADMS</b><div>طلبات الأوامر: {st.device.polls} · تفاوض الإعدادات: {st.device.optionsSent} · بيانات غير الحضور مُهملة: {st.device.discardedRecords||0}</div>{#each Object.entries(st.device.requests||{}) as [k,v]}<div dir="ltr" class="tiny">{k}: {v}</div>{/each}{#if st.device.lastReject}<div dir="ltr" class="tiny">{st.device.lastReject.stage} / {st.device.lastReject.kind}</div>{/if}</div>{/if}
    {:else}<p class="orange">حدّث برنامج Windows لتفعيل الاسترجاع المباشر.</p>{/if}
  </section>
  <section class="cc-panel">
    <h3>NEXUS LIVE MONITOR</h3>
    <div class="grid g4">
      <div class="card"><div class="muted tiny">آخر اتصال بالآلة</div><b>{ageText(st.device.lastContact, now)}</b></div>
      <div class="card"><div class="muted tiny">آخر بصمة مستلمة</div><b>{ageText(st.device.lastAttendance, now)}</b></div>
      <div class="card"><div class="muted tiny">آخر مزامنة ناجحة</div><b>{ageText(st.sync?.lastSyncOk, now)}</b></div>
      <div class="card"><div class="muted tiny">وضع الخادم</div><b>{st.sync?.serverMode || '—'}</b></div>
      <div class="card"><div class="muted tiny">مستلمة اليوم</div><b>{st.today.received}</b></div>
      <div class="card"><div class="muted tiny">متزامنة اليوم</div><b>{st.today.synced}</b></div>
      <div class="card"><div class="muted tiny">في الانتظار</div><b class:orange={st.sync?.pending}>{st.sync?.pending ?? 0}</b></div>
      <div class="card"><div class="muted tiny">مكررة / مرفوضة</div><b>{st.today.duplicates} / {st.sync?.rejected ?? 0}</b></div>
      <div class="card"><div class="muted tiny">زمن المزامنة p50 / p95 / p99</div><b dir="ltr">{st.latencyMs.n ? `${st.latencyMs.p50} / ${st.latencyMs.p95} / ${st.latencyMs.p99} ms` : '—'}</b></div>
      <div class="card"><div class="muted tiny">آخر خطأ</div><b class="small">{st.sync?.lastError ? chronosError(st.sync.lastError) : st.lastError ? chronosError(st.lastError) : 'لا شيء'}</b></div>
      <div class="card"><div class="muted tiny">موارد البرنامج</div><b dir="ltr">{st.resources.rssMb} MB · {st.resources.cpuPct}%</b></div>
      <div class="card"><div class="muted tiny">بيانات غير الحضور (مُهملة، غير محفوظة)</div><b>{st.device.discardedRecords||0}</b></div>
    </div>
    <h3 style="margin-top:14px">آخر البصمات</h3>
    {#each st.recent as r}<div class="small row between"><span dir="ltr">{new Date(r.at).toLocaleString('fr-DZ')} · #{r.pin}</span><span class="chip">{r.sync === 'confirmed' ? 'متزامنة' : r.sync === 'rejected' || r.sync === 'quarantine' ? 'مرفوضة' : 'في الانتظار'}</span></div>{:else}<div class="muted small">لا توجد بصمات منذ تشغيل البرنامج</div>{/each}
  </section>

  <section class="cc-panel">
    <h3>الانتقال من البرنامج القديم NEXUS Attendance</h3>
    {#if !pilot}<div class="spinner"></div>
    {:else if !pilot.found}<p class="muted small">لم يُعثر على البرنامج القديم في هذا الحاسوب.</p>
    {:else}
      <p class="small">الأرشيف المحلي: <b>{pilot.journal}</b> بصمة · في انتظار المزامنة عنده: <b>{pilot.pending ?? '؟'}</b>{#if pilot.portOwner?.isPilot} · <span class="orange">ما زال يعمل ويشغل المنفذ</span>{/if}</p>
      <p class="muted tiny">الخطوات: 1) أوقف البرنامج القديم 2) استورد أرشيفه (نسخة احتياطية تلقائية، لا يُحذف أي ملف) 3) فعّل الآلة هنا 4) بعد التأكد من الاستقبال ألغِ تشغيله التلقائي.</p>
      <div class="row wrap" style="gap:8px">
        <button class="btn quiet" disabled={busy || !pilot.portOwner?.isPilot} on:click={stopPilot}>إيقاف البرنامج القديم</button>
        <button class="btn quiet" disabled={busy || !pilot.journal} on:click={importPilot}>استيراد الأرشيف</button>
        <button class="btn quiet" disabled={busy} on:click={unAutostart}>إلغاء تشغيله التلقائي</button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .lamp { width: 14px; height: 14px; border-radius: 50%; box-shadow: 0 0 10px currentColor; }
  .logs { max-height: 260px; overflow: auto; font-size: 11px; background: #0006; padding: 10px; border-radius: 10px; white-space: pre-wrap; }
  .orange { color: #f0a640; } .wrap { flex-wrap: wrap; }
</style>
