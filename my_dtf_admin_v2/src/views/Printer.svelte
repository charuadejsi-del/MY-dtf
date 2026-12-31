<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import GreenQueue from '../components/GreenQueue.svelte';
  import ThermalSettings from '../components/ThermalSettings.svelte';
  import PrinterSlips from '../components/PrinterSlips.svelte';
  import StationStage from '../components/StationStage.svelte';
  import StationWork from '../components/StationWork.svelte';
  import StationDesk from '../components/StationDesk.svelte';
  import StationDone from '../components/StationDone.svelte';
  import StationDesign from '../components/StationDesign.svelte';
  import StationGauge from '../components/StationGauge.svelte';
  import {stageView} from '../lib/stationStage.js';
  import {stationTab,stationPick,stationCounts,STATION_TABS,stationUi,setStationUi} from '../lib/stationNav.js';
  import UnlinkedJobs from '../components/UnlinkedJobs.svelte';
  // Poste d'impression : choisir sa machine, prendre un fichier du tableau commun, chronométrer, gérer le rouleau.
  import { rpc, errMsg } from '../lib/sb.js';
  import {localMachine} from '../lib/nexusStation.js';
  import { onDestroy } from 'svelte';
  import { coalescedRead } from '../lib/coalescedRead.js';
  import { me, board, myMachine, workshopTick, liveTick, openSheet, openModal, toast, loadBoard, machineSvc, machineSvcs, machineCan, svcName, badges, machineLive } from '../lib/store.js';
  import { m, num, dur, minsSince } from '../lib/fmt.js';
  import { orderThumbs } from '../lib/thumbs.js';
  import MachineCard from '../components/MachineCard.svelte';
  import Icon from '../components/Icon.svelte';
  import { openOrder } from '../lib/openOrder.js';
  import MachineSheet from './MachineSheet.svelte';
  import Waste from './Waste.svelte';
  import QualityReview from '../components/QualityReview.svelte';
  import IndustrialPanel from '../components/IndustrialPanel.svelte';
  import OverrunAlert from '../components/OverrunAlert.svelte';

  let recovery={},recoveryError='',recoverySeq=0;
  let work = [], list = null, th = {}, busy = '', pendingManual=[], loadError='', cutList=[], jobs=[], jobsReady=false, qualityPending=0, slipTodo=0;
  $: tab=$stationTab;
  const go=t=>stationTab.set(t);
  // Son discret quand une nouvelle commande arrive dans la file (désactivable dans « الإعدادات »).
  let soundOn = true; try { soundOn = localStorage.getItem('ps_sound') !== '0'; } catch (_) {}
  let knownQ = null;
  function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.18].forEach(t => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.0001, c.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.15); o.connect(g).connect(c.destination); o.start(c.currentTime + t); o.stop(c.currentTime + t + 0.16); }); } catch (_) {} }
  // Horloge locale (aucune requête) : l'avancement estimé du mode « événements » avance entre deux relevés.
  let clock = Date.now(); const clockT = setInterval(() => clock = Date.now(), 3000); onDestroy(() => clearInterval(clockT));
  function stripState(x, now = clock) { if (x.status === 'down' || x.status === 'maintenance') return 'down'; const v = machineLive(x, now); if (v.state === 'printing') return 'printing'; if (['stale', 'unlinked', 'unavailable'].includes(v.state)) return 'stale'; return 'ready'; }
  function stripLabel(x) { return { down: x.status === 'down' ? 'عطل' : 'صيانة', printing: 'تطبع الآن', stale: 'قراءة غير متوفرة', ready: machineLive(x, clock).state === 'paused' ? 'متوقفة مؤقتاً' : 'جاهزة' }[stripState(x)]; }
  async function claim(o){busy=o.id;try{await rpc('dtf_order_claim',{p_order:o.id});toast('الطلبية MD'+o.code+' عندك الآن');await reads.request();}catch(e){toast(errMsg(e),true);await reads.request();}busy='';}
  // Correction du métrage après vérification dans PrintExp (avant le début de l'impression).
  async function saveLength(o, value){
    const v = parseFloat(String(value).replace(',', '.'));
    if (!(v > 0)) { toast('أدخل المتراج بالمتر (مثال 3.75)', true); return false; }
    if (!await liquidConfirm('تعديل متراج MD'+o.code+' إلى '+v+' م؟ يُعاد حساب المبلغ بنفس سعر المتر ويُبلَّغ الزبون.')) return false;
    let ok = false; busy = o.id;
    try { const r = await rpc('dtf_printer_set_length', { p_order: o.id, p_length_cm: Math.round(v * 1000) / 10 }); toast('المتراج الجديد '+r.billed_meters+' م · '+r.print_amount+' دج'); ok = true; await reads.request(); }
    catch (e) { toast(errMsg(e), true); }
    busy = ''; return ok;
  }
  async function unclaim(o){if(!await liquidConfirm('إرجاع MD'+o.code+' إلى الطابور المشترك؟',{danger:true}))return;busy=o.id;try{await rpc('dtf_order_unclaim',{p_order:o.id});toast('أُرجعت إلى الطابور');await reads.request();}catch(e){toast(errMsg(e),true);}busy='';}
  async function cutDone(o){if(!await liquidConfirm('هل انتهى قصّ MD'+o.code+'؟'))return;busy=o.id;try{await rpc('dtf_order_cut_done',{p_order:o.id});toast('تمّ القصّ ✂️');await reads.request();}catch(e){toast(errMsg(e),true);}busy='';}
  let dead=false,thumbKey='',thumbAt=0;
  async function confirmManual(o){if(!await liquidConfirm('هل انتهت طباعة جميع ملفات هذه الطلبية؟'))return;try{await rpc('dtf_manual_confirm_print',{p_order:o.id});await reads.request();toast('أرسلت إلى الضغط');}catch(e){toast(errMsg(e),true);}}
  const reads=coalescedRead(async()=>{
    const result=await rpc('dtf_fast_print_queue');if(dead)return;
    list=result.orders||[];pendingManual=result.manual||[];rpc('dtf_cut_queue').then(c=>{if(!dead)cutList=c||[];}).catch(()=>{});rpc('dtf_work_orders').then(w=>{if(!dead)work=w||[];}).catch(()=>{});recovery=Object.fromEntries((result.recovery||[]).map(x=>[x.order_id,x]));loadError='';recoveryError='';
    badges.update(b=>({...b,work:list.filter(o=>o.status==='ready_to_print').length}));
    void loadBoard(true);
    const ids=list.filter(o=>['ready_to_print','printing'].includes(o.status)).map(o=>o.id).sort(),key=ids.join(',');
    if(key!==thumbKey||Date.now()-thumbAt>180000){const next=await orderThumbs(ids);if(!dead){th=next;thumbKey=key;thumbAt=Date.now();}}
  },{onError:e=>{if(!dead){loadError=errMsg(e);recoveryError=loadError;if(!list)list=[];}}});
  $: $workshopTick,reads.request();
  // Filet de sécurité : un changement fait par la direction peut arriver sans signal ; la liste se relit chaque minute tant que l'écran est visible, et au retour sur la fenêtre.
  const freshen=()=>{if(!dead&&document.visibilityState==='visible')reads.request();};
  const freshT=setInterval(freshen,60000);document.addEventListener('visibilitychange',freshen);
  onDestroy(()=>{dead=true;clearInterval(freshT);document.removeEventListener('visibilitychange',freshen);reads.dispose();});
  $: machines = ($board || []).filter(x => x.active);
  $: cur = machines.find(x=>x.id===$stationPick)||machines.find(x=>x.id===localMachine())||machines[0]||null;
  $: myMachine.set(cur?.id || null);
  $: queue = (list || []).filter(o => o.status === 'ready_to_print' && (!o.machine_id||o.machine_id===cur?.id) && machineCan($machineSvcs,cur?.id,o.service_id)).sort((a,b)=>(+b.industrial_priority||0)-(+a.industrial_priority||0)||new Date(a.updated_at)-new Date(b.updated_at));
  $: mine = (list || []).filter(o => o.status === 'printing' && o.printer_id === $me.id);
  $: done = (list || []).filter(o => ['printed', 'ready_pickup'].includes(o.status) && o.printer_id === $me.id && new Date(o.updated_at).toDateString() === new Date().toDateString());
  $: doneM = done.reduce((s, o) => s + +o.billed_meters, 0);
  const ageMin = iso => Math.max(0, Math.floor(minsSince(iso) || 0));
  const ageTxt = iso => { const x = ageMin(iso); return x < 60 ? x + ' د' : x < 1440 ? Math.floor(x / 60) + ' سا' : Math.floor(x / 1440) + ' ي'; };
  const ageCol = iso => { const x = ageMin(iso); return x < 60 ? '#5CC98A' : x < 240 ? '#F0B84A' : '#E5776D'; };
  const agePct = iso => Math.min(100, ageMin(iso) / 4.8);
  // Mètres imprimés par heure (lecture locale des commandes terminées aujourd'hui, sans requête en plus).
  $: hourBars = (() => { const by = {}; done.forEach(o => { const h = new Date(o.updated_at).getHours(); by[h] = (by[h] || 0) + +o.billed_meters; }); const hs = Object.keys(by).map(Number); const lo = hs.length ? Math.min(...hs, 8) : 8, hi = Math.max(lo + 5, ...(hs.length ? hs : [lo])); const mx = Math.max(1, ...Object.values(by)); return Array.from({ length: hi - lo + 1 }, (_, i) => { const h = lo + i, v = by[h] || 0; return { t: h, v: v ? +v.toFixed(1) : 0, h: Math.max(3, v / mx * 100) }; }); })();
  const recoveryNeed=(o,rec)=>o.production?.enabled?Number(o.production.remaining_m):rec&&rec.other_files===0&&rec.pending===0&&rec.unknown_targets===0&&rec.remaining_m!=null?Number(rec.remaining_m):Number(o.billed_meters);
  $: need = queue.reduce((s, o) => s + recoveryNeed(o,recovery[o.id]), 0);
  $: blocked = cur && (cur.status === 'down' || cur.status === 'maintenance');

  async function start(o) {
    if(o.design_handoff?.required&&!o.design_handoff.downloaded_by_me){openOrder(o.id, { work: true });return;}
    if (!cur) return toast('اختر الآلة أولاً', true);
    const rec=recovery[o.id],meters=recoveryNeed(o,rec);
    if(rec&&(rec.pending>0||rec.unknown_targets>0||!rec.auto_stock))return toast('راجع تقييم الاسترجاع وإعداد الخصم أولاً',true);
    if(o.production?.enabled?o.production.ready:rec?.all_ready)return finish(o);
    if(rec&&!await liquidConfirm('استكمل فقط الأمتار المتبقية لكل ملف، ولا تعِد طباعة الجزء الصالح. هل جهزت الملفات؟'))return;
    if (cur.roll_code && meters > +cur.roll_remaining && !await liquidConfirm(`الرولو فيه ${(+cur.roll_remaining).toFixed(1)} م فقط والطول التقديري ${meters.toFixed(2)} م. متابعة؟`)) return;
    busy = o.id;
    try { try{await rpc('dtf_start_printing', { p_order: o.id, p_machine: cur.id });}catch(e){if(!String(errMsg(e)).includes('طول الطباعة الفعلي'))throw e;const cm=Number(prompt('أدخل طول الطباعة الفعلي بالسنتيمتر'));if(!(cm>0)){busy='';return;}await rpc('dtf_start_printing_measured',{p_order:o.id,p_machine:cur.id,p_length_cm:cm});} toast(`سُجّل بدء الطباعة على ${cur.name} — الخصم حسب إعداد PrintExp`); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = '';
  }
  async function physicalFinish(o) {
    if(!await liquidConfirm('هل كل ملفات MD'+o.code+' مطبوعة فعلياً؟ سيتم إنهاء الطلبية رغم فرق القراءة دون تغيير الأمتار أو خصم المخزون مرة أخرى.'))return;
    busy=o.id;
    try{await rpc('dtf_confirm_physical_print',{p_order:o.id,p_confirmed:true});toast('تم تأكيد انتهاء الطباعة يدوياً');liveTick.update(n=>n+1);}catch(e){toast(errMsg(e),true);}finally{busy='';}
  }
  async function finish(o) {
    const press=o.order_type==='products'&&+o.press_qty_total>0;
    if(!await liquidConfirm('هل انتهت طباعة الطلبية MD'+o.code+'؟ تأكد من كل الملفات.'+(press?' ستذهب مباشرة إلى محطة الضغط.':'')))return;
    busy = o.id;
    try { await rpc('dtf_finish_printing', { p_order: o.id }); toast(press?'انتهت الطباعة، وصلت MD'+o.code+' إلى محطة الضغط':'انتهت الطباعة'); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = '';
  }
  $: claimed = queue.filter(o => o.printer_id === $me.id);
  // Le plus ancien à traiter : d'abord ce que j'ai déjà réservé, sinon le plus ancien de la file (jamais une commande à confirmer).
  $: next = [...claimed, ...queue.filter(o => o.printer_id !== $me.id)].find(o => !o.needs_confirmation) || null;
  const nextRun = o => o.printer_id === $me.id ? start(o) : claim(o);
  $: lv = cur ? machineLive(cur, clock) : null;
  $: stage = stageView({ machine: cur, live: lv, mine, orders: list || [], unlinked: jobs, checked: jobsReady });
  // Bons jamais imprimés : même règle que l'onglet « البونات ».
  async function loadSlips(){ try { const s = (await rpc('dtf_printer_slips')) || []; if (!dead) slipTodo = s.filter(x => x.kind !== 'waiting' && !(+x.slip_count > 0)).length; } catch (_) {} }
  $: $workshopTick, loadSlips();
  $: stationCounts.set({ work: list ? mine.length + queue.length : 0, design: designAvail.length + designMine.length, cut: cutList.length, slips: slipTodo, quality: qualityPending, history: done.length, machine: pendingManual.length });
  // Commandes à concevoir (photos sans fichier prêt) : prises par le designer OU par l'imprimeur.
  $: designAvail = (work || []).filter(o => o.status === 'new' && !o.designer_id);
  $: designMine = (work || []).filter(o => o.status === 'in_design' && o.designer_id === $me.id);
  async function designClaim(o){if(!await liquidConfirm('ستصمّم MD'+o.code+' بنفسك ثم تطبعها على '+(cur?.name||'آلتك')+'؟'))return;busy=o.id;try{await rpc('dtf_claim_order',{p_order:o.id});toast('MD'+o.code+' عندك: صمّمها ثم ارفع الملف');await reads.request();openOrder(o.id, { work: true });}catch(e){toast(errMsg(e),true);await reads.request();}busy='';}
  async function designRelease(o){const why=prompt('لماذا تُرجع MD'+o.code+' إلى قائمة التصميم؟');if(!why||why.trim().length<3)return;busy=o.id;try{await rpc('dtf_release_order',{p_order:o.id,p_reason:why.trim()});toast('رجعت إلى قائمة «تحتاج تصميم»');await reads.request();}catch(e){toast(errMsg(e),true);}busy='';}
  
  $: if (list) { const ids = new Set([...queue, ...designAvail].map(o => o.id)); if (knownQ && soundOn && [...ids].some(id => !knownQ.has(id))) beep(); knownQ = ids; }
</script>

<div class="ps">
  <OverrunAlert reload={() => reads.request()} />
  <!-- Petits écrans : le menu latéral est masqué, machines et onglets passent ici. -->
  <div class="ps-small">
    {#if machines.length > 1}<div class="ps-pick">{#each machines as mach}<button class="mp" class:on={mach.id===cur?.id} on:click={()=>stationPick.set(mach.id)}>{mach.name}</button>{/each}</div>{/if}
    <nav class="ps-tabs" aria-label="أقسام المحطة">{#each STATION_TABS as [id,icon,label]}<button class:on={tab===id} on:click={()=>go(id)}><Icon name={icon} size={17}/>{label}{#if $stationCounts[id]}<em>{$stationCounts[id]}</em>{/if}</button>{/each}</nav>
  </div>
  {#if cur && tab!=='work'}{@const rollLow = cur.roll_code && +cur.roll_remaining <= (+cur.alert_m || 10)}
    <button class="ps-strip st-{stripState(cur, clock)}" on:click={() => go('work')}>
      <i class="pulse"></i><b dir="auto">{cur.name}</b><span>{stripLabel(cur, clock)}</span>
      {#if stage.order}<b class="accent"><bdi>MD {stage.order.code}</bdi> · {stage.order.client_name||''}</b>{:else if stage.job}<span dir="ltr">{stage.job}</span>{/if}
      {#if stage.pct!=null}<div class="bar"><i style="width:{stage.pct}%"></i></div><bdi>{Math.round(stage.pct)}%</bdi>{/if}
      <span class="ps-roll" class:low={rollLow||!cur.roll_code}>{cur.roll_code?'الرولو '+m(cur.roll_remaining,1):'لا يوجد رولو'}</span>
    </button>
  {/if}
  <GreenQueue/>
  {#if loadError}<div class="notice warn">تعذر تحديث البيانات — {loadError}</div>{/if}
  {#if recoveryError}<div class="notice warn small">تعذر تحميل طابور الاسترجاع — {recoveryError}</div>{/if}

  {#if tab==='slips'}<PrinterSlips />
  {:else if tab==='quality'}<QualityReview machine={null}/>
  {:else if tab==='settings'}
    <!-- Retour à l'ancienne interface en un clic ; le choix reste sur cet ordinateur. -->
    <div class="card row between wrap" style="margin-bottom:12px"><div><b>واجهة محطة الطباعة</b><div class="muted small">يمكنك الرجوع إلى القديمة في أي وقت. الاختيار خاص بهذا الحاسوب.</div></div><div class="ui2" role="group" aria-label="واجهة المحطة"><button class:on={$stationUi==='new'} aria-pressed={$stationUi==='new'} on:click={()=>{setStationUi('new');go('work');}}>الجديدة</button><button class:on={$stationUi==='old'} aria-pressed={$stationUi==='old'} on:click={()=>{setStationUi('old');go('work');}}>القديمة</button></div></div>
    <ThermalSettings />
    <div class="card row between" style="margin-top:12px"><span>صوت عند وصول طلبية جديدة للطابور</span><label class="sw"><input type="checkbox" checked={soundOn} on:change={e => { soundOn = e.currentTarget.checked; try { localStorage.setItem('ps_sound', soundOn ? '1' : '0'); } catch (_) {} if (soundOn) beep(); }} /><i></i></label></div>
  {:else if tab==='design' && $stationUi==='new'}<StationDesign avail={designAvail} mine={designMine} {cur} {busy} claim={designClaim} release={designRelease} reload={()=>reads.request()}/>
  {:else if tab==='design'}
    {#if designMine.length}<section class="blk"><div class="bh"><div><h3>تنتظر تصميمك</h3><p>صمّمها في Photoshop، ثم ارفع الملف النهائي من «فتح ورفع التصميم». بعدها تصبح جاهزة للطباعة عندك أنت.</p></div><span class="cnt on">{designMine.length}</span></div>
      <div class="cards">{#each designMine as o (o.id)}<article class="dc mine"><div class="dh"><span class="age" style="--c:{ageCol(o.created_at)};--p:{agePct(o.created_at)}%"><b>{ageTxt(o.created_at)}</b></span><div class="di"><bdi class="code">MD{o.code}</bdi><span>{o.client_name || ''}</span></div></div>
        {#if o.return_reason}<p class="rt">ملف مُرجَع: {o.return_reason}</p>{/if}{#if o.client_note}<p class="nt">{o.client_note}</p>{/if}
        <div class="da">{#if o.client_phone}<a class="rb" href="tel:{o.client_phone}" title="اتصال بالزبون" aria-label="اتصال بالزبون"><Icon name="phone" size={18} /></a>{/if}<button class="pill go" on:click={() => openOrder(o.id, { work: true })}>فتح ورفع التصميم</button><button class="pill" disabled={busy===o.id} on:click={() => designRelease(o)}>إرجاع</button></div></article>{/each}</div></section>{/if}
    <section class="blk"><div class="bh"><div><h3>تحتاج تصميم</h3><p>طلبيات فيها صور فقط. إذا أخذتها تبقى عندك: تصمّمها ثم تطبعها، وتختفي من عند المصمم.</p></div><span class="cnt">{designAvail.length}</span></div>
      <div class="cards">{#each designAvail as o (o.id)}<article class="dc"><div class="dh"><span class="age" style="--c:{ageCol(o.created_at)};--p:{agePct(o.created_at)}%"><b>{ageTxt(o.created_at)}</b></span><div class="di"><bdi class="code">MD{o.code}</bdi><span>{o.client_name || ''}</span></div></div>
        {#if o.return_reason}<p class="rt">ملف مُرجَع: {o.return_reason}</p>{/if}{#if o.client_note}<p class="nt">{o.client_note}</p>{/if}
        <div class="da">{#if o.client_phone}<a class="rb" href="tel:{o.client_phone}" title="اتصال بالزبون" aria-label="اتصال بالزبون"><Icon name="phone" size={18} /></a>{/if}<button class="pill go" disabled={busy===o.id||!cur} on:click={() => designClaim(o)}>أنا أصممها وأطبعها</button><button class="pill" on:click={() => openOrder(o.id, { work: true })}>التفاصيل</button></div></article>
      {:else}<div class="okb">لا توجد طلبيات تحتاج تصميماً الآن ✓</div>{/each}</div></section>
  {:else if tab==='cut'}<section class="blk"><div class="bh"><div><h3>طلبيات للقصّ</h3><p>بعد الطباعة، اقصّ ثم اضغط «تمّ القصّ»: يصل الإشعار للزبون وتصبح جاهزة.</p></div><span class="cnt on">{cutList.length}</span></div>
    <div class="cards">{#each cutList as o (o.id)}<article class="dc" class:wait={o.status!=='printed'}><div class="dh"><span class="sc"><Icon name="scissors" size={24}/></span><div class="di"><bdi class="code">MD{o.code}</bdi><span>{o.client_name}</span></div><span class="chip c-violet">{o.label||'مع القصّ'}</span></div>
      <div class="meta"><span>{o.service_name}</span><span dir="ltr">{m(o.billed_meters)}</span><span>{o.files} ملف</span></div>
      {#if o.status==='printed'}<button class="pill go lg" disabled={busy===o.id} on:click={()=>cutDone(o)}><Icon name="scissors" size={18}/>تمّ القصّ</button>{:else}<div class="pill idle">قيد الطباعة</div>{/if}</article>
    {:else}<div class="okb">لا توجد طلبيات تنتظر القصّ ✓</div>{/each}</div></section>
  {:else if tab==='history' && $stationUi==='new'}<StationDone {done} {doneM} waste={cur?.waste_today} reload={()=>reads.request()}/>
  {:else if tab==='history'}
    <div class="tanks"><StationGauge size={150} t="طبعت اليوم" n={done.length} s={m(doneM, 1)} level={done.length / 8}/><StationGauge size={150} t="في الطابور" n={queue.length} s={m(need, 1)} level={queue.length / 8} tone={queue.length > 8 ? 'a' : 'g'}/><StationGauge size={150} t="عندي الآن" n={mine.length} s="طلبية" level={mine.length / 6}/></div>
    <section class="card hours"><div class="bh"><h3>الأمتار المطبوعة خلال اليوم</h3><span class="muted small">حسب الساعة</span></div><div class="bars">{#each hourBars as h}<div><b>{h.v ? h.v : ''}</b><span class="t" style="height:{h.h}%;opacity:{h.v ? 1 : .25}"></span><em>{h.t}:00</em></div>{/each}</div></section>
    <section class="blk"><div class="bh"><h3>الطلبيات المكتملة اليوم</h3></div><div class="cards">{#each done as o}<div class="dn"><span class="ck"><Icon name="check" size={20}/></span><bdi class="code">MD{o.code}</bdi><span class="grow">{o.client_name || ''}<small dir="ltr">{m(o.billed_meters)}</small></span><button class="pill" on:click={()=>openOrder(o.id, { work: true })}>التفاصيل</button></div>{:else}<p class="muted">لا توجد طلبيات مكتملة اليوم.</p>{/each}</div></section>
  {:else if !list}<div class="spinner"></div>
  {:else if !cur}<div class="card empty"><Icon name="machine" size={38} /><h3 style="margin-top:8px">بانتظار تعيين الآلة</h3><div class="small">اربط حاسوب الطباعة أو اطلب من المدير إسناد آلة.</div></div>
  {:else if tab==='machine'}
    <div class="ps-machine">
      <div class="col">
        <MachineCard x={cur} big selected on:open={() => openSheet(MachineSheet, { id: cur.id })} />
        <div class="grid g2"><button class="btn quiet lg" on:click={() => openSheet(MachineSheet, { id: cur.id })}><Icon name="roll" size={20} />الرولو والحالة</button><button class="btn quiet lg" on:click={() => openModal(Waste, { machine: cur?.id })}><Icon name="scissors" size={20} />هدر</button></div>
        {#if cur?.roll_code && need > +cur.roll_remaining}<div class="notice warn small">الطابور يحتاج {m(need, 1)} ورولو {cur.name} فيه {m(cur.roll_remaining, 1)} — جهّز الرولو التالي.</div>{/if}
        {#if !cur.roll_code}<div class="notice warn small">لا يوجد رولو مركّب على {cur.name}. ركّب رولو قبل الطباعة.</div>{/if}
      </div>
      <div class="col"><UnlinkedJobs /><QualityReview machine={cur.id} compact={true}/>
        {#each pendingManual as o}<div class="card row between"><b>MD{o.code} — تأكيد انتهاء جميع الملفات</b><button class="btn ok" on:click={()=>confirmManual(o)}>كل الملفات مطبوعة</button></div>{/each}
        <IndustrialPanel x={cur} /></div>
    </div>
  {:else if $stationUi==='new'}
    <StationDesk {cur} {stage} {lv} orders={list||[]} now={clock} {need} doneN={done.length} {doneM} {mine} {claimed} {queue} {th} {recovery} {busy} {blocked} {claim} {unclaim} {start} {finish} {physicalFinish} needOf={o=>recoveryNeed(o,recovery[o.id])} reload={()=>reads.request()} {go}>
      <UnlinkedJobs station candidates={[...(list||[])].sort((a,b)=>Number(b.printer_id===$me.id)-Number(a.printer_id===$me.id))} bind:jobs bind:ready={jobsReady}/>
      {#each pendingManual as o}<div class="card row between wrap"><b>MD {o.code}: هل طُبعت جميع الملفات؟</b><button class="btn ok" on:click={()=>confirmManual(o)}>كل الملفات مطبوعة</button></div>{/each}
    </StationDesk>
    <QualityReview machine={cur.id} compact={true} hideEmpty bind:pendingCount={qualityPending}/>
  {:else}
    <StationWork {cur} stageOrder={stage.order?.status==='printing'&&stage.order.printer_id===$me.id?stage.order:null} {mine} {claimed} {queue} {th} {recovery} {busy} {blocked} {claim} {unclaim} {start} {finish} {physicalFinish} {saveLength} needOf={o=>recoveryNeed(o,recovery[o.id])} reload={()=>reads.request()} {go}>
      <StationStage {cur} {stage} thumbs={stage.order ? th[stage.order.id] || [] : []} {need} {busy} {finish} {physicalFinish} {go} {next} {nextRun} {blocked} queueN={queue.length} doneN={done.length} {doneM}/>
      <UnlinkedJobs station candidates={[...(list||[])].sort((a,b)=>Number(b.printer_id===$me.id)-Number(a.printer_id===$me.id))} bind:jobs bind:ready={jobsReady}/>
      {#each pendingManual as o}<div class="card row between wrap"><b>MD {o.code}: هل طُبعت جميع الملفات؟</b><button class="btn ok" on:click={()=>confirmManual(o)}>كل الملفات مطبوعة</button></div>{/each}
    </StationWork>
    <QualityReview machine={cur.id} compact={true} hideEmpty bind:pendingCount={qualityPending}/>
  {/if}
</div>

<style>
  .ui2 { display: flex; padding: 4px; border-radius: 25px; background: #0000004d; } .ui2 button { min-height: 42px; padding: 0 22px; border-radius: 21px; font-weight: 700; } .ui2 .on { color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); }
  .ps { display: grid; gap: 18px; }
  .ps-small { display: none; gap: 8px; }
  .ps-pick { display: flex; gap: 6px; overflow-x: auto; }
  .mp { flex: none; min-height: 40px; padding: 0 16px; border-radius: 20px; background: #1F2D25; font-weight: 600; } .mp.on { background: var(--accent2); color: var(--accent-ink); }
  .ps-tabs { display: flex; gap: 4px; overflow-x: auto; }
  .ps-tabs button { flex: none; min-height: 42px; padding: 0 14px; border-radius: 21px; font-weight: 600; color: var(--muted); display: inline-flex; gap: 7px; align-items: center; } .ps-tabs button.on { background: #2FA46338; color: var(--text); }
  .ps-tabs em { font-style: normal; color: var(--accent3); }
  .ps-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; width: 100%; min-height: 58px; padding: 8px 24px; border-radius: 29px; background: var(--card); box-shadow: inset 0 0 0 1px #ffffff14; text-align: start; } .ps-strip:hover { background: var(--card2); }
  .pulse { width: 10px; height: 10px; border-radius: 50%; background: #6b7280; } .st-ready .pulse { background: var(--accent3); } .st-printing .pulse { background: var(--green); } .st-down .pulse { background: var(--red); } .st-stale .pulse { background: var(--amber); }
  .ps-strip .bar { flex: 1 1 120px; height: 6px; border-radius: 9px; background: #ffffff1a; overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 9px; background: var(--accent2); transition: width .8s; }
  .ps-roll { margin-inline-start: auto; color: var(--muted); } .ps-roll.low { color: #FF9C9C; }
  .blk { display: grid; gap: 12px; } .bh { display: flex; align-items: center; gap: 12px; padding: 0 6px; } .bh > div { flex: 1; min-width: 0; } .bh h3 { font-size: 20px; font-weight: 700; } .bh p { margin: 2px 0 0; color: var(--muted); font-size: 14px; }
  .cnt { min-width: 30px; padding: 2px 12px; border-radius: 15px; text-align: center; font-size: 14px; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; color: #C3D1C9; } .cnt.on { background: #5CC98A2e; box-shadow: inset 0 0 0 1px #5CC98A66; color: #8FF0BC; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 390px), 1fr)); gap: 14px; align-items: start; }
  .dc { display: grid; gap: 12px; padding: 16px 18px; border-radius: 28px; background: #111C16; box-shadow: inset 0 0 0 1px #24372B; } .dc.mine { box-shadow: inset 0 0 0 1px #5CC98A; } .dc.wait { opacity: .7; }
  .dh { display: flex; align-items: center; gap: 14px; } .di { flex: 1; min-width: 0; line-height: 1.3; display: grid; } .di .code { font-size: 28px; font-weight: 700; } .di span { font-size: 17px; font-weight: 600; }
  .age { flex: none; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--c) var(--p), #22332A 0); } .age b { display: grid; place-items: center; width: 45px; height: 45px; border-radius: 50%; background: #0B1610; font-size: 12px; text-align: center; line-height: 1.1; }
  .sc { flex: none; width: 54px; height: 54px; border-radius: 50%; display: grid; place-items: center; background: #3A2D6A; color: #D9CCFF; }
  .rt { margin: 0; padding: 10px 14px; border-radius: 16px; background: #3A2D0C; color: #FFD9A0; font-size: 14px; } .nt { margin: 0; padding: 10px 14px; border-radius: 16px; background: #ffffff0d; font-size: 14px; white-space: pre-wrap; }
  .da { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; } .meta { display: flex; justify-content: space-between; gap: 8px; color: var(--muted); font-size: 14px; }
  .rb { flex: none; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: #18241D; box-shadow: inset 0 0 0 1px #2A3D32; color: var(--text); }
  .pill { min-height: 46px; padding: 0 18px; border-radius: 23px; background: #ffffff0f; box-shadow: inset 0 0 0 1px #ffffff22; color: var(--text); font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap; } .pill:disabled { opacity: .5; cursor: not-allowed; } .pill:hover:not(:disabled) { background: #ffffff1c; }
  .pill.go { flex: 1 1 160px; background: linear-gradient(#86E8AE, #4DBB7C); color: #04140B; font-weight: 800; box-shadow: inset 0 1px 0 #ffffff77, 0 10px 24px -12px #5CC98A; } .pill.go.lg { min-height: 52px; border-radius: 26px; font-size: 16px; } .pill.idle { cursor: default; color: var(--muted); }
  .okb { grid-column: 1 / -1; padding: 34px; text-align: center; border-radius: 28px; border: 1px dashed #2C5A40; background: radial-gradient(120% 140% at 50% 0, #7FE0A722, transparent 70%); color: #9DE6BC; font-weight: 700; font-size: 17px; }
  .tanks { display: flex; flex-wrap: wrap; justify-content: center; gap: 22px; padding: 6px 0; }
  .hours { padding: 18px 20px; border-radius: 28px; } .bars { display: flex; align-items: flex-end; gap: 10px; height: 170px; margin-top: 10px; } .bars > div { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 6px; } .bars b { font-size: 12px; color: #A8E2BF; font-variant-numeric: tabular-nums; } .bars .t { width: 100%; max-width: 54px; border-radius: 12px 12px 4px 4px; background: linear-gradient(#2C8F5A, #1B6E44); transition: height .8s cubic-bezier(.3,1.3,.5,1); } .bars em { font-style: normal; font-size: 12px; color: var(--muted); }
  .dn { display: flex; align-items: center; gap: 14px; padding: 12px 14px 12px 18px; border-radius: 26px; background: #111C16; box-shadow: inset 0 0 0 1px #24372B; } .dn .code { font-size: 22px; font-weight: 700; } .dn .grow { display: grid; line-height: 1.35; font-weight: 600; } .dn small { color: var(--muted); font-weight: 400; } .ck { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: #1F6B42; }
  .ps-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; } .ps-stats div { display: grid; justify-items: center; padding: 12px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ps-stats b { font-size: 26px; } .ps-stats span { color: var(--muted); font-size: 12px; } .ps-stats em { font-style: normal; font-size: 12px; color: var(--accent3, #a2eac0); }
  .ps-machine { display: grid; grid-template-columns: 380px 1fr; gap: 14px; align-items: start; } .col { display: grid; gap: 12px; }
  .note { white-space: pre-wrap; } .orange { color: #fdba74; } .red { color: #f87171; }
  .sw { position: relative; width: 50px; height: 28px; cursor: pointer; margin: 0; } .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
  .sw i { position: absolute; inset: 0; border-radius: 999px; background: #3a4a40; } .sw i::after { content: ''; position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: transform .2s; }
  .sw input:checked + i { background: var(--accent, #2fa463); } .sw input:checked + i::after { transform: translateX(-22px); }
  @media (max-width: 1000px) { .ps-machine { grid-template-columns: 1fr; } }
  @media (max-width: 900px), (pointer:coarse) and (max-width:1100px) { .ps-small { display: grid; } }
</style>
