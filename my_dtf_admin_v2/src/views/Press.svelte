<script>
 import BinStatus from '../components/BinStatus.svelte';
 import GreenQueue from '../components/GreenQueue.svelte';
 import {confirmAction} from '../lib/smartInput.js';
 import NexusHeader from '../components/NexusHeader.svelte';
 import {rpc,viewRpc,errMsg} from '../lib/sb.js';
 import {toast,svcName} from '../lib/store.js';
 import Icon from '../components/Icon.svelte';
 import {dt} from '../lib/fmt.js';
 import {onMount} from 'svelte';import {every} from '../lib/quiet.js';
 import {readyTick,invalidateOperational,operationalHealthy} from '../lib/operationSync.js';
 let layout='board',sort='deadline',lastSync=null;
 let queue=[],stats={workers:[],recent:[]},qty={},pending={},busy=false,error='',filter='all',search='',history=false,loading=false,seq=0;
 const groups=[['design','عند المصمم'],['print','في الطباعة'],['collect','جاهزة للاستلام من الطابع'],['press','قيد الضغط'],['finished','مكتملة اليوم']];
 function group(o){if(o.press_qty_done===o.press_qty_total)return 'finished';if(['new','in_design'].includes(o.status))return 'design';if(!o.print_ready)return 'print';return o.received?'press':'collect';}
 function stage(o){return o.status==='ready_to_print'?'تنتظر الطباعة':o.status==='printing'?'قيد الطباعة':o.status==='printed'&&!o.print_ready?'بانتظار تأكيد طباعة جميع الملفات':groups.find(g=>g[0]===group(o))?.[1]||'';}
 $: visible=queue.filter(o=>(filter==='all'||group(o)===filter)&&(!search||('MD'+o.code+' '+o.items.map(i=>i.product_name+' '+i.variant_name).join(' ')).toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>sort==='deadline'?(Date.parse(a.promised_at)||Infinity)-(Date.parse(b.promised_at)||Infinity):+b.code-+a.code);
 $: counts=Object.fromEntries(groups.map(g=>[g[0],queue.filter(o=>group(o)===g[0]).length]));
 // Bande de santé : indicateurs réels (aucune donnée inventée), sans dupliquer les compteurs des étapes ci-dessous.
 $: completionPct=queue.length?Math.round(100*(counts.finished||0)/queue.length):0;
 function late(o){return !!(o.promised_at&&Date.parse(o.promised_at)<Date.now()&&group(o)!=='finished');}
 function soon(o){if(!o.promised_at||group(o)==='finished')return false;const h=(Date.parse(o.promised_at)-Date.now())/36e5;return h>=0&&h<=24;}
 $: lateCount=queue.filter(late).length;
 $: workersActive=(stats.workers||[]).filter(w=>+w.today>0).length;
 $: workersTotal=(stats.workers||[]).length;
 // Vrai signal d'accumulation : la station active avec le plus de commandes en attente (hors "mكتملة"), au-delà d'un seuil raisonnable.
 $: bottleneckKey=(()=>{let best=null;for(const k of ['design','print','collect','press']){const c=counts[k]||0;if(c>=4&&(!best||c>counts[best]))best=k;}return best;})();
 const RH=27,CH=2*Math.PI*RH;
 async function load(){const request=++seq;loading=true;try{const [q,s]=await Promise.all([viewRpc('dtf_press_station_queue'),viewRpc('dtf_press_stats')]);if(request===seq){queue=q;stats=s;lastSync=new Date();error='';}}catch(e){if(request===seq)error=errMsg(e);}finally{if(request===seq)loading=false;}}
 $: $readyTick,load();
 // A local timer is only a fallback when event coverage is unavailable.
 onMount(()=>every(30000,()=>{if(!operationalHealthy())load()}));
 async function receive(o){if(busy)return;busy=true;error='';try{await rpc('dtf_press_receive',{p_order:o.id});await load();toast('تم استلام DTF');}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function submit(o,item,all=false){if(busy)return;error='';let payload=pending[o.id];if(!payload){
  const n=Number(qty[item?.id]);
  if(!all&&(!Number.isInteger(n)||n<=0||n>item.quantity-item.press_done)){error='أدخل عدداً صحيحاً لا يتجاوز المتبقي';return;}
  if(all&&!await confirmAction('تأكيد أنك ضغطت جميع القطع المتبقية ('+(o.press_qty_total-o.press_qty_done)+')؟'))return;
  payload={p_order:o.id,p_request:crypto.randomUUID(),p_items:all?null:[{id:item.id,qty:n,expected:item.press_done}],p_all:all,p_expected:all?o.press_qty_done:null};
  pending={...pending,[o.id]:payload};
 }
 busy=true;try{const r=await rpc('dtf_press_record',payload);pending={...pending,[o.id]:null};if(item)qty={...qty,[item.id]:''};toast(r.status==='ready_pickup'?'اكتمل الضغط — الطلبية جاهزة للاستلام':r.press_qty_done===o.press_qty_total&&o.bins?.required?'اكتمل الضغط — ضعها في صندوق أخضر':'تم تسجيل الكمية المنجزة');await load();}
 catch(e){error=errMsg(e);invalidateOperational('ready');await load();}finally{busy=false;}
 }
 function discard(o){if(!confirm('هل تريد إلغاء محاولة التسجيل وإعادة تحميل البيانات؟'))return;pending={...pending,[o.id]:null};invalidateOperational('ready');load();}
</script>
<div dir="rtl" class="press-page nx">
 <NexusHeader title="مركز الإنتاج والضغط" sub="متابعة خط الإنتاج والإنجاز الفعلي" icon="machine" code="PRODUCTION"><span class="nx-preview">{lastSync?'آخر تحديث '+lastSync.toLocaleTimeString('ar-DZ',{hour:'2-digit',minute:'2-digit'}):'جاري التحميل'}</span><button class="btn quiet" disabled={loading||busy} on:click={()=>invalidateOperational('ready')}><Icon name="refresh" size={17}/> تحديث</button></NexusHeader>
 <GreenQueue/>
 <div class="health-strip">
  <div class="h-tile h-main">
   <div class="h-ring"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={RH} class="h-trk"/><circle cx="32" cy="32" r={RH} class="h-val" style="stroke-dasharray:{CH};stroke-dashoffset:{CH*(1-completionPct/100)}"/></svg><b>{completionPct}%</b></div>
   <div><span>نسبة الإنجاز اليوم</span><small>{counts.finished||0} من {queue.length} طلبية</small></div>
  </div>
  <div class="h-tile" class:warn={lateCount>0}><i><Icon name="alert" size={19}/></i><div><span>طلبيات متأخرة</span><strong>{lateCount}</strong></div></div>
  <div class="h-tile"><i><Icon name="activity" size={19}/></i><div><span>إنتاج اليوم</span><strong>{(stats.workers||[]).reduce((n,w)=>n+(+w.today||0),0).toLocaleString('en-US')}</strong><small>قطعة مسجلة</small></div></div>
  <div class="h-tile"><i><Icon name="team" size={19}/></i><div><span>عمال نشطون</span><strong>{workersActive}<small> / {workersTotal}</small></strong></div></div>
 </div>
 <div class="nx-tabs"><button class:on={layout==='board'} on:click={()=>layout='board'}><Icon name="control" size={17}/> خط الإنتاج</button><button class:on={layout==='list'} on:click={()=>layout='list'}><Icon name="orders" size={17}/> قائمة التنفيذ</button><button class:on={layout==='workers'} on:click={()=>layout='workers'}><Icon name="team" size={17}/> أداء العمال</button></div>
 {#if layout!=='workers'}<div class="stages">
 {#each groups as g}<button class="card stage" class:chosen={filter===g[0]} class:bottleneck={g[0]===bottleneckKey} on:click={()=>filter=filter===g[0]?'all':g[0]}><span>{g[1]}{#if g[0]===bottleneckKey}<i class="bn-dot" title="اختناق محتمل"></i>{/if}</span><strong>{counts[g[0]]||0}</strong></button>{/each}
 </div>
 <div class="row wrap"><input class="grow" bind:value={search} placeholder="بحث برقم الطلبية أو المنتج"><button class="btn quiet" on:click={()=>filter='all'}>كل الطلبيات</button><select style="width:auto" bind:value={sort}><option value="deadline">الأقرب موعداً</option><option value="code">الأحدث رقماً</option></select></div>{/if}
 {#if layout==='workers'}<div class="card"><div class="row between"><h3>إنتاج العمال</h3><button class="btn quiet sm" on:click={()=>history=!history}>{history?'إخفاء':'عرض'} سجل الإنجاز</button></div><div class="worker-grid">{#each stats.workers||[] as x}<div class="worker"><b>{x.name}</b><div>اليوم <strong>{x.today}</strong> قطعة · الشهر <strong>{x.month}</strong> قطعة</div><div class="nx-bar"><i style="width:{Math.min(100,100*(+x.today||0)/Math.max(1,...(stats.workers||[]).map(w=>+w.today||0)))}%"></i></div></div>{:else}<p class="muted">لا يوجد إنجاز مسجل</p>{/each}</div>
 {#if history}<h3>آخر العمليات</h3>{#each stats.recent||[] as e}<p>{dt(e.created_at)} · MD{e.code} · {e.name} · {e.qty} قطعة</p>{:else}<p>لا توجد عمليات</p>{/each}{/if}</div>
 {/if}{#if error}<div class="card red" role="alert">{error}</div>{/if}
 {#if layout==='board'}<div class="nx-kanban">{#each groups as g}{#if filter==='all'||filter===g[0]}<section class="nx-lane" class:bottleneck={g[0]===bottleneckKey}><div class="row between"><b>{g[1]}</b><span class="chip c-green">{counts[g[0]]||0}</span></div>{#each visible.filter(o=>group(o)===g[0]) as o (o.id)}<button class="nx-job" class:late={late(o)} class:soon={soon(o)} on:click={()=>{layout='list';filter=g[0]}}><div class="row between"><strong>MD{o.code}</strong><BinStatus bins={o.bins}/><span class="small green">{Math.round(100*(+o.press_qty_done||0)/Math.max(1,+o.press_qty_total||0))}%</span></div><div class="small muted">{o.items.map(i=>i.product_name).join(' · ')}</div><div class="nx-bar"><i style="width:{100*(+o.press_qty_done||0)/Math.max(1,+o.press_qty_total||0)}%"></i></div><div class="small">{o.press_qty_done} / {o.press_qty_total} قطعة</div><div class="tiny date-chip" class:late={late(o)} class:soon={soon(o)}>{o.promised_at?dt(o.promised_at):'بدون موعد'}</div></button>{:else}<div class="nx-lane-empty">لا توجد طلبيات</div>{/each}</section>{/if}{/each}</div>{:else if layout==='list'}{#each visible as o (o.id)}
 <article class="card order">
  <div class="row between"><div><h2>MD{o.code}</h2><BinStatus bins={o.bins}/><span class="muted">{svcName(o.service_id)} · موعد الاستلام: {o.promised_at?dt(o.promised_at):'—'}</span></div><b class="status" class:ready={['collect','finished'].includes(group(o))}>{stage(o)}</b></div>
  <div class="numbers"><div>المطلوب<strong>{o.press_qty_total}</strong></div><div>تم الضغط<strong class="green">{o.press_qty_done}</strong></div><div>المتبقي<strong>{o.press_qty_total-o.press_qty_done}</strong></div></div>
  <progress value={o.press_qty_done} max={o.press_qty_total}></progress>
  <p class="muted">{Math.round(100*o.press_qty_done/o.press_qty_total)}% · {o.received_at?'استلمها '+(o.received_by_name||'')+' · '+dt(o.received_at):'لم يتم الاستلام بعد'}</p>
  {#if group(o)==='collect'}<div class="callout"><h3>انتهت طباعة جميع الملفات</h3><p>اذهب إلى الطابع لاستلام DTF الخاص بهذه الطلبية.</p><button class="btn ok block" disabled={busy} on:click={()=>receive(o)}>تأكيد استلام DTF</button></div>{/if}
  {#if o.legacy_unallocated>0}<p class="red">توجد {o.legacy_unallocated} قطعة مسجلة سابقاً دون تحديد المنتج. لا تسجل جزئياً؛ يمكن إنهاء جميع المتبقي بعد التحقق فعلياً.</p>{/if}
  {#each o.items as i (i.id)}
   <div class="line"><div><b>{i.product_name}</b><p class="muted">{i.variant_name} · {i.origin==='customer'?'سلعة الزبون':'سلعة الورشة'}</p><span>المطلوب: {i.quantity} · المنجز: {i.press_done} · المتبقي: {i.quantity-i.press_done}</span></div>
   {#if group(o)==='press'&&i.press_done<i.quantity&&!o.legacy_unallocated&&!pending[o.id]}
    <form class="entry" on:submit|preventDefault={()=>submit(o,i)}><input type="text" inputmode="numeric" dir="ltr" bind:value={qty[i.id]} placeholder="عدد القطع المنجزة" disabled={busy}><button class="btn ok" disabled={busy}>تسجيل الكمية</button></form>
   {/if}</div>
  {/each}
  {#if pending[o.id]}<div class="callout"><p>عملية تسجيل لم يتم تأكيدها بعد.</p><button class="btn ok" disabled={busy} on:click={()=>submit(o,null)}>إعادة محاولة التسجيل</button><button class="btn quiet" disabled={busy} on:click={()=>discard(o)}>إلغاء المحاولة وتحديث</button></div>
  {:else if group(o)==='press'}<button class="btn ok block finish" disabled={busy} on:click={()=>submit(o,null,true)}>ضغطت جميع القطع المتبقية ({o.press_qty_total-o.press_qty_done})</button>
  {:else if group(o)==='finished'}<p class="green">اكتمل الضغط — تم إرسال الطلبية للكونتوار {o.finished_at?'· '+dt(o.finished_at):''}</p>
  {:else if group(o)!=='collect'}<p class="muted">يمكن تسجيل الضغط فقط بعد تأكيد طباعة جميع الملفات واستلامها.</p>{/if}
 </article>
 {:else}<div class="card muted">لا توجد طلبيات في هذه المرحلة.</div>{/each}{/if}
</div>
<style>
.press-page{display:grid;gap:14px}.stages{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}.stage{text-align:right;display:grid;gap:10px;cursor:pointer;position:relative}.stage strong,.numbers strong{font-size:28px;display:block}.stage.chosen{outline:2px solid #3dbb83}.stage span{display:flex;align-items:center;gap:6px}.stage.bottleneck{border-color:#f0ad4e66}.bn-dot{width:7px;height:7px;border-radius:50%;background:#f0ad4e;box-shadow:0 0 6px #f0ad4e99;display:inline-block}.worker-grid,.numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.worker,.numbers>div{padding:10px;border:1px solid #ffffff16;border-radius:12px}.numbers{text-align:center;margin:16px 0}.order progress{width:100%;height:12px;accent-color:#3dbb83}.status{padding:9px;border-radius:9px;background:#ffffff0b}.status.ready{color:#6edba6}.line{display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid #ffffff19;padding:12px 0;flex-wrap:wrap}.line p{margin:4px 0}.entry{display:flex;gap:8px;align-items:center;flex:0 1 400px}.entry input{min-width:100px;flex:1}.callout{border:1px solid #3dbb8366;padding:12px;border-radius:12px;margin:10px 0}.finish{margin-top:12px;min-height:46px}

/* Bande de santé — verre dépoli dans le vocabulaire visuel déjà utilisé par le dock (liquidMotion.css) */
.health-strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.h-tile{position:relative;isolation:isolate;display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:16px;border:1px solid #294137;background:linear-gradient(155deg,#192920,#101b15);overflow:hidden}
@supports((backdrop-filter:blur(10px)) or (-webkit-backdrop-filter:blur(10px))){.h-tile{background:linear-gradient(155deg,#19292090,#101b15c0);-webkit-backdrop-filter:blur(14px) saturate(140%);backdrop-filter:blur(14px) saturate(140%)}}
.h-tile::before{content:"";position:absolute;inset:1px;border-radius:inherit;pointer-events:none;z-index:0;background:linear-gradient(180deg,#ffffff14,transparent 46%)}
.h-tile>*{position:relative;z-index:1}
.h-tile i{display:grid;place-items:center;width:34px;height:34px;flex:none;background:#254735;border-radius:10px;color:#85dfae}
.h-tile div{display:flex;flex-direction:column;gap:2px;min-width:0}
.h-tile span{color:#b3c5ba;font-size:12.5px}
.h-tile strong{font-size:clamp(20px,2.1vw,28px);font-weight:750;color:#82e3ad;font-variant-numeric:tabular-nums}
.h-tile strong small{font-size:13px;color:var(--muted);font-weight:600}
.h-tile small{color:var(--muted);font-size:11.5px}
.h-tile.warn i{background:#4a2a24;color:#f29a8c}.h-tile.warn strong{color:#f29a8c}
.h-main{gap:14px}
.h-ring{position:relative;width:64px;height:64px;flex:none}.h-ring svg{width:100%;height:100%;transform:rotate(-90deg)}
.h-ring .h-trk{fill:none;stroke:#ffffff1a;stroke-width:6}.h-ring .h-val{fill:none;stroke:#4ade80;stroke-width:6;stroke-linecap:round;transition:stroke-dashoffset .8s}
.h-ring b{position:absolute;inset:0;display:grid;place-content:center;font-size:15px;font-weight:800;color:var(--text)}
@media(max-width:700px){.health-strip{grid-template-columns:repeat(2,minmax(0,1fr))}.h-tile{padding:11px 12px}}

.nx-kanban{display:grid;grid-template-columns:repeat(5,minmax(165px,1fr));gap:10px;overflow-x:auto;align-items:start;padding-bottom:5px}
.nx-lane{min-height:220px;border:1px solid #294136;background:#101b15;border-radius:13px;padding:10px;display:grid;gap:10px;position:relative}
.nx-lane.bottleneck{border-color:#f0ad4e55;box-shadow:0 0 0 1px #f0ad4e22 inset}
.nx-lane>div:first-child{padding:3px 0 8px;border-bottom:1px solid #294136;font-size:13px}
.nx-job{text-align:right;border:1px solid #335447;background:#1a2c21;padding:12px;border-radius:10px;display:grid;gap:8px;transition:background .15s,border-color .15s;position:relative;overflow:hidden}
.nx-job::before{content:"";position:absolute;inset:1px 1px auto 1px;height:1px;background:linear-gradient(90deg,transparent,#ffffff2e,transparent);pointer-events:none}
.nx-job:hover{background:#244433}
.nx-job.soon{border-color:#f0ad4e55}
.nx-job.late{border-color:#f0514f66}
.nx-lane-empty{padding:24px 4px;text-align:center;font-size:12px;color:var(--muted)}
.worker .nx-bar{margin-top:8px}
.date-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;background:#ffffff0c;width:fit-content}
.date-chip.soon{color:#f7d181;background:#f0ad4e1f}
.date-chip.late{color:#f29a8c;background:#f05a5a1f}
</style>
