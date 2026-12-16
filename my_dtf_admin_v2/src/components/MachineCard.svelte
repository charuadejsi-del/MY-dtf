<script>
  // Carte vivante d'une machine. Deux faits distincts : l'état déclaré (تطبع / متوقفة / صيانة / عطل)
  // et l'aptitude réelle à imprimer (rouleau monté, restant) — un blocage s'affiche en clair avec l'action à faire.
  import { onDestroy, createEventDispatcher } from 'svelte';
  import { MSTATUS, readiness, machineLive, services, machineSvc, machineSvcs, loadServices, isMgr, toast } from '../lib/store.js';
  import { sb, q, errMsg } from '../lib/sb.js';
  import { m, num, clock, dur, minsSince, time } from '../lib/fmt.js';
  import Icon from './Icon.svelte';
  import PrinterIllustration from './PrinterIllustration.svelte';
  import { machineCardDisplay } from '../lib/machineCardDisplay.js';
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
  $: svcList = $machineSvcs[mid] || [svcId];
  async function toggleSvc(id) {
    const next = svcList.includes(id) ? svcList.filter(v => v !== id) : [...svcList, id];
    if (!next.length) { toast('اختر خدمة واحدة على الأقل', true); return; }
    try { await q(sb.rpc('dtf_set_machine_services', { p_machine: mid, p_services: next })); await loadServices(); toast("حُفظت خدمات الآلة"); }
    catch (err) { toast(errMsg(err), true); }
  }
  $: display = machineCardDisplay(x,lv);
  $: serviceName = svcList.map(id => ($services.find(v=>v.id===id)||{}).name || id).join(' + ');
  $: stateTone = !x.active?'gray':lv.linked||lv.state==='unavailable'?lv.c:rd.c;
  $: stateText = !x.active?'غير مفعّلة':lv.linked||lv.state==='unavailable'?lv.t:rd.t;
  const meter=v=>v==null?'—':m(v,2);
  const eta=v=>v==null?'—':clock(v/60);
  const diag={maintenance_cleaning:'تنظيف رؤوس الماكينة — الطبعة محفوظة',maintenance_pause:'توقف مؤقت — الطبعة محفوظة',preparing:'في التحضير — النسبة والأمتار تبدأ عند أول تمريرة',viewing_other_job:'الطابع يتصفح ملفاً آخر في PrintExp — آخر قراءة صحيحة',finish_pending:'توقف غير مؤكد — جارٍ التحقق من نهاية الطبعة',status_missing:'خانة الحالة غير متاحة',controls_missing:'خانات التحكم ناقصة',device_disconnected:'انقطاع اتصال الجهاز',window_fields_missing:'خانات PrintExp غير ظاهرة',reader_unavailable:'قارئ Windows غير متاح',meters_ambiguous:'القراءات غير متسقة',name_missing:'اسم الملف غير مؤكد',counter_not_moving:'عداد الأمتار لم يتغير',units_unverified:'وحدة القياس غير مؤكدة'};
