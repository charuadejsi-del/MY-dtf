<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import BinStatus from '../components/BinStatus.svelte';
  import GreenQueue from '../components/GreenQueue.svelte';
  import ConfirmationPanel from '../components/ConfirmationPanel.svelte';
  import ThermalSettings from '../components/ThermalSettings.svelte';
  import PrinterSlips from '../components/PrinterSlips.svelte';
  import StationBoard from '../components/StationBoard.svelte';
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
  import LiveTimer from '../components/LiveTimer.svelte';
  import Thumbs from '../components/Thumbs.svelte';
  import Icon from '../components/Icon.svelte';
  import OrderSheet from './OrderSheet.svelte';
  import MachineSheet from './MachineSheet.svelte';
  import Waste from './Waste.svelte';
  import QualityReview from '../components/QualityReview.svelte';
  import IndustrialPanel from '../components/IndustrialPanel.svelte';

  let selectedMachine=null;
  let recovery={},recoveryError='',recoverySeq=0;
  let work = [], list = null, th = {}, busy = '', pendingManual=[], tab='station', search='', loadError='', cutList=[], tabSet=false;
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
  let lenEdit = null, lenValue = '';
  function openLen(o){ lenEdit = o.id; lenValue = (+o.billed_meters || 0) > 0 ? String(+o.billed_meters) : ''; }
  async function saveLen(o){
    const v = parseFloat(String(lenValue).replace(',', '.'));
    if (!(v > 0)) { toast('أدخل المتراج بالمتر (مثال 3.75)', true); return; }
    if (!await liquidConfirm('تعديل متراج MD'+o.code+' إلى '+v+' م؟ يُعاد حساب المبلغ بنفس سعر المتر ويُبلَّغ الزبون.')) return;
    busy = o.id;
    try { const r = await rpc('dtf_printer_set_length', { p_order: o.id, p_length_cm: Math.round(v * 1000) / 10 }); toast('المتراج الجديد '+r.billed_meters+' م · '+r.print_amount+' دج'); lenEdit = null; await reads.request(); }
    catch (e) { toast(errMsg(e), true); }
    busy = '';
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
  onDestroy(()=>{dead=true;reads.dispose();});
  $: machines = ($board || []).filter(x => x.active);
  $: cur = machines.find(x=>x.id===selectedMachine)||machines.find(x=>x.id===localMachine())||machines[0]||null;
  $: myMachine.set(cur?.id || null);
  $: queue = (list || []).filter(o => o.status === 'ready_to_print' && (!o.machine_id||o.machine_id===cur?.id) && machineCan($machineSvcs,cur?.id,o.service_id)).sort((a,b)=>(+b.industrial_priority||0)-(+a.industrial_priority||0)||new Date(a.updated_at)-new Date(b.updated_at));
  $: filtered=queue.filter(o=>!search||('MD'+o.code+' '+(o.client_name||'')+' '+(o.client_note||'')).toLowerCase().includes(search.toLowerCase()));
  $: mine = (list || []).filter(o => o.status === 'printing' && o.printer_id === $me.id);
  $: done = (list || []).filter(o => ['printed', 'ready_pickup'].includes(o.status) && o.printer_id === $me.id && new Date(o.updated_at).toDateString() === new Date().toDateString());
  $: doneM = done.reduce((s, o) => s + +o.billed_meters, 0);
  const recoveryNeed=(o,rec)=>o.production?.enabled?Number(o.production.remaining_m):rec&&rec.other_files===0&&rec.pending===0&&rec.unknown_targets===0&&rec.remaining_m!=null?Number(rec.remaining_m):Number(o.billed_meters);
  const prodTime=s=>{const n=Math.max(0,Math.floor(Number(s)||0));return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(v=>String(v).padStart(2,'0')).join(':')};
  $: need = queue.reduce((s, o) => s + recoveryNeed(o,recovery[o.id]), 0);
  $: blocked = cur && (cur.status === 'down' || cur.status === 'maintenance');
  const mName = id => machines.find(x => x.id === id)?.name || '';

  async function start(o) {
    if(o.design_handoff?.required&&!o.design_handoff.downloaded_by_me){openSheet(OrderSheet,{id:o.id,work:true});return;}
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
    if(!await liquidConfirm('هل انتهت طباعة الطلبية MD'+o.code+'؟ تأكد من كل الملفات.'))return;
    busy = o.id;
    try { await rpc('dtf_finish_printing', { p_order: o.id }); toast('انتهت الطباعة'); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = '';
  }
  $: claimed = queue.filter(o => o.printer_id === $me.id);
  // Commandes à concevoir (photos sans fichier prêt) : prises par le designer OU par l'imprimeur.
  $: designAvail = (work || []).filter(o => o.status === 'new' && !o.designer_id);
  $: designMine = (work || []).filter(o => o.status === 'in_design' && o.designer_id === $me.id);
  async function designClaim(o){if(!await liquidConfirm('ستصمّم MD'+o.code+' بنفسك ثم تطبعها على '+(cur?.name||'آلتك')+'؟'))return;busy=o.id;try{await rpc('dtf_claim_order',{p_order:o.id});toast('MD'+o.code+' عندك: صمّمها ثم ارفع الملف');await reads.request();openSheet(OrderSheet,{id:o.id,work:true});}catch(e){toast(errMsg(e),true);await reads.request();}busy='';}
  async function designRelease(o){const why=prompt('لماذا تُرجع MD'+o.code+' إلى قائمة التصميم؟');if(!why||why.trim().length<3)return;busy=o.id;try{await rpc('dtf_release_order',{p_order:o.id,p_reason:why.trim()});toast('رجعت إلى قائمة «تحتاج تصميم»');await reads.request();}catch(e){toast(errMsg(e),true);}busy='';}
  
  $: if (list) { const ids = new Set([...queue, ...designAvail].map(o => o.id)); if (knownQ && soundOn && [...ids].some(id => !knownQ.has(id))) beep(); knownQ = ids; }
</script>

<div class="ps">
  <!-- Bandeau : machines + état en direct -->
  <header class="ps-head">
    <div class="ps-title"><span class="ps-kicker">NEXUS · محطة الطباعة</span><h2>{cur ? cur.name : 'محطة الطباعة'}</h2></div>
    {#if machines.length > 1}<div class="ps-pick">{#each machines as mach}<button class="mp" class:on={mach.id===cur?.id} on:click={()=>selectedMachine=mach.id}><i class="dot {mach.status}"></i>{mach.name}</button>{/each}</div>{/if}
    <button class="btn quiet sm" on:click={()=>liveTick.update(n=>n+1)}><Icon name="refresh" size={16}/> تحديث</button>
  </header>
  {#if cur && tab!=='station'}{@const lv = machineLive(cur, clock)}{@const rollLow = cur.roll_code && +cur.roll_remaining <= (+cur.alert_m || 10)}
    <button class="ps-strip st-{stripState(cur, clock)}" on:click={() => tab = 'machine'}>
      <div class="ps-strip-a"><i class="pulse"></i><b>{stripLabel(cur, clock)}</b><span class="faint small">{($machineSvcs[cur.id]||[$machineSvc[cur.id]]).map(svcName).join(' + ')}</span></div>
      {#if lv?.job_name}<div class="ps-strip-job"><span class="small">{lv.job_name}</span><div class="bar"><i style="width:{Math.min(100, Math.max(0, (+lv.progress > 1 ? +lv.progress : +lv.progress * 100) || 0))}%"></i></div><span class="faint tiny">{lv.printed_m != null ? m(lv.printed_m) : ''}{lv.planned_m ? ' من ' + m(lv.planned_m) : ''}</span></div>{/if}
      <div class="ps-roll" class:low={rollLow}>{#if cur.roll_code}<span class="faint tiny">رولو {cur.roll_code}</span><div class="bar"><i style="width:{Math.min(100, 100 * (+cur.roll_remaining) / Math.max(1, +cur.roll_length || +cur.roll_remaining || 1))}%"></i></div><b class="small">{m(cur.roll_remaining, 1)}</b>{:else}<b class="small red">لا يوجد رولو</b>{/if}</div>
    </button>
  {/if}
  <GreenQueue/>
  {#if loadError}<div class="notice warn">تعذر تحديث البيانات — {loadError}</div>{/if}
  {#if recoveryError}<div class="notice warn small">تعذر تحميل طابور الاسترجاع — {recoveryError}</div>{/if}

  <nav class="ps-tabs">{#each [['station','المحطة',null],['queue','الطابور',queue.length],['mine','عندي',mine.length+claimed.length],['design','تصميم 🎨',designAvail.length+designMine.length],['cut','للقصّ ✂️',cutList.length],['machine','الآلة',null],['slips','البونات',null],['quality','الجودة',null],['history','اليوم',done.length],['settings','الإعدادات',null]] as t}<button class:on={tab===t[0]} on:click={()=>tab=t[0]}>{t[1]}{#if t[2]}<em>{t[2]}</em>{/if}</button>{/each}</nav>

  {#if tab==='slips'}<PrinterSlips />
  {:else if tab==='quality'}<QualityReview machine={null}/>
  {:else if tab==='settings'}<ThermalSettings />
    <div class="card row between" style="margin-top:12px"><span>🔔 صوت عند وصول طلبية جديدة للطابور</span><label class="sw"><input type="checkbox" checked={soundOn} on:change={e => { soundOn = e.currentTarget.checked; try { localStorage.setItem('ps_sound', soundOn ? '1' : '0'); } catch (_) {} if (soundOn) beep(); }} /><i></i></label></div>
  {:else if tab==='design'}
    {#if designMine.length}<div class="card"><h3>تنتظر تصميمك</h3><p class="muted small">صمّمها في Photoshop، ثم ارفع الملف النهائي من «فتح ورفع التصميم». بعدها تصبح جاهزة للطباعة عندك أنت.</p>
      {#each designMine as o (o.id)}<div class="tile"><div class="grow"><b>MD{o.code}</b> · {o.client_name || ''}{#if o.return_reason}<div class="small orange">ملف مُرجَع: {o.return_reason}</div>{/if}{#if o.client_note}<div class="faint small note">{o.client_note}</div>{/if}</div>
        <div class="row" style="gap:6px">{#if o.client_phone}<a class="btn quiet sm" href="tel:{o.client_phone}" title="اتصال بالزبون"><Icon name="phone" size={16} /></a>{/if}<button class="btn ok" on:click={() => openSheet(OrderSheet, { id: o.id, work: true })}>فتح ورفع التصميم</button><button class="btn quiet sm" disabled={busy===o.id} on:click={() => designRelease(o)}>إرجاع</button></div></div>{/each}</div>{/if}
    <div class="card" style="margin-top:12px"><h3>تحتاج تصميم</h3><p class="muted small">طلبيات فيها صور فقط. إذا أخذتها تبقى عندك: تصمّمها ثم تطبعها، وتختفي من عند المصمم.</p>
      {#each designAvail as o (o.id)}<div class="tile"><div class="grow"><b>MD{o.code}</b> · {o.client_name || ''} <span class="faint small">· منذ {dur(minsSince(o.created_at))}</span>{#if o.return_reason}<div class="small orange">ملف مُرجَع: {o.return_reason}</div>{/if}{#if o.client_note}<div class="faint small note">{o.client_note}</div>{/if}</div>
        <div class="row" style="gap:6px">{#if o.client_phone}<a class="btn quiet sm" href="tel:{o.client_phone}" title="اتصال بالزبون"><Icon name="phone" size={16} /></a>{/if}<button class="btn quiet sm" on:click={() => openSheet(OrderSheet, { id: o.id, work: true })}>التفاصيل</button><button class="btn" disabled={busy===o.id||!cur} on:click={() => designClaim(o)}>أنا أصممها وأطبعها</button></div></div>
      {:else}<p class="muted">لا توجد طلبيات تحتاج تصميماً الآن.</p>{/each}</div>
  {:else if tab==='cut'}<div class="card"><h3>طلبيات للقصّ</h3><p class="muted small">بعد الطباعة، اقصّ ثم اضغط «تمّ القصّ» — يصل الإشعار للزبون وتصبح جاهزة.</p>
    {#each cutList as o (o.id)}<div class="tile"><div class="grow"><b>MD{o.code}</b> · {o.service_name} <span class="chip c-violet">{o.label||'مع القصّ'}</span><div class="muted small">{o.client_name} · {m(o.billed_meters)} · {o.files} ملف</div></div>
      {#if o.status==='printed'}<button class="btn ok" disabled={busy===o.id} on:click={()=>cutDone(o)}>✂️ تمّ القصّ</button>{:else}<span class="faint small">قيد الطباعة</span>{/if}</div>
    {:else}<p class="muted">لا توجد طلبيات تنتظر القصّ.</p>{/each}</div>
  {:else if tab==='history'}
    <div class="ps-stats"><div><b>{done.length}</b><span>طبعت اليوم</span><em>{m(doneM, 1)}</em></div><div><b>{queue.length}</b><span>في الطابور</span><em>{m(need, 1)}</em></div><div><b class="green">{mine.length}</b><span>عندي الآن</span></div></div>
    <div class="card" style="margin-top:12px"><h3>الطلبيات المكتملة اليوم</h3>{#each done as o}<div class="tile"><b>MD{o.code}</b><span class="grow">{o.client_name || ''} · {m(o.billed_meters)}</span><button class="btn quiet sm" on:click={()=>openSheet(OrderSheet,{id:o.id,work:true})}>التفاصيل</button></div>{:else}<p class="muted">لا توجد طلبيات مكتملة اليوم.</p>{/each}</div>
  {:else if !list}<div class="spinner"></div>
  {:else if !cur}<div class="card empty"><Icon name="machine" size={38} /><h3 style="margin-top:8px">بانتظار تعيين الآلة</h3><div class="small">اربط حاسوب الطباعة أو اطلب من المدير إسناد آلة.</div></div>
  {:else if tab==='station'}
    <StationBoard {cur} {clock} {mine} {claimed} {queue} {done} {doneM} {th} {busy} {blocked} cutCount={cutList.length} label={stripLabel} state={stripState} {claim} {start} {finish} {physicalFinish} go={t=>tab=t}/>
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
  {:else}
    {#if blocked}<div class="notice bad small">{cur.name} في {cur.status === 'down' ? 'عطل' : 'صيانة'} — أبلغ المدير أو أعدها للعمل بعد الإصلاح.</div>{/if}
    {#if tab==='mine'}
      {#each mine as o (o.id)}{@const pr = o.production?.enabled ? o.production : null}{@const pct = pr ? Math.min(100, 100 * (+pr.accepted_m) / Math.max(0.001, +pr.target_m)) : 0}
        <section class="now">
          <div class="now-info">
            <span class="now-kicker">● الآن أطبع</span>
            <h3>طلبية {num(o.code)}</h3><BinStatus bins={o.bins}/>
            {#if o.client_name}<div class="accent"><b>{o.client_name}</b>{#if o.client_phone}<a class="btn quiet sm" style="margin-right:6px" href="tel:{o.client_phone}" title="اتصال بالزبون"><Icon name="phone" size={14} /></a>{/if}</div>{/if}
            <div class="chips"><span class="chip c-gray">{svcName(o.service_id || 'dtf')}</span>{#if o.opt_label}<span class="chip c-violet">{o.opt_label}</span>{/if}</div>
            <Thumbs list={th[o.id]} max={4} h={64} />
          </div>
          <div class="now-ring">
            {#if pr}<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" class="trk"/><circle cx="60" cy="60" r="50" class="val" style="stroke-dasharray:{2*Math.PI*50};stroke-dashoffset:{2*Math.PI*50*(1-pct/100)}"/></svg><div class="ring-c"><b>{Math.round(pct)}%</b><span>{m(pr.accepted_m, 1)}</span></div>
            {:else}<div class="ring-c static"><LiveTimer since={o.print_started_at || o.updated_at}/></div>{/if}
          </div>
          {#if pr}<div class="now-stats">
            <div><span>المطلوب</span><b>{m(pr.target_m, 2)}</b></div>
            <div><span>المتبقي</span><b class="accent">{m(pr.remaining_m, 2)}</b></div>
            <div><span>الوقت</span><b dir="ltr">{prodTime(pr.elapsed_seconds)}</b>{#if +pr.accepted_m > 0.2 && +pr.elapsed_seconds > 60}<em>يبقى ≈ <span dir="ltr">{prodTime(+pr.remaining_m / (+pr.accepted_m / +pr.elapsed_seconds))}</span></em>{/if}</div>
          </div>{#if pr.pending > 0}<div class="notice warn small">طبعات تحتاج تقييم الجودة: {pr.pending}</div>{/if}{/if}
          <div class="now-actions">
            <button class="btn ok lg" disabled={busy === o.id || (pr && !pr.ready)} on:click={() => finish(o)}><Icon name="check" size={20} />انتهت الطباعة</button>
            {#if pr && !pr.ready && +pr.pending===0 && +pr.remaining_m>0}<button class="btn quiet" disabled={busy===o.id} on:click={()=>physicalFinish(o)}>تأكيد الانتهاء يدوياً</button>{/if}
            {#if pr && !pr.ready}<span class="faint tiny">يُفعَّل عند اكتمال الأمتار الصالحة وتقييم الطبعات</span>{/if}
            <button class="btn quiet sm" on:click={()=>openSheet(OrderSheet,{id:o.id,work:true})}>التفاصيل والخيارات</button>
          </div>
        </section>
      {/each}
      {#if !mine.length && !claimed.length}<div class="card empty"><Icon name="play" size={30} /><div>لا توجد طلبية عندك — اضغط «أنا أعملها» في الطابور</div></div>{/if}
      {#if claimed.length}<div class="section-title" style="margin-top:12px">حجزتها — جاهزة للبدء</div>{/if}
    {:else}
      <div class="ps-stats"><div><b>{queue.length}</b><span>في الطابور</span><em>{m(need, 1)}</em></div><div><b class="green">{mine.length + claimed.length}</b><span>عندي</span></div><div><b>{done.length}</b><span>طبعت اليوم</span><em>{m(doneM, 1)}</em></div></div>
      {#if queue.length > 3}<input class="ps-search" bind:value={search} placeholder="🔍 بحث برقم الطلبية أو الزبون">{/if}
    {/if}

    <div class="qgrid">
      {#each (tab === 'mine' ? claimed : filtered) as o, i (o.id)}{@const pr = o.production?.enabled ? o.production : null}{@const rec = recovery[o.id]}{@const needM = recoveryNeed(o, rec)}
        <article class="qcard" class:first={i === 0 && tab === 'queue'} class:pending={o.needs_confirmation}>
          <div class="q-top">
            <button class="tb" on:click={() => openSheet(OrderSheet, { id: o.id, work: true })}><Thumbs list={th[o.id]} max={2} h={56} /></button>
            <div class="grow"><b class="q-code">طلبية {num(o.code)}</b><BinStatus bins={o.bins}/><div class="faint small">{o.trusted ? '⭐ ' : ''}{o.client_name || ''} · ينتظر {dur(minsSince(o.updated_at))}</div></div>
            {#if o.client_phone}<a class="btn quiet sm" href="tel:{o.client_phone}" title="اتصال بالزبون"><Icon name="phone" size={16} /></a>{/if}
            <div class="q-m"><b>{pr ? m(pr.remaining_m, 2) : +o.billed_meters > 0 ? m(o.billed_meters) : 'حسب الطباعة'}</b>{#if pr}<span class="faint tiny">متبقٍ من {m(pr.target_m, 1)}</span>{/if}</div>
          </div>
          <div class="chips"><span class="chip {machineCan($machineSvcs, cur.id, o.service_id) ? 'c-gray' : 'c-red'}">{svcName(o.service_id || 'dtf')}</span>{#if o.opt_label}<span class="chip c-violet">{o.opt_label}</span>{/if}{#if o.printer_id===$me.id}<span class="chip c-green">✋ عندك</span>{/if}{#if o.needs_confirmation}<span class="chip c-orange">تحتاج تأكيداً</span>{/if}{#if o.design_handoff?.required}<span class="chip c-gray">{o.design_handoff.downloaded_by_me ? '✓ ملف المصمم محفوظ' : 'نزّل ملف المصمم'}</span>{/if}</div>
          {#if pr}<div class="prod"><div class="row between small"><span>طُبع {m(pr.accepted_m, 2)} من {m(pr.target_m, 2)}</span><b class="accent">{Math.round(100 * (+pr.accepted_m) / Math.max(0.001, +pr.target_m))}%</b></div><div class="bar"><i style={'width:'+Math.min(100,100*Number(pr.accepted_m)/Math.max(0.001,Number(pr.target_m)))+'%'}></i></div>{#if pr.pending>0}<span class="tiny orange">طبعات تحتاج تقييم الجودة: {pr.pending}</span>{/if}</div>{/if}
          {#if cur.roll_code && needM > +cur.roll_remaining}<div class="warn-line">⚠️ الرولو فيه {m(cur.roll_remaining, 1)} — الطلبية تحتاج {m(needM, 1)}</div>{/if}
          {#if o.needs_confirmation}<ConfirmationPanel {o} onDone={() => reads.request()}/>{/if}
          <details class="q-more"><summary>التفاصيل والملفات</summary>
            {#if rec}<div class="notice warn small"><b>SMART RECOVERY</b> · {rec.all_ready?'كل الملفات جاهزة للتأكيد':'المتبقي من ملفات الاسترجاع: '+(rec.remaining_m==null?'غير محدد':m(rec.remaining_m,3))}
              {#each rec.jobs as j}<div>{j.job_key} — {j.remaining_m==null?'حدد الطول':m(j.remaining_m,3)} متبقية</div>{/each}
              {#if rec.other_files>0}<div>ملفات أخرى لم تكتمل: {rec.other_files}</div>{/if}
              {#if rec.pending>0||rec.unknown_targets>0}<div>راجع التقييم أو الطول من تبويب الجودة.</div>{/if}
              {#if !rec.auto_stock&&!rec.all_ready}<div>راجع المدير: الخصم التلقائي غير مفعّل.</div>{/if}</div>{/if}
            {#if pr}<div class="faint tiny">وقت الطبعات المسجّل: <b dir="ltr">{prodTime(pr.elapsed_seconds)}</b></div>{/if}
            {#if o.client_note}<div class="faint small note">ملاحظة: {o.client_note}</div>{/if}
            <button class="btn quiet sm" on:click={()=>openSheet(OrderSheet,{id:o.id,work:true})}>{o.design_handoff?.required?'فتح ملف المصمم / تنزيل':'فتح ملفات الزبون / تنزيل'} · رفض / إلغاء</button>
          </details>
          <div class="q-act">
            {#if o.status!=='printing'&&o.order_type!=='products'&&!rec}{#if lenEdit===o.id}<div class="row" style="gap:6px;margin-bottom:6px"><input style="width:110px" inputmode="decimal" bind:value={lenValue} placeholder="المتراج (م)"/><button class="btn sm" disabled={busy===o.id} on:click={()=>saveLen(o)}>حفظ</button><button class="btn quiet sm" on:click={()=>lenEdit=null}>إلغاء</button></div>{:else}<button class="btn quiet sm block" style="margin-bottom:6px" disabled={busy===o.id} on:click={()=>openLen(o)}>📏 تعديل المتراج بعد فحص PrintExp</button>{/if}{/if}
            {#if o.production?.enabled?o.production.ready:rec?.all_ready}<button class="btn ok lg block" disabled={busy===o.id||o.needs_confirmation} on:click={()=>finish(o)}>تأكيد اكتمال الملفات</button>
            {:else if !o.needs_confirmation&&o.printer_id!==$me.id}<button class="btn lg block" disabled={busy===o.id||blocked||!cur} on:click={()=>claim(o)}><Icon name="check" size={18} />أنا أعملها</button>
            {:else}<button class="btn lg block" disabled={busy === o.id || blocked || !cur || o.needs_confirmation || (o.production?.enabled&&o.production.pending>0) || !!(rec&&(rec.pending>0||rec.unknown_targets>0||!rec.auto_stock))} on:click={() => start(o)}><Icon name="play" size={18} />{o.needs_confirmation?'أكّد مع الزبون أولاً':o.design_handoff?.required&&!o.design_handoff.downloaded_by_me?'تنزيل الملف النهائي':rec?'استكمل المتبقي':'اطبع على '+(cur?.name||'...')}</button>
              {#if o.printer_id===$me.id}<button class="btn quiet sm block" disabled={busy===o.id} on:click={()=>unclaim(o)}>إرجاع للطابور</button>{/if}{/if}
          </div>
        </article>
      {:else}{#if tab === 'queue'}<div class="card empty"><Icon name="check" size={28} /><div>الطابور فارغ</div></div>{/if}{/each}
    </div>
  {/if}
</div>

<style>
  .ps { display: grid; gap: 12px; }
  .ps-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .ps-title { flex: 1; min-width: 180px; } .ps-title h2 { margin: 2px 0 0; font-size: 24px; }
  .ps-kicker { font-size: 11px; letter-spacing: 1.5px; color: var(--accent2, #6fd69b); font-weight: 800; }
  .ps-pick { display: flex; gap: 6px; flex-wrap: wrap; }
  .mp { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 999px; background: var(--card); border: 1px solid var(--line); font-weight: 700; }
  .mp.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent3); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #6b7280; } .dot.running { background: #4ade80; } .dot.down { background: #ef4444; } .dot.maintenance { background: #fbbf24; } .dot.idle { background: #a2eac0; }
  .ps-strip { display: grid; grid-template-columns: auto 1fr minmax(160px, 240px); gap: 16px; align-items: center; text-align: right; padding: 14px 16px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); width: 100%; }
  .ps-strip-a { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .pulse { width: 11px; height: 11px; border-radius: 50%; background: #6b7280; }
  .st-printing { border-color: #4ade8066; background: linear-gradient(90deg, #4ade8012, var(--card)); } .st-printing .pulse { background: #4ade80; box-shadow: 0 0 0 0 #4ade80aa; animation: pl 1.6s infinite; }
  .st-down .pulse { background: #ef4444; } .st-down { border-color: #ef444466; } .st-stale .pulse { background: #fbbf24; } .st-ready .pulse { background: #a2eac0; }
  @keyframes pl { 70% { box-shadow: 0 0 0 9px #4ade8000; } 100% { box-shadow: 0 0 0 0 #4ade8000; } }
  .ps-strip-job { display: grid; gap: 3px; min-width: 0; } .ps-strip-job .small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ps-roll { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; } .ps-roll.low b { color: #f87171; } .ps-roll.low .bar i { background: #ef4444; }
  .bar { height: 6px; border-radius: 99px; background: #ffffff1a; overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 99px; background: var(--accent, #2fa463); transition: width .5s; }
  .ps-tabs { display: flex; gap: 6px; overflow-x: auto; padding: 4px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); }
  .ps-tabs button { white-space: nowrap; padding: 10px 14px; border-radius: 10px; font-weight: 700; color: var(--muted); display: inline-flex; gap: 6px; align-items: center; }
  .ps-tabs button.on { background: var(--accent-soft); color: var(--accent3); } .ps-tabs em { font-style: normal; font-size: 11px; padding: 1px 7px; border-radius: 99px; background: var(--accent, #2fa463); color: #fff; }
  .ps-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; } .ps-stats div { display: grid; justify-items: center; padding: 12px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .ps-stats b { font-size: 26px; } .ps-stats span { color: var(--muted); font-size: 12px; } .ps-stats em { font-style: normal; font-size: 12px; color: var(--accent3, #a2eac0); }
  .ps-search { padding: 12px 14px; border-radius: 14px; }
  .ps-machine { display: grid; grid-template-columns: 380px 1fr; gap: 14px; align-items: start; } .col { display: grid; gap: 12px; }
  .now { display: grid; grid-template-columns: 1fr 170px; grid-template-areas: "info ring" "stats stats" "act act"; gap: 14px; padding: 18px; border-radius: 22px; border: 1px solid #4ade8066; background: radial-gradient(120% 120% at 0 0, #1b4a2f, var(--card) 65%); }
  .now-info { grid-area: info; display: grid; gap: 6px; align-content: start; } .now-info h3 { margin: 0; font-size: 26px; } .now-kicker { color: #4ade80; font-weight: 800; font-size: 13px; }
  .now-ring { grid-area: ring; position: relative; width: 170px; height: 170px; } .now-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
  .trk { fill: none; stroke: #ffffff1a; stroke-width: 10; } .val { fill: none; stroke: #4ade80; stroke-width: 10; stroke-linecap: round; transition: stroke-dashoffset .8s; }
  .ring-c { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; } .ring-c b { font-size: 34px; } .ring-c span { color: var(--muted); font-size: 13px; }
  .ring-c.static { position: static; height: 100%; font-size: 26px; font-weight: 800; }
  .now-stats { grid-area: stats; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; } .now-stats div { display: grid; gap: 2px; padding: 12px; border-radius: 14px; background: #0003; text-align: center; }
  .now-stats span { color: var(--muted); font-size: 12px; } .now-stats b { font-size: 20px; } .now-stats em { font-style: normal; font-size: 11.5px; color: var(--accent3, #a2eac0); }
  .now-actions { grid-area: act; display: grid; gap: 6px; } .now-actions .btn.lg { font-size: 17px; padding: 15px; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .qgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 12px; }
  .qcard { display: grid; gap: 10px; align-content: start; padding: 14px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); transition: border-color .15s; }
  .qcard:hover { border-color: var(--accent-line, #2f6b46); } .qcard.first { border-color: var(--accent); box-shadow: 0 0 0 3px #2fa46318; } .qcard.pending { border: 2px solid #fb923c; }
  .q-top { display: flex; gap: 12px; align-items: center; } .q-code { font-size: 18px; } .q-m { display: grid; justify-items: end; } .q-m b { font-size: 20px; color: var(--accent3, #a2eac0); white-space: nowrap; }
  .tb { padding: 0; background: none; border: 0; }
  .prod { display: grid; gap: 5px; padding: 10px; border-radius: 12px; background: #2fa46312; border: 1px solid #2fa46333; }
  .warn-line { font-size: 12.5px; color: #fdba74; padding: 8px 10px; border-radius: 10px; background: #fb923c14; border: 1px solid #fb923c44; }
  .q-more summary { cursor: pointer; color: var(--muted); font-size: 13px; padding: 4px 0; } .q-more[open] { display: grid; gap: 8px; }
  .q-act { display: grid; gap: 6px; margin-top: auto; }
  .note { white-space: pre-wrap; } .orange { color: #fdba74; } .red { color: #f87171; }
  .sw { position: relative; width: 50px; height: 28px; cursor: pointer; margin: 0; } .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
  .sw i { position: absolute; inset: 0; border-radius: 999px; background: #3a4a40; } .sw i::after { content: ''; position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: transform .2s; }
  .sw input:checked + i { background: var(--accent, #2fa463); } .sw input:checked + i::after { transform: translateX(-22px); }
  @media (max-width: 1000px) { .ps-machine { grid-template-columns: 1fr; } }
  @media (max-width: 700px) { .ps-strip { grid-template-columns: 1fr; gap: 8px; } .now { grid-template-columns: 1fr; grid-template-areas: "ring" "info" "stats" "act"; } .now-ring { justify-self: center; } .qgrid { grid-template-columns: 1fr; } }
</style>
