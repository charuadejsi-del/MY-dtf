<script>
  import BinStatus from '../components/BinStatus.svelte';
  import GreenQueue from '../components/GreenQueue.svelte';
  import ConfirmationPanel from '../components/ConfirmationPanel.svelte';
  import ThermalSettings from '../components/ThermalSettings.svelte';
  import PrinterSlips from '../components/PrinterSlips.svelte';
  import UnlinkedJobs from '../components/UnlinkedJobs.svelte';
  // Poste d'impression : choisir sa machine, prendre un fichier du tableau commun, chronométrer, gérer le rouleau.
  import { rpc, errMsg } from '../lib/sb.js';
  import {localMachine} from '../lib/nexusStation.js';
  import { onDestroy } from 'svelte';
  import { coalescedRead } from '../lib/coalescedRead.js';
  import { me, board, myMachine, liveTick, openSheet, openModal, toast, loadBoard, machineSvc, machineSvcs, machineCan, svcName, badges } from '../lib/store.js';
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
  let list = null, th = {}, busy = '', pendingManual=[], tab='live', search='', loadError='', cutList=[];
  async function claim(o){busy=o.id;try{await rpc('dtf_order_claim',{p_order:o.id});toast('الطلبية MD'+o.code+' عندك الآن');await reads.request();}catch(e){toast(errMsg(e),true);await reads.request();}busy='';}
  async function unclaim(o){if(!confirm('إرجاع MD'+o.code+' إلى الطابور المشترك؟'))return;busy=o.id;try{await rpc('dtf_order_unclaim',{p_order:o.id});toast('أُرجعت إلى الطابور');await reads.request();}catch(e){toast(errMsg(e),true);}busy='';}
  async function cutDone(o){if(!confirm('هل انتهى قصّ MD'+o.code+'؟'))return;busy=o.id;try{await rpc('dtf_order_cut_done',{p_order:o.id});toast('تمّ القصّ ✂️');await reads.request();}catch(e){toast(errMsg(e),true);}busy='';}
  let dead=false,thumbKey='',thumbAt=0;
  async function confirmManual(o){if(!confirm('هل انتهت طباعة جميع ملفات هذه الطلبية؟'))return;try{await rpc('dtf_manual_confirm_print',{p_order:o.id});await reads.request();toast('أرسلت إلى الضغط');}catch(e){toast(errMsg(e),true);}}
  const reads=coalescedRead(async()=>{
    const result=await rpc('dtf_fast_print_queue');if(dead)return;
    list=result.orders||[];pendingManual=result.manual||[];rpc('dtf_cut_queue').then(c=>{if(!dead)cutList=c||[];}).catch(()=>{});recovery=Object.fromEntries((result.recovery||[]).map(x=>[x.order_id,x]));loadError='';recoveryError='';
    badges.update(b=>({...b,work:list.filter(o=>o.status==='ready_to_print').length}));
    void loadBoard(true);
    const ids=list.filter(o=>['ready_to_print','printing'].includes(o.status)).map(o=>o.id).sort(),key=ids.join(',');
    if(key!==thumbKey||Date.now()-thumbAt>180000){const next=await orderThumbs(ids);if(!dead){th=next;thumbKey=key;thumbAt=Date.now();}}
  },{onError:e=>{if(!dead){loadError=errMsg(e);recoveryError=loadError;if(!list)list=[];}}});
  $: $liveTick,reads.request();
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
    if(rec&&!confirm('استكمل فقط الأمتار المتبقية لكل ملف، ولا تعِد طباعة الجزء الصالح. هل جهزت الملفات؟'))return;
    if (cur.roll_code && meters > +cur.roll_remaining && !confirm(`الرولو فيه ${(+cur.roll_remaining).toFixed(1)} م فقط والطول التقديري ${meters.toFixed(2)} م. متابعة؟`)) return;
    busy = o.id;
    try { try{await rpc('dtf_start_printing', { p_order: o.id, p_machine: cur.id });}catch(e){if(!String(errMsg(e)).includes('طول الطباعة الفعلي'))throw e;const cm=Number(prompt('أدخل طول الطباعة الفعلي بالسنتيمتر'));if(!(cm>0)){busy='';return;}await rpc('dtf_start_printing_measured',{p_order:o.id,p_machine:cur.id,p_length_cm:cm});} toast(`سُجّل بدء الطباعة على ${cur.name} — الخصم حسب إعداد PrintExp`); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = '';
  }
  async function finish(o) {
    if(!confirm('هل انتهت طباعة الطلبية MD'+o.code+'؟ تأكد من كل الملفات.'))return;
    busy = o.id;
    try { await rpc('dtf_finish_printing', { p_order: o.id }); toast('انتهت الطباعة'); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = '';
  }
</script>

<header class="card station-head"><div><span class="muted tiny">DEBIEB GRAPHIC · NEXUS INDUSTRIAL X</span><h2>محطة الطباعة · {machines.length} آلات</h2><p class="muted">{cur?cur.name+' · '+($machineSvcs[cur.id]||[$machineSvc[cur.id]]).map(svcName).join(' + '):'محطة العامل'}</p></div><button class="btn quiet" on:click={()=>liveTick.update(n=>n+1)}>تحديث</button></header>
<GreenQueue/>
{#if loadError}<div class="notice warn">تعذر تحديث البيانات — {loadError}</div>{/if}
{#if recoveryError}<div class="notice warn small">تعذر تحميل طابور الاسترجاع — {recoveryError}</div>{/if}
<div class="station-nav">{#each [['live','الآلة الآن'],['queue','طابور الطباعة · '+queue.length],['slips','البونات والتوصيل'],['quality','جودة الإنتاج'],['history','إنجاز اليوم · '+done.length],['cut','للقصّ ✂️ · '+cutList.length],['settings','إعدادات الطباعة']] as t}<button class:on={tab===t[0]} on:click={()=>tab=t[0]}>{t[1]}</button>{/each}</div>
{#if tab==='slips'}
 <PrinterSlips />
{:else if tab==='quality'}<QualityReview machine={null}/>
{:else if tab==='settings'}<ThermalSettings />
{:else if tab==='cut'}<div class="card"><h3>طلبيات للقصّ</h3><p class="muted small">بعد الطباعة، اقصّ ثم اضغط «تمّ القصّ» — يصل الإشعار للزبون وتصبح جاهزة.</p>
  {#each cutList as o (o.id)}<div class="tile"><div class="grow"><b>MD{o.code}</b> · {o.service_name} <span class="chip c-violet">{o.label||'مع القصّ'}</span><div class="muted small">{o.client_name} · {m(o.billed_meters)} · {o.files} ملف</div></div>
    {#if o.status==='printed'}<button class="btn ok" disabled={busy===o.id} on:click={()=>cutDone(o)}>✂️ تمّ القصّ</button>{:else}<span class="faint small">قيد الطباعة</span>{/if}</div>
  {:else}<p class="muted">لا توجد طلبيات تنتظر القصّ.</p>{/each}</div>
{:else if tab==='history'}<div class="card"><h3>الطلبيات المكتملة اليوم</h3><p class="muted">عدد الطلبيات حسب آخر تحديث مسجل</p>{#each done as o}<div class="tile"><b>MD{o.code}</b><span class="grow">{m(o.billed_meters)}</span><button class="btn quiet" on:click={()=>openSheet(OrderSheet,{id:o.id,work:true})}>التفاصيل</button></div>{:else}<p>لا توجد طلبيات مكتملة اليوم.</p>{/each}</div>
{:else if tab==='queue'}<div class="card"><input bind:value={search} placeholder="بحث برقم الطلبية أو الزبون"><p class="muted">الطلبات المتاحة للخدمة والآلة المحددة</p></div>
{/if}
{#if tab==='live'}<UnlinkedJobs />
{#if cur}<QualityReview machine={cur.id} compact={true}/>{/if}
{#each pendingManual as o}<div class="card row between"><b>MD{o.code} — تأكيد انتهاء جميع الملفات</b><button class="btn ok" on:click={()=>confirmManual(o)}>كل الملفات مطبوعة</button></div>{/each}{/if}
{#if tab==='live'||tab==='queue'}
{#if !list}<div class="spinner"></div>
{:else if !cur}
  <div class="card empty"><Icon name="machine" size={38} /><h3 style="margin-top:8px">بانتظار تعيين الآلة</h3><div class="small">اربط حاسوب الطباعة أو اطلب من المدير إسناد آلة.</div></div>
{:else}
  <div class="pick">
    <span class="muted small">آلاتي · {machines.length}:</span>{#each machines as mach}<button class="mp" class:on={mach.id===cur.id} on:click={()=>selectedMachine=mach.id}>{mach.name}</button>{/each}
  </div>

  <div class="station">
    {#if tab==='live'}<div class="col">
      {#if cur}<MachineCard x={cur} big selected on:open={() => openSheet(MachineSheet, { id: cur.id })} />{/if}
      <div class="grid g2">
        <button class="btn quiet lg" on:click={() => openSheet(MachineSheet, { id: cur.id })}><Icon name="roll" size={20} />الرولو والحالة</button>
        <button class="btn quiet lg" on:click={() => openModal(Waste, { machine: cur?.id })}><Icon name="scissors" size={20} />هدر</button>
      </div>
      <div class="card stats">
        <div><span class="faint tiny">طبعت اليوم</span><b class="num">{done.length}</b><span class="faint tiny">{m(doneM, 1)}</span></div>
        <div><span class="faint tiny">في الطابور</span><b class="num">{queue.length}</b><span class="faint tiny">{m(need, 1)}</span></div>
        <div><span class="faint tiny">عندي الآن</span><b class="num green">{mine.length}</b><span class="faint tiny">ملف</span></div>
      </div>
      <IndustrialPanel x={cur} />
      {#if cur?.roll_code && need > +cur.roll_remaining}<div class="notice warn small">الطابور يحتاج {m(need, 1)} ورولو {cur.name} فيه {m(cur.roll_remaining, 1)} — جهّز الرولو التالي.</div>{/if}
      {#if cur && !cur.roll_code}<div class="notice warn small">لا يوجد رولو مركّب على {cur.name}. ركّب رولو قبل الطباعة.</div>{/if}
    </div>{/if}

    <div class="col">
      {#if mine.length&&tab==='live'}
        <div class="section-title">قيد الطباعة عندي</div>
        {#each mine as o (o.id)}
          <div class="tile live">
            <Thumbs list={th[o.id]} max={3} h={58} />
            <div class="grow"><b>طلبية {num(o.code)}</b><BinStatus bins={o.bins}/>{#if o.client_name}<div class="muted">الزبون: {o.client_name}</div>{/if}<div class="muted small">{m(o.billed_meters)} · {mName(o.machine_id)}</div>{#if o.production?.enabled}{@const pr=o.production}<div class="notice small"><b>SMART PRODUCTION</b> · {m(pr.accepted_m,3)} / {m(pr.target_m,3)}<div>المتبقي: {m(pr.remaining_m,3)} · وقت الطبعات المسجّل: <b dir="ltr">{prodTime(pr.elapsed_seconds)}</b></div>{#if pr.pending>0}<div>طبعات تحتاج تقييم الجودة: {pr.pending}</div>{/if}<div class="bar"><i style={'width:'+Math.min(100,100*Number(pr.accepted_m)/Math.max(0.001,Number(pr.target_m)))+'%'}></i></div></div>{/if}</div>
            <div class="timer">{#if o.production?.enabled}{@const l=machines.find(x=>x.id===o.machine_id)?.live}{#if l?.tracked_order_id===o.id&&l.tracked_seconds!=null}<b dir="ltr">{prodTime(Number(o.production.elapsed_seconds||0)+Number(l.tracked_seconds))}</b><div class="tiny muted">{l.activity==='printing'?'وقت الطباعة المقروء': 'العداد معلّق'}</div>{:else}<b dir="ltr">{prodTime(o.production.elapsed_seconds)}</b><div class="tiny muted">انتظار قراءة وقت الطبعة</div>{/if}{:else}<LiveTimer since={o.print_started_at || o.updated_at}/>{/if}</div>
            <button class="btn ok lg" disabled={busy === o.id || (o.production?.enabled&&!o.production.ready)} on:click={() => finish(o)}><Icon name="check" size={20} />انتهت</button>
          </div>
        {/each}
      {/if}
      {#if tab==='queue'||!mine.length}<div class="section-title" style="margin-top:6px">طابور الطباعة<span class="end faint small">الطلبيات المتاحة لآلتك حسب الأولوية</span></div>
      {#each filtered as o, i (o.id)}
        <div class="tile" class:first={i === 0} class:pending={o.needs_confirmation}>
          <button class="tb" on:click={() => openSheet(OrderSheet, { id: o.id, work: true })}><Thumbs list={th[o.id]} max={3} h={58} /></button>
          <div class="grow"><b>طلبية {num(o.code)}</b><BinStatus bins={o.bins}/> <span class="faint tiny">{o.trusted?'⭐ ':''}{o.client_name}</span>{#if o.service_id&&o.service_id!=='dtf'} <span class="chip c-gray">{svcName(o.service_id)}</span>{/if}{#if o.opt_label} <span class="chip c-violet">{o.opt_label}</span>{/if}{#if o.printer_id===$me.id} <span class="chip c-green">✋ عندك</span>{/if}
            <div class="muted small"><b class="accent">{+o.billed_meters>0?m(o.billed_meters):'الطول حسب الطباعة الفعلية'}</b> · ينتظر منذ {dur(minsSince(o.updated_at))}</div>
            {#if o.production?.enabled}{@const pr=o.production}<div class="notice small"><b>SMART PRODUCTION</b> · {m(pr.accepted_m,3)} / {m(pr.target_m,3)}<div>المتبقي: {m(pr.remaining_m,3)} · وقت الطبعات المسجّل: <b dir="ltr">{prodTime(pr.elapsed_seconds)}</b></div>{#if pr.pending>0}<div>طبعات تحتاج تقييم الجودة: {pr.pending}</div>{/if}<div class="bar"><i style={'width:'+Math.min(100,100*Number(pr.accepted_m)/Math.max(0.001,Number(pr.target_m)))+'%'}></i></div></div>{/if}
            {#if recovery[o.id]}{@const rec=recovery[o.id]}
              <div class="notice warn small"><b>SMART RECOVERY</b> · {rec.all_ready?'كل الملفات جاهزة للتأكيد':'المتبقي من ملفات الاسترجاع: '+(rec.remaining_m==null?'غير محدد':m(rec.remaining_m,3))}
                {#each rec.jobs as j}<div>{j.job_key} — {j.remaining_m==null?'حدد الطول':m(j.remaining_m,3)} متبقية</div>{/each}
                {#if rec.other_files>0}<div>ملفات أخرى لم تكتمل: {rec.other_files}</div>{/if}
                {#if rec.pending>0||rec.unknown_targets>0}<div>راجع التقييم أو الطول من تبويب جودة الإنتاج.</div>{/if}
                {#if !rec.auto_stock&&!rec.all_ready}<div>راجع المدير: الخصم التلقائي غير مفعّل.</div>{/if}
              </div>{/if}
            {#if o.design_handoff?.required}<div class="notice small"><b>ملف المصمم النهائي</b> · {o.design_handoff.downloaded_by_me?'محفوظ باسمك':'نزّل الملف قبل بدء الطباعة'}</div>{/if}
            <button class="btn quiet sm" on:click={()=>openSheet(OrderSheet,{id:o.id,work:true})}>{o.design_handoff?.required?'فتح ملف المصمم / تنزيل':'فتح ملفات الزبون / تنزيل'}</button>
            {#if o.client_note}<div class="faint tiny note">{o.client_note}</div>{/if}{#if o.needs_confirmation}<ConfirmationPanel {o} onDone={load}/>{/if}</div>
          {#if o.production?.enabled?o.production.ready:recovery[o.id]?.all_ready}<button class="btn ok lg" disabled={busy===o.id||o.needs_confirmation} on:click={()=>finish(o)}>تأكيد اكتمال الملفات</button>
          {:else if !o.needs_confirmation&&o.printer_id!==$me.id}<button class="btn lg" disabled={busy===o.id||blocked||!cur} on:click={()=>claim(o)}><Icon name="check" size={18} />أنا أعملها</button>
          {:else}{#if o.printer_id===$me.id}<button class="btn quiet sm" disabled={busy===o.id} on:click={()=>unclaim(o)}>إرجاع للطابور</button>{/if}<button class="btn lg" disabled={busy === o.id || blocked || !cur || o.needs_confirmation || (o.production?.enabled&&o.production.pending>0) || !!(recovery[o.id]&&(recovery[o.id].pending>0||recovery[o.id].unknown_targets>0||!recovery[o.id].auto_stock))} on:click={() => start(o)}><Icon name="play" size={18} />{o.needs_confirmation?'أكّد مع الزبون أولاً':o.design_handoff?.required&&!o.design_handoff.downloaded_by_me?'تنزيل الملف النهائي':recovery[o.id]?'استكمل المتبقي':'اطبع على '+(cur?.name||'...')}</button>{/if}
        </div>
      {:else}<div class="card empty"><Icon name="check" size={28} /><div>الطابور فارغ</div></div>{/each}
      {/if}{#if blocked}<div class="notice bad small">{cur.name} في {cur.status === 'down' ? 'عطل' : 'صيانة'} — أبلغ المدير أو أعدها للعمل بعد الإصلاح.</div>{/if}
    </div>
  </div>
{/if}{/if}

<style>.tile.pending{border:2px solid #fb923c;flex-wrap:wrap}
 .station-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:12px}.station-head h2{font-size:26px;margin:5px 0}.station-head p{margin:0}.station-nav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}.station-nav button{padding:12px 16px;border:1px solid var(--line);border-radius:12px;background:var(--card);font-weight:700}.station-nav button.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent3)}.station:has(>.col:only-child){grid-template-columns:1fr}
  .pick { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
  .mp { display: inline-flex; align-items: center; gap: 8px; padding: 9px 16px; border-radius: 999px; background: var(--card); border: 1px solid var(--line); font-weight: 600; }
  .mp.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent3); }
  .station { display: grid; grid-template-columns: 360px 1fr; gap: 16px; align-items: start; }
  @media (max-width: 1000px) { .station { grid-template-columns: 1fr; } }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; }
  .stats > div { display: flex; flex-direction: column; } .stats b { font-size: 24px; }
  .tile { display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .tile.first { border-color: var(--accent-line); }
  .tile.live { border-color: #4ADE8055; background: linear-gradient(90deg, #4ADE800D, var(--card)); }
  .tb { flex-shrink: 0; }
  .timer { font-size: 24px; font-weight: 700; color: var(--green); }
  .note { max-width: 360px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  @media (max-width: 640px) { .tile { flex-wrap: wrap; } .tile .btn { width: 100%; } }
</style>
