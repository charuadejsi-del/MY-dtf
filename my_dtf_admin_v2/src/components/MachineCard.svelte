<script>
  // Carte vivante d'une machine. Deux faits distincts : l'état déclaré (تطبع / متوقفة / صيانة / عطل)
  // et l'aptitude réelle à imprimer (rouleau monté, restant) — un blocage s'affiche en clair avec l'action à faire.
  import { onDestroy, createEventDispatcher } from 'svelte';
  import { MSTATUS, readiness, machineLive, services, machineSvc, loadServices, isMgr, toast } from '../lib/store.js';
  import { sb, q, errMsg } from '../lib/sb.js';
  import { m, num, clock, dur, minsSince, time } from '../lib/fmt.js';
  import Icon from './Icon.svelte';
  import { slipsAvailable, listPrinters, getSlipPrinter, setSlipPrinter } from '../lib/slips.js';
  export let x; export let big = false; export let selected = false; export let compact = false;
  const dispatch = createEventDispatcher();
  let n = 0; const t = setInterval(() => n++, 1000); onDestroy(() => clearInterval(t));
  $: st = MSTATUS[x.status] || MSTATUS.idle;
  $: rd = readiness(x);
  $: rp = x.roll_code ? Math.max(0, Math.min(100, (x.roll_remaining / x.roll_length) * 100)) : 0;
  $: low = x.roll_code && +x.roll_remaining <= +x.alert_m;
  $: elapsed = (n, x.job_started ? clock(minsSince(x.job_started)) : '');
  $: since = (n, dur(minsSince(x.status_since)));
  $: lv = (n, machineLive(x));
  // Petite imprimante de la machine (programme Windows) : bon imprimé tout seul à la fin d'une commande.
  let printers = null, slipP = '';
  $: mid = x.id || x.machine_id;
  $: if (mid && printers === null && !compact && slipsAvailable()) { printers = []; slipP = getSlipPrinter(mid); listPrinters().then(l => (printers = l)); }
  // Service de la machine (DTF / UV DTF / UV DTF TPU) — le gérant le change ici ; ne touche pas aux liaisons PrintExp.
  $: svcId = $machineSvc[mid] || 'dtf';
  async function setSvc(e) {
    try { await q(sb.rpc('dtf_set_machine_service', { p_machine: mid, p_service: e.target.value })); await loadServices(); toast('تم تغيير خدمة الآلة'); }
    catch (err) { toast(errMsg(err), true); e.target.value = svcId; }
  }
  $: speed = lv.activeJob && lv.state==='printing' && lv.live_quality==='consistent' && lv.speed_m_h!=null && +lv.speed_m_h>0 && +lv.speed_m_h<=500 ? +lv.speed_m_h : null;
  $: rem = lv.activeJob && lv.live_quality !== "ambiguous" && lv.planned_m != null && lv.printed_m != null && +lv.planned_m>0 && +lv.printed_m>=0 && +lv.planned_m>=+lv.printed_m ? +lv.planned_m- +lv.printed_m : null;