</script>
<article class="mc" class:big class:selected class:off={!x.active} data-tone={stateTone}>
  <button type="button" class="mc-main" aria-label={'فتح تفاصيل '+x.name} on:click={()=>dispatch('open',x)}>
    <div class="mc-head">
      <div class="mc-name"><span class="mc-kicker">PRINT STATION</span><b dir="auto">{x.name}</b><span class="muted tiny">{x.model||'DTF'} · {num(+x.width_cm)} سم</span></div>
      <span class="chip c-{stateTone}">{stateText}</span>
    </div>
    <div class="mc-hero">
      <div class="mc-art"><PrinterIllustration printing={display.active&&lv.state==='printing'} service={svcId}/><span class="reader-tag"><Icon name="activity" size={12}/>{lv.source==='printermanager'?'PrinterManager':'PrintExp'}</span></div>
      <div class="mc-current">
      {#if display.active||lv.preparing}
        <span class="mc-label"><Icon name="file" size={14}/> الملف الحالي</span>
        <b class="mc-file" dir="auto">{lv.job_name||'اسم الملف غير متاح'}</b>
        <span class="mc-client"><Icon name="user" size={13}/><span dir="auto">{display.client||'الزبون غير مؤكد'}</span>{#if display.order!=null}<b class="mc-order" dir="ltr">MD{display.order}</b>{/if}</span>
      {:else if lv.state==='idle'}
        <span class="mc-label"><Icon name="check" size={14}/> حالة الآلة</span><b class="mc-file">لا توجد طباعة حالياً</b><span class="muted small">متصلة · في انتظار الملف</span>
      {:else}
        <span class="mc-label"><Icon name="activity" size={14}/> حالة القراءة</span><b class="mc-file">{lv.state==='unlinked'?'القارئ غير مربوط':lv.t}</b><span class="muted small">لا توجد قراءة مباشرة مؤكدة</span>
      {/if}
      </div>
    </div>
    <div class="mc-progress">
      <div class="row between"><span class="mc-label">تقدم الطباعة</span><b class="progress-value" dir="ltr">{display.progress==null?'—':display.progress.toFixed(1)+'%'}</b></div>
      {#if display.progress!==null}<div class="track" role="progressbar" aria-label="تقدم الطباعة" aria-valuenow={display.progress} aria-valuemin="0" aria-valuemax="100"><i style="width:{display.progress}%"></i></div>{:else}<div class="track unavailable" aria-label="نسبة الطباعة غير متاحة"></div>{/if}
    </div>
    <div class="mc-metrics">
      <div><span><Icon name="orders" size={13}/> المطلوب</span><b>{meter(display.planned)}</b></div>
      <div><span><Icon name="check" size={13}/> المطبوع</span><b>{meter(display.printed)}</b></div>
      <div class="remaining"><span><Icon name="roll" size={13}/> المتبقي</span><b>{meter(display.rem)}</b></div>
      <div><span><Icon name="clock" size={13}/> الوقت المتبقي</span><b>{eta(display.eta)}</b>{#if display.estimated}<small>تقديري</small>{/if}</div>
    </div>
    {#if !display.active&& !lv.preparing && lv.last_job_name}
      <div class="mc-history"><span><Icon name="clock" size={13}/> آخر ملف محفوظ · ليس مباشراً</span><b dir="auto">{lv.last_job_name}</b><span>{lv.last_job_progress==null?'—':(+lv.last_job_progress).toFixed(1)+'%'} · {lv.last_job_printed_m==null?'—':m(+lv.last_job_printed_m,2)} / {lv.last_job_planned_m==null?'—':m(+lv.last_job_planned_m,2)} · {lv.last_job_read_at?time(lv.last_job_read_at):'—'}</span></div>
    {/if}
    {#if lv.reader_diagnostic&&lv.reader_diagnostic!=='ok'}
      <div class="mc-hint"><Icon name="alert" size={14}/><span>{diag[lv.reader_diagnostic]||'تحقق من القارئ'}</span></div>
    {:else if lv.activeJob&&lv.live_quality==='ambiguous'}
      <div class="mc-hint"><Icon name="alert" size={14}/><span>قراءات غير متسقة أو متعددة النسخ</span></div>
    {:else if display.active&&lv.live_quality!=='consistent'}
      <div class="mc-hint"><Icon name="alert" size={14}/><span>الأمتار حسب القراءة المتاحة · غير مؤكدة</span></div>
    {:else if lv.state==='stale'||lv.state==='unlinked'}
      <div class="mc-hint"><Icon name="alert" size={14}/><span>{lv.state==='stale'?'تحقق من PrintExp والبرنامج والإنترنت':'اربط الآلة من إعدادات القارئ'}</span></div>
    {/if}
    <div class="mc-roll">
      <div class="row between"><span class="mc-label"><Icon name="roll" size={16}/> {x.roll_code?'رولو '+x.roll_code:'لا يوجد رولو مركّب'}</span><b class:red={low}>{x.roll_code?m(x.roll_remaining,1):'—'} <span class="muted tiny">{x.roll_code?' / '+m(x.roll_length,0):''}</span></b></div>
      <div class="bar" class:low class:ok={!low&&rp>0}><i style="width:{Number.isFinite(rp)?rp:0}%"></i></div><span class="muted tiny">رصيد الرولو المسجّل</span>
    </div>
    {#if !compact}
      <div class="mc-meta">
        <div><span><Icon name="user" size={14}/> العامل</span><b dir="auto">{x.operator_name||'—'}</b></div>
        <div><span><Icon name="bolt" size={14}/> السرعة المقدّرة</span><b>{display.speed==null?'—':display.speed.toFixed(2)+' م/ساعة'}</b></div>
        <div><span><Icon name="clock" size={14}/> آخر قراءة</span><b>{lv.read_at?time(lv.read_at):'—'}</b></div>
      </div>
      <div class="mc-today"><span>اليوم <b>{m(x.meters_today,1)}</b></span><span>الهدر <b class:amber={+x.waste_today>0}>{m(x.waste_today,1)}</b></span><span class="mc-service" dir="auto">{serviceName}</span></div>
    {/if}
    <div class="mc-admin"><span>الحالة الإدارية: <b>{st[0]}</b></span>{#if x.status==='running'&&x.job_code}<span>طلبية {num(x.job_code)} · {m(x.job_meters)} {x.jobs_running>1?' +'+num(x.jobs_running-1):''} · {elapsed}</span>{/if}</div>
    {#if rd.why}<div class="mc-hint" class:bad={rd.c==='red'}><Icon name={x.status==='down'?'alert':x.status==='maintenance'?'wrench':'roll'} size={14}/><span>{rd.why}{rd.block?' · منذ '+since:''}</span></div>{/if}
    <div class="mc-open"><span>تفاصيل الآلة</span><Icon name="expand" size={15}/></div>
  </button>
  {#if (!compact&&mid&&$services.length>1)||printers}
    <details class="mc-settings">
      <summary><Icon name="settings" size={15}/> إعدادات الخدمة وطابعة الوصولات</summary>
      {#if !compact&&mid&&$services.length>1}
        <div class="row between" style="align-items:flex-start;gap:6px"><span class="muted small">الخدمات</span>{#if isMgr()}<div class="row wrap" style="gap:4px;justify-content:flex-end">{#each $services as v}<button type="button" class="chip {svcList.includes(v.id) ? 'c-green' : 'c-gray'}" style="cursor:pointer" on:click={() => toggleSvc(v.id)}>{svcList.includes(v.id) ? '✓ ' : ''}{v.name}</button>{/each}</div>{:else}<b class="small">{serviceName}</b>{/if}</div>
      {/if}
      {#if printers}
        <label class="row between"><span class="muted small">طابعة الوصولات</span><select bind:value={slipP} on:change={()=>setSlipPrinter(mid,slipP)}><option value="">— بدون طباعة تلقائية —</option><option value="*">الطابعة الافتراضية لـ Windows</option>{#each printers as p}<option value={p.name}>{p.name}{p.isDefault?' (افتراضية)':''}</option>{/each}</select></label>
      {/if}
    </details>
  {/if}
</article>
<style>
 .mc{--state:var(--accent);display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid #355347;border-radius:15px;background:radial-gradient(ellipse at 90% 0%,#245a392b,transparent 55%),linear-gradient(160deg,#15261d,#0d1812);box-shadow:0 5px 16px #0003;position:relative}
 .mc[data-tone="green"]{--state:var(--green);border-color:#3ca970;box-shadow:0 0 15px #34d39912,0 5px 16px #0003}.mc[data-tone="amber"]{--state:var(--amber);border-color:#8d743e}.mc[data-tone="red"]{--state:var(--red);border-color:#844b48}.mc[data-tone="blue"]{--state:var(--blue)}.mc[data-tone="gray"]{--state:#73877c}
 .mc::before{content:'';height:3px;background:linear-gradient(90deg,transparent,var(--state),transparent);position:absolute;inset:0 0 auto;pointer-events:none}
 .mc.selected{outline:2px solid var(--accent2);outline-offset:2px}.mc.off{opacity:.7}
 .mc-main{display:flex;flex:1;flex-direction:column;gap:10px;width:100%;min-width:0;background:none;border:0;padding:13px;text-align:right;color:var(--text);cursor:pointer;border-radius:14px}
 .mc-main:hover{background:#ffffff03}.mc-main:focus-visible,.mc-settings summary:focus-visible{outline:2px solid var(--accent2);outline-offset:-3px}
 .mc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:7px;min-width:0}.mc-name{display:flex;flex-direction:column;gap:3px;min-width:0}.mc-name>b{font-size:17px;line-height:1.2;overflow-wrap:anywhere}.mc-kicker{font-size:9px;color:var(--accent2);letter-spacing:1.5px;font-weight:700}.mc-head .chip{white-space:normal;max-width:46%;font-size:11px;padding:4px 8px;line-height:1.35;text-align:right;flex-shrink:0}
 .mc-hero{display:grid;grid-template-columns:minmax(0,1fr) 94px;align-items:center;gap:8px;background:linear-gradient(125deg,#173727,#0c1c13);border:1px solid #2a4938;border-radius:10px;padding:9px;min-height:99px}.mc-art{grid-column:2;grid-row:1;display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0}.mc-current{grid-column:1;grid-row:1;display:flex;flex-direction:column;gap:5px;min-width:0}.reader-tag{display:flex;align-items:center;gap:4px;direction:ltr;font-size:10px;color:var(--accent3)}.mc-label{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:11px}.mc-file{font-size:16px;line-height:1.4;overflow-wrap:anywhere}.mc-client{display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:11px;color:var(--accent3);overflow-wrap:anywhere}.mc-order{background:#2fa46324;border:1px solid #2fa46355;border-radius:5px;padding:2px 5px}
 .mc-progress{display:grid;gap:5px}.progress-value{font-size:23px;line-height:1.1;color:var(--accent3);font-variant-numeric:tabular-nums}.track{height:11px;border-radius:99px;background:#21382a;border:1px solid #385946;overflow:hidden}.track i{display:block;height:100%;background:linear-gradient(90deg,#269759,#82edac);border-radius:99px;box-shadow:0 0 9px #51d88b70;transition:width .35s ease}.track.unavailable{background:repeating-linear-gradient(135deg,#22362b,#22362b 5px,#1a2b21 5px,#1a2b21 10px)}
 .mc-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}.mc-metrics>div,.mc-meta>div{display:flex;flex-direction:column;gap:5px;min-width:0;padding:6px 4px;text-align:center;border-radius:7px;background:#101e16;border:1px solid #283c30}.mc-metrics span,.mc-meta span{display:flex;justify-content:center;align-items:center;gap:3px;font-size:10px;color:var(--muted);line-height:1.35}.mc-metrics b{font-size:16px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;line-height:1.3}.mc-metrics .remaining{background:#163b27;border-color:#2b6744}.remaining b{color:var(--accent3)}.mc-metrics small{font-size:9px;color:var(--muted)}
 .mc-history{display:grid;gap:3px;background:#9d792c0c;border:1px dashed #8c7745;border-radius:8px;padding:7px 9px;min-width:0;color:#d8c393;font-size:11px}.mc-history>span:first-child{display:flex;align-items:center;gap:5px}.mc-history b{font-size:13px;overflow-wrap:anywhere}
 .mc-hint{display:flex;align-items:center;gap:6px;color:#e3c479;font-size:11px;line-height:1.5}.mc-hint :global(svg){flex-shrink:0}.mc-hint.bad{color:#f9a2a2}
 .mc-roll{display:grid;gap:5px;border-top:1px solid #304337;padding-top:9px;margin-top:auto}.mc-roll b{font-size:14px;white-space:normal}.mc-roll .bar{height:6px}.mc-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}.mc-meta>div{background:none;border:0;border-inline-end:1px solid #304337;border-radius:0;padding:4px 2px}.mc-meta>div:last-child{border:0}.mc-meta b{font-size:12px;overflow-wrap:anywhere}
 .mc-today{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:5px;font-size:11px;color:var(--muted)}.mc-today b{color:var(--text)}.mc-service{background:#2fa4631a;border:1px solid #2fa46344;border-radius:5px;padding:3px 6px;color:var(--accent3);max-width:100%;overflow-wrap:anywhere}
 .mc-admin{display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:10.5px;color:var(--muted)}.mc-open{display:flex;justify-content:space-between;align-items:center;color:var(--accent2);border-top:1px solid #304337;padding-top:7px;font-size:11px;font-weight:700}.mc-settings{border-top:1px solid #304337;padding:8px 13px 10px;font-size:11px;color:var(--muted)}.mc-settings summary{cursor:pointer;display:flex;align-items:center;gap:5px}.mc-settings summary::after{content:'+';margin-inline-start:auto;color:var(--accent2);font-size:16px}.mc-settings[open] summary::after{content:'−'}.mc-settings label{margin-top:8px;gap:6px}.mc-settings select{max-width:63%;font-size:11px;padding:4px 6px}.mc-settings label>span{flex-shrink:0}
 .big .mc-hero{grid-template-columns:minmax(0,1fr) 125px}.big .mc-file{font-size:21px}.big .mc-metrics b{font-size:20px}.big .mc-name>b{font-size:21px}
 @media(max-width:550px){.big .mc-hero{grid-template-columns:minmax(0,1fr) 90px}.big .mc-file{font-size:17px}.big .mc-metrics b{font-size:16px}}
 @media(prefers-reduced-motion:reduce){.track i{transition:none}}
</style>