</script>
<button class="mc s-{x.status} r-{rd.c}" class:big class:selected class:off={!x.active} class:blocked={rd.block} on:click={() => dispatch('open', x)}>
  <div class="head">
    <span class="dot {lv.state === 'printing' ? 'run' : lv.state === 'error' || lv.state === 'disconnected' ? 'down' : lv.linked ? 'idle' : st[1]}"></span>
    <div class="grow"><b class="name">{x.name}</b><div class="sub">{x.model || 'DTF'} · <span class="num">{num(+x.width_cm)}</span> سم · الحالة الإدارية: <b>{st[0]}</b></div></div>
    <span class="chip c-{lv.state !== 'unlinked' && !rd.block ? lv.c : rd.c}">{lv.state !== 'unlinked' && !rd.block ? lv.t : rd.t}</span>
  </div>
  {#if x.status === 'running' && x.job_code}
    <div class="job">
      <div class="grow"><div class="lbl">طلبية قيد الطباعة (إدارياً)</div><b>طلبية <span class="num">{num(x.job_code)}</span></b> <span class="muted">{m(x.job_meters)}</span>
        {#if x.jobs_running > 1}<span class="muted"> +{num(x.jobs_running - 1)}</span>{/if}</div>
      <div class="timer num">{elapsed}</div>
    </div>
  {:else if rd.block || rd.why}
    <div class="job warnbox" class:bad={rd.c === 'red'}><Icon name={x.status === 'down' ? 'alert' : x.status === 'maintenance' ? 'wrench' : 'roll'} size={20} />
      <div class="grow">{rd.why}</div>{#if rd.block}<span class="muted since">منذ {since}</span>{/if}</div>
  {:else if !compact && lv.state === 'unlinked'}
    <div class="job idlebox"><Icon name="check" size={18} /><span class="grow">جاهزة — في انتظار ملف</span><span class="muted since">منذ {since}</span></div>
  {/if}
  <div class="pe" class:pe-stale={lv.state === 'stale' || lv.state === 'unavailable'}>
      <div class="row between wrap"><b>{lv.source === 'printermanager' ? 'PrinterManager' : 'PrintExp'}</b><span class="chip c-{lv.c}">{lv.t}</span></div>
      {#if lv.activeJob && lv.state !== 'unavailable'}
        <b class="filename" dir="auto">{lv.job_name || 'اسم الملف غير متاح'}</b>
        {#if x.print_client?.job_name===lv.job_name&&x.print_client?.printer_key===lv.printer_key&&Math.abs(Date.parse(x.print_client?.read_at)-Date.parse(lv.read_at))<=15000}<div class="pxmetrics"><div><span class="muted">اسم الزبون</span><b dir="auto">{x.print_client.client_name}</b></div><div><span class="muted">الطلبية</span><b>MD{x.print_client.order_code}</b></div></div>{/if}
        <div class="row between"><span class="muted">تقدّم الطباعة</span><b class="num">{lv.progress != null && Number.isFinite(+lv.progress) && +lv.progress >= 0 && +lv.progress <= 100 ? (+lv.progress).toFixed(1) + '%' : '—'}</b></div>
        {#if lv.progress != null && Number.isFinite(+lv.progress) && +lv.progress >= 0 && +lv.progress <= 100}<div class="bar ok" role="progressbar" aria-label="تقدم الطباعة" aria-valuenow={+lv.progress} aria-valuemin="0" aria-valuemax="100"><i style="width:{+lv.progress}%"></i></div>{/if}
        <div class="pxmetrics"><div><span class="muted">المطبوع</span><b>{lv.printed_m == null ? '—' : m(+lv.printed_m, 2)}</b></div><div><span class="muted">المطلوب</span><b>{lv.planned_m == null ? '—' : m(+lv.planned_m, 2)}</b></div><div><span class="muted">المتبقي</span><b>{rem==null?'—':m(rem,2)}</b></div><div><span class="muted">الوقت المتبقي</span><b>{lv.live_quality==="consistent" && lv.remaining_seconds!=null ? (lv.remaining_seconds>=3600 ? Math.floor(lv.remaining_seconds/3600)+' س ' : '') + Math.floor((lv.remaining_seconds%3600)/60)+' د ' + (lv.remaining_seconds%60)+' ث' : '—'}</b></div></div>
        {#if lv.preparing}<span class="upd">الطبعة مُطلقة: الآلة تسخّن أو تنظّف أو تستقبل البيانات</span>{:else if lv.live_quality==="ambiguous"}<span class="upd">قراءات غير متسقة أو متعددة النسخ</span>{:else if lv.live_quality!=="consistent"}<span class="upd">المتبقي تقديري من القراءة القديمة</span>{/if}
      {/if}
      {#if lv.activeJob && speed!=null}<div class="upd">متوسط السرعة المقدّر: {speed.toFixed(2)} م/ساعة</div>{#if lv.remaining_seconds==null&&rem!=null&&rem/speed<=168}<div class="upd">وقت متبقٍ تقديري: {Math.ceil(rem/speed*60)} دقيقة</div>{/if}{/if}
      {#if !lv.activeJob && lv.last_job_name}<div class="pxmetrics"><div><span class="muted">آخر ملف معروف · قراءة محفوظة</span><b dir="auto">{lv.last_job_name}</b></div><div><span class="muted">التقدم المسجّل</span><b>{lv.last_job_progress==null?'—':(+lv.last_job_progress).toFixed(1)+'%'}</b><span>{lv.last_job_printed_m==null?'—':m(+lv.last_job_printed_m,2)} / {lv.last_job_planned_m==null?'—':m(+lv.last_job_planned_m,2)}</span></div></div><div class="upd">وقت القراءة: {lv.last_job_read_at?time(lv.last_job_read_at):'—'} · ليست طباعة مباشرة</div>{/if}
      {#if lv.reader_diagnostic && lv.reader_diagnostic!=='ok'}<div class="upd">{({preparing:'في التحضير — النسبة والأمتار تبدأ عند أول تمريرة',finish_pending:'توقف غير مؤكد — جارٍ التحقق من نهاية الطبعة',status_missing:'خانة الحالة غير متاحة',controls_missing:'خانات التحكم ناقصة',device_disconnected:'انقطاع اتصال الجهاز',window_fields_missing:'خانات PrintExp غير ظاهرة',reader_unavailable:'قارئ Windows غير متاح',meters_ambiguous:'القراءات غير متسقة',name_missing:'اسم الملف غير مؤكد',counter_not_moving:'عداد الأمتار لم يتغير'})[lv.reader_diagnostic]||'تحقق من القارئ'}</div>{/if}
      {#if lv.read_at}<div class="upd">آخر قراءة: <span class="num">{time(lv.read_at)}</span></div>{/if}
      {#if lv.state === 'unlinked'}<div class="upd">اربط الآلة من إعدادات PrintExp على الحاسوب.</div>{:else if lv.state === 'stale'}<div class="upd">تحقق من تشغيل PrintExp وdebieb Graphic على الحاسوب والإنترنت.</div>{/if}
  </div>
  <div class="roll">
    <div class="row between rl"><span>{x.roll_code ? `الرولو ${x.roll_code} · رصيد مسجّل` : 'لا يوجد رولو مركّب'}</span>
      {#if x.roll_code}<b class:red={low} class="num">{(+x.roll_remaining).toFixed(1)} / {(+x.roll_length).toFixed(0)} م</b>{/if}</div>
    <div class="bar" class:low class:ok={!low && rp > 0}><i style="width:{rp}%"></i></div>
  </div>
  {#if !compact && mid && $services.length > 1}
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
    <div class="row between" style="margin-top:8px;gap:6px" on:click|stopPropagation>
      <span class="muted tiny">الخدمة</span>
      {#if isMgr()}<select style="max-width:60%;font-size:12px;padding:4px 6px" value={svcId} on:change={setSvc}>{#each $services as v}<option value={v.id}>{v.icon || ''} {v.name}</option>{/each}</select>
      {:else}<b class="small">{($services.find(v => v.id === svcId) || {}).name || svcId}</b>{/if}
    </div>
  {/if}
  {#if printers}
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
    <div class="row between" style="margin-top:8px;gap:6px" on:click|stopPropagation>
      <span class="muted tiny">طابعة الوصولات</span>
      <select style="max-width:60%;font-size:12px;padding:4px 6px" bind:value={slipP} on:change={() => setSlipPrinter(mid, slipP)}>
        <option value="">— بدون طباعة تلقائية —</option>
        <option value="*">الطابعة الافتراضية لـ Windows</option>
        {#each printers as p}<option value={p.name}>{p.name}{p.isDefault ? ' (افتراضية)' : ''}</option>{/each}
      </select>
    </div>
  {/if}
  {#if !compact}
    <div class="foot">
      <span><span class="muted">اليوم</span> <b>{m(x.meters_today, 1)}</b></span>
      <span><span class="muted">هدر</span> <b class:amber={+x.waste_today > 0}>{m(x.waste_today, 1)}</b></span>
      <span class="op"><span class="muted">المشغّل</span> <b>{x.operator_name || '—'}</b></span>
    </div>
  {/if}
</button>
<style>
  .mc { display: flex; flex-direction: column; gap: 12px; width: 100%; text-align: right; padding: 16px; border-radius: 18px;
    background: linear-gradient(180deg, #16211B, #121B16); border: 1px solid var(--line); position: relative; overflow: hidden; transition: border-color .2s, transform .15s; }
  .mc:hover { border-color: var(--line2); transform: translateY(-1px); }
  .mc::after { content: ''; position: absolute; inset: 0 0 auto 0; height: 3px; background: var(--blue); opacity: .8; }
  .mc.r-green::after { background: var(--green); }
  .mc.s-running::after { background: linear-gradient(90deg, var(--green), var(--teal)); background-size: 200% 100%; animation: flow 2s linear infinite; }
  .mc.r-amber { border-color: #FBBF2455; } .mc.r-amber::after { background: var(--amber); }
  .mc.r-red { border-color: #F05A5A77; } .mc.r-red::after { background: var(--red); }
  .mc.selected { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
  .mc.off { opacity: .55; }
  @keyframes flow { to { background-position: -200% 0; } }
  .head { display: flex; align-items: center; gap: 10px; }
  .head .chip { font-size: 13px; padding: 4px 11px; }
  .name { font-size: 16.5px; }
  .sub { font-size: 13px; color: var(--muted); margin-top: 1px; }
  .sub b { color: var(--text); font-weight: 600; }
  .job { display: flex; align-items: center; gap: 10px; background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 11px 13px; min-height: 56px; font-size: 14px; }
  .lbl { font-size: 12.5px; color: var(--muted); }
  .idlebox { color: var(--text); } .idlebox :global(svg) { color: var(--green); }
  .warnbox { color: #FCD34D; background: #FBBF2410; border-color: #FBBF2440; font-weight: 600; }
  .warnbox.bad { color: #FCA5A5; background: #F05A5A12; border-color: #F05A5A55; }
  .since { font-size: 12.5px; font-weight: 400; white-space: nowrap; }
  .timer { font-size: 22px; font-weight: 700; color: var(--green); letter-spacing: .5px; }
  .big .timer { font-size: 30px; }
  .roll { display: flex; flex-direction: column; gap: 7px; }
  .rl { font-size: 13.5px; color: var(--muted); }
  .rl b { color: var(--text); }
  .foot { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; border-top: 1px solid var(--line); padding-top: 10px; font-size: 13.5px; }
  .op b { display: inline-block; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
  .big .name { font-size: 20px; } .big .job { font-size: 16px; }
  .pe { display: flex; flex-direction: column; gap: 6px; padding: 9px 12px; border-radius: 12px; border: 1px dashed var(--line2); font-size: 13.5px; }
  .pe .chip { font-size: 12.5px; } .pe-stale { opacity: .8; }
  .upd { font-size: 12.5px; color: var(--muted); }
  .filename { overflow-wrap:anywhere; min-width:0; } .pxmetrics { display:grid; grid-template-columns:1fr 1fr; gap:8px; } .pxmetrics > div { display:flex; flex-direction:column; gap:3px; background:var(--bg2); padding:8px; border-radius:8px; } .head { flex-wrap:wrap; } .head .grow { min-width:120px; }
  .pe .ell { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
