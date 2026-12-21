<script>
  import { sb, q, errMsg, rpc } from '../lib/sb.js';
  import { onMount, onDestroy } from 'svelte';
  import {readOperational} from '../lib/operationSync.js';
  import { coalescedRead } from '../lib/coalescedRead.js';
  import { ordersTick, staffName, openSheet, openModal, services, svcName } from '../lib/store.js';
  import LabelsBatch from './LabelsBatch.svelte';
  import Icon from '../components/Icon.svelte';
  import {STAGES,stageCounts,stageFilter} from '../lib/adminViews.js';
  import { da, m, num, dur, minsSince, dt, STATUS } from '../lib/fmt.js';
  import Chip from '../components/Chip.svelte';
  import OrderSheet from './OrderSheet.svelte';
  import Thumbs from '../components/Thumbs.svelte';
  import { orderThumbs } from '../lib/thumbs.js';
  let th = {}, readError='', thumbKey='', thumbSeq=0, alive=true, thumbBusy=false;

  let missing = [], missingIds = new Set(), missingOpen = true;
  let list = null, search = '', tab = 'all', showArchive = false, archive = [], layout='board';
  const SEL = 'id,code,status,billed_meters,print_amount,delivery_fee,delivery_mode,ship_name,ship_wilaya,service_id,carrier,tracking_number,ship_status_raw,ship_attempts,designer_id,printer_id,created_at,updated_at,amount_paid,order_source,order_type,promised_at,press_qty_done,press_qty_total,needs_confirmation,client:dtf_profiles!dtf_orders_client_id_fkey(full_name,phone,trusted)';
  async function load() {
    // Orders whose files did not finish uploading stay out of the work board until the client completes them.
    try{missing=await rpc('dtf_missing_file_orders')||[];}catch(_){missing=[];}
    missingIds=new Set(missing.map(x=>x.id));
    list=(await readOperational('orders','active',()=>q(sb.from('dtf_orders').select(SEL).not('status','in','(delivered,rejected,cancelled)').order('created_at')))).filter(o=>!missingIds.has(o.id));
    const ids=list.filter(o=>['new','in_design'].includes(o.status)).map(o=>o.id);
    // Keep images fresh on each real refresh, but never let an older response
    // overwrite a newer list, and avoid a second identical in-flight request.
    const key=ids.slice().sort().join(',');
    if(!thumbBusy||key!==thumbKey){thumbKey=key;thumbBusy=true;const seq=++thumbSeq;orderThumbs(ids).then(t=>{if(alive&&seq===thumbSeq)th=t;}).catch(()=>{}).finally(()=>{if(seq===thumbSeq)thumbBusy=false;});}
    if (showArchive) archive=await readOperational('orders','archive',()=>q(sb.from('dtf_orders').select(SEL).in('status',['delivered','rejected','cancelled']).order('created_at',{ascending:false}).limit(200)));
    readError='';
  }
  const ordersRead=coalescedRead(load,{onError:e=>{readError=errMsg(e)}});
  $: $ordersTick, showArchive, ordersRead.request();
  onMount(()=>{const resume=()=>{if(!document.hidden)ordersRead.request()};document.addEventListener('visibilitychange',resume);return()=>document.removeEventListener('visibilitychange',resume)});
  onDestroy(()=>{alive=false;ordersRead.dispose()});
  $: f = (o) => { const s = search.trim().toLowerCase(); return !s || ('md'+o.code).includes(s) || (o.client?.full_name || '').toLowerCase().includes(s) || (o.client?.phone || '').includes(s); };
  $: filtered = (list || []).filter(f2);
  $: stages=stageCounts(filtered);
  $: shown=stageFilter(filtered,tab);
  $: visibleStages=stages.filter(s=>(tab==='all'||tab===s.id)&&s.count>0);
  function reset(){search='';svcF='';manualF='';lateF=false;tab='all';}
  $: late = o => { const a = minsSince(o.updated_at); return (o.status === 'new' && a > 60) || (['in_design', 'ready_to_print'].includes(o.status) && a > 240); };
  $: who = o => o.status === 'in_design' ? staffName(o.designer_id) : ['printing', 'printed', 'ready_pickup'].includes(o.status) && o.printer_id ? staffName(o.printer_id) : '';
  const open = o => openSheet(OrderSheet, { id: o.id });
  // Filtre par service (DTF, UV DTF…)
  let svcF = '', manualF='', lateF=false, moreF=false;
  $: f2 = o => (!svcF || (o.service_id || 'dtf') === svcF) && (!manualF||o.order_source===manualF) && (!lateF||(o.promised_at&&Date.parse(o.promised_at)<Date.now()&&!['ready_pickup','delivered','cancelled','rejected'].includes(o.status))) && f(o);
</script>

<div class="nx admin-work">
<header class="work-hero"><div class="nx-title"><span class="nx-icon"><Icon name="orders" size={27}/></span><div><span class="nx-kicker">MY DTF · ORDER CENTER</span><h2>إدارة الطلبات</h2><p>من استلام الطلبية حتى تسليمها — كل المراحل في مكان واحد</p></div></div><div class="row wrap"><button class="btn quiet" on:click={()=>openModal(LabelsBatch)}><Icon name="truck" size={17}/> بوردروهات ياليدين</button><button class="btn {showArchive?'':'quiet'}" on:click={()=>{showArchive=!showArchive;tab='all'}}><Icon name="inbox" size={17}/>{showArchive?'الطلبيات المفتوحة':'الأرشيف'}</button></div></header>
{#if !showArchive&&missing.length}
<section class="missing-files" aria-label="طلبيات بدون ملف">
  <button class="mf-head" aria-expanded={missingOpen} on:click={()=>missingOpen=!missingOpen}><span class="mf-dot"></span><b>طلبيات بدون ملف</b><span class="mf-count">{missing.length}</span><small>لم يكتمل رفع الملفات · لا تصل للمصمّم ولا للآلة · تعود تلقائياً عند الاكتمال</small><span aria-hidden="true">{missingOpen?'▲':'▼'}</span></button>
  {#if missingOpen}<div class="mf-list">{#each missing as x (x.id)}
    <button class="mf-card" on:click={()=>open(x)}>
      <div class="mf-top"><b>MD{num(x.code)}</b><span class="mf-tag">ملف ناقص · {x.files_uploaded}/{x.files_total}</span></div>
      <div class="mf-who">{x.client_name||'زبون'}{#if x.client_phone} · <span dir="ltr">{x.client_phone}</span>{/if}</div>
      <div class="mf-files">{#each (x.missing||[]).slice(0,3) as n}<span title={n}>{n}</span>{/each}{#if (x.missing||[]).length>3}<span>+{x.missing.length-3}</span>{/if}</div>
      <small class="muted">منذ {dt(x.created_at)}{#if x.last_upload_at} · آخر رفع {dt(x.last_upload_at)}{/if}</small>
    </button>{/each}</div>{/if}
</section>
{/if}
{#if !showArchive&&list}
<div class="work-metrics order-metrics">{#each stages as s}<button class="work-metric" data-tone={s.tone} class:picked={tab===s.id} on:click={()=>tab=tab===s.id?'all':s.id}><span><Icon name={s.icon} size={18}/>{s.title}</span><strong>{num(s.count)}</strong><small>طلبية</small></button>{/each}</div>
{/if}
<div class="work-tools card"><div class="work-search"><Icon name="search" size={19}/><input placeholder="رقم الطلبية، الزبون، الهاتف" bind:value={search}/></div><div class="work-filter">
{#if $services.length>1}<div class="svc-row" role="group" aria-label="الخدمة"><button class="svc-pill" class:on={!svcF} on:click={()=>svcF=''}>كل الخدمات</button>{#each $services as v}<button class="svc-pill" class:on={svcF===v.id} on:click={()=>svcF=svcF===v.id?'':v.id}>{v.icon||''} {v.name}</button>{/each}</div>{/if}
<button class="btn quiet sm" class:active-filter={moreF||manualF||lateF} aria-expanded={moreF} on:click={()=>moreF=!moreF}>تصفية{manualF||lateF?' · '+((manualF?1:0)+(lateF?1:0)):''}</button>
<button class="btn quiet sm" on:click={reset}><Icon name="refresh" size={14}/> إعادة ضبط</button>
</div>{#if moreF}<div class="more-filters"><div><span class="small muted">المصدر</span><div class="seg">{#each [['','الكل'],['counter','الكونتوار'],['app','التطبيق']] as [v,t]}<button class:on={manualF===v} on:click={()=>manualF=v}>{t}</button>{/each}</div></div><div><span class="small muted">الموعد</span><div class="seg"><button class:on={!lateF} on:click={()=>lateF=false}>الكل</button><button class:on={lateF} on:click={()=>lateF=true}>المتأخرة فقط</button></div></div></div>{/if}
{#if manualF||lateF}<div class="row wrap active-chips">{#if manualF}<span class="chip c-gray">{manualF==='counter'?'الكونتوار':'التطبيق'}<button aria-label="إزالة فلتر المصدر" on:click={()=>manualF=''}>×</button></span>{/if}{#if lateF}<span class="chip c-orange">المتأخرة<button aria-label="إزالة فلتر المتأخرة" on:click={()=>lateF=false}>×</button></span>{/if}</div>{/if}{#if !showArchive}<div class="row between wrap"><button class="btn quiet sm" class:active-filter={tab==='all'} on:click={()=>tab='all'}>كل المراحل ({filtered.length})</button><div class="row"><button class="btn quiet sm" class:active-filter={layout==='board'} on:click={()=>layout='board'}><Icon name="control" size={17}/> بطاقات</button><button class="btn quiet sm" class:active-filter={layout==='list'} on:click={()=>layout='list'}><Icon name="orders" size={17}/> قائمة</button></div></div>{/if}</div>
{#if readError}<div class="notice bad small" role="alert">{readError} <button class="btn quiet sm" on:click={()=>ordersRead.request()}>إعادة المحاولة</button></div>{/if}
{#if !list}{#if !readError}<div class="spinner"></div>{/if}
{:else if showArchive}
  <div class="card table-wrap">
    <table><tbody>
      <tr><th>الرقم</th><th>الزبون</th><th>الأمتار</th><th>المبلغ</th><th>المدفوع</th><th>الحالة</th><th>التاريخ</th></tr>
      {#each archive.filter(f2) as o (o.id)}
        <tr class="click" on:click={() => open(o)}>
          <td><b>{num(o.code)}</b></td><td>{o.client?.full_name || ''}<div class="faint tiny ltr">{o.client?.phone || ''}</div></td>
          <td>{m(o.billed_meters)}</td><td class="gold">{da(+o.print_amount + +o.delivery_fee)}</td><td>{da(o.amount_paid)}</td><td>{#if o.client?.trusted}⭐ {/if}{#if o.needs_confirmation}<span class="chip c-orange">يحتاج تأكيد</span>{:else}<Chip status={o.status} />{/if}</td><td class="muted small">{dt(o.created_at)}</td>
        </tr>
      {/each}
    </tbody></table>
    {#if !archive.filter(f2).length}<div class="empty">الأرشيف فارغ</div>{/if}
  </div>

{:else if !shown.length}<div class="card nx-empty"><Icon name="inbox" size={38}/><b>لا توجد طلبيات في هذا العرض</b><button class="btn quiet" on:click={reset}>عرض كل الطلبيات</button></div>
{:else if layout==='list'}
<div class="order-list">{#each shown as o(o.id)}<button class="oc" class:late={late(o)} on:click={() => open(o)}>
            <div class="row between oc-top"><b dir="ltr">MD{o.code}</b><span class="age"><Icon name="clock" size={13}/>{dur(minsSince(o.updated_at))}</span></div><div class="row wrap"><span class="chip c-{STATUS[o.status]?.[1]||'gray'}">{svcName(o.service_id||'dtf')||'DTF'}</span>{#if o.needs_confirmation}<span class="chip c-orange">يحتاج تأكيد</span>{/if}</div>
            <div class="oc-client"><Icon name="user" size={16}/><b dir="auto">{o.client?.full_name || o.ship_name || '—'}</b></div><div class="row between"><span class="muted small">الأمتار</span><b>{m(o.billed_meters)}</b></div>
            {#if o.promised_at}<p class:red={Date.parse(o.promised_at)<Date.now()&&o.status!=='ready_pickup'}>موعد الاستلام: {dt(o.promised_at)} {Date.parse(o.promised_at)<Date.now()&&o.status!=='ready_pickup'?'· متأخرة':''}</p>{/if}
            {#if o.order_type==='products'}<p>الضغط: {o.press_qty_done}/{o.press_qty_total}</p>{/if}
            {#if th[o.id]?.length}<div style="margin-top:8px"><Thumbs list={th[o.id]} max={4} h={42} /></div>{/if}
            <div class="row between" style="margin-top:6px"><b class="gold">{da(+o.print_amount + +o.delivery_fee)}</b>
              <span class="faint tiny">{o.delivery_mode === 'pickup' ? 'استلام من الورشة' : (o.ship_wilaya || 'توصيل')}</span></div>
            {#if o.tracking_number}<div class="faint tiny" style="margin-top:4px">{o.carrier} · {o.ship_status_raw || ''}{#if o.ship_attempts > 0} <span class="red">· {o.ship_attempts} محاولة فاشلة</span>{/if}</div>{/if}
            {#if who(o)}<div class="muted small" style="margin-top:4px">{who(o)}</div>{/if}<div class="oc-foot"><Chip status={o.status}/><span>التفاصيل <Icon name="expand" size={13}/></span></div>
          </button>{/each}</div>
{:else}
<div class="order-board">{#each visibleStages as s (s.id)}<section class="order-stage" data-tone={s.tone}><div class="stage-head"><Icon name={s.icon} size={19}/><b>{s.title}</b><span>{num(s.count)}</span></div><div class="stage-orders">{#each filtered.filter(o=>s.states.includes(o.status)) as o(o.id)}<button class="oc" class:late={late(o)} on:click={() => open(o)}>
            <div class="row between oc-top"><b dir="ltr">MD{o.code}</b><span class="age"><Icon name="clock" size={13}/>{dur(minsSince(o.updated_at))}</span></div><div class="row wrap"><span class="chip c-{STATUS[o.status]?.[1]||'gray'}">{svcName(o.service_id||'dtf')||'DTF'}</span>{#if o.needs_confirmation}<span class="chip c-orange">يحتاج تأكيد</span>{/if}</div>
            <div class="oc-client"><Icon name="user" size={16}/><b dir="auto">{o.client?.full_name || o.ship_name || '—'}</b></div><div class="row between"><span class="muted small">الأمتار</span><b>{m(o.billed_meters)}</b></div>
            {#if o.promised_at}<p class:red={Date.parse(o.promised_at)<Date.now()&&o.status!=='ready_pickup'}>موعد الاستلام: {dt(o.promised_at)} {Date.parse(o.promised_at)<Date.now()&&o.status!=='ready_pickup'?'· متأخرة':''}</p>{/if}
            {#if o.order_type==='products'}<p>الضغط: {o.press_qty_done}/{o.press_qty_total}</p>{/if}
            {#if th[o.id]?.length}<div style="margin-top:8px"><Thumbs list={th[o.id]} max={4} h={42} /></div>{/if}
            <div class="row between" style="margin-top:6px"><b class="gold">{da(+o.print_amount + +o.delivery_fee)}</b>
              <span class="faint tiny">{o.delivery_mode === 'pickup' ? 'استلام من الورشة' : (o.ship_wilaya || 'توصيل')}</span></div>
            {#if o.tracking_number}<div class="faint tiny" style="margin-top:4px">{o.carrier} · {o.ship_status_raw || ''}{#if o.ship_attempts > 0} <span class="red">· {o.ship_attempts} محاولة فاشلة</span>{/if}</div>{/if}
            {#if who(o)}<div class="muted small" style="margin-top:4px">{who(o)}</div>{/if}<div class="oc-foot"><Chip status={o.status}/><span>التفاصيل <Icon name="expand" size={13}/></span></div>
          </button>{/each}</div></section>{/each}</div>
{/if}</div>
<style>
.missing-files{border:1px solid #F05A5A66;background:linear-gradient(180deg,#F05A5A14,transparent);border-radius:16px;padding:10px 12px;margin-bottom:14px}
.mf-head{display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;color:inherit;text-align:right;cursor:pointer;flex-wrap:wrap}
.mf-head small{flex:1;color:var(--muted);min-width:200px}.mf-dot{width:10px;height:10px;border-radius:50%;background:#F05A5A;box-shadow:0 0 0 4px #F05A5A33}
.mf-count{background:#F05A5A;color:#fff;border-radius:999px;padding:1px 9px;font-weight:700;font-size:.8rem}
.mf-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;margin-top:10px}
.mf-card{display:flex;flex-direction:column;gap:5px;text-align:right;padding:10px 12px;border-radius:12px;border:1px solid #F05A5A44;background:var(--card);color:inherit;cursor:pointer}
.mf-card:hover{border-color:#F05A5A}.mf-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
.mf-tag{font-size:.72rem;font-weight:700;color:#F05A5A;border:1px solid #F05A5A66;border-radius:999px;padding:1px 8px}
.mf-who{font-size:.85rem}.mf-files{display:flex;flex-wrap:wrap;gap:4px}.mf-files span{font-size:.7rem;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--card2);border-radius:6px;padding:1px 6px}

.svc-row{display:flex;gap:6px;overflow-x:auto;flex:1 1 260px;min-width:0;scrollbar-width:none;max-width:100%;padding-bottom:2px}.svc-row::-webkit-scrollbar{display:none}
.svc-pill{flex-shrink:0;padding:6px 14px;border-radius:999px;border:1px solid var(--line2);background:var(--card);color:var(--text);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}.svc-pill.on{background:var(--accent);border-color:transparent;color:var(--accent-ink);font-weight:700}
.more-filters{display:flex;flex-wrap:wrap;gap:14px;margin-top:10px;padding:12px;border-radius:12px;background:var(--card2);border:1px solid var(--line2)}.more-filters>div{display:flex;flex-direction:column;gap:6px}
.active-chips{gap:6px;margin-top:8px}.active-chips .chip button{background:none;border:0;color:inherit;font-size:15px;line-height:1;cursor:pointer;padding:0 2px}

.order-metrics{grid-template-columns:repeat(6,minmax(0,1fr))}.work-filter{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.work-filter select{width:auto;max-width:100%}.order-board{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;align-items:start}.order-stage{border:1px solid var(--work-line);border-radius:14px;background:#0d1913;min-width:0;overflow:hidden}.stage-head{display:flex;align-items:center;gap:7px;padding:12px;background:var(--work-tint);color:var(--work-color);font-size:14px;border-bottom:1px solid var(--work-line)}.stage-head b{flex:1;min-width:0}.stage-head span{border-radius:8px;background:#ffffff12;padding:2px 8px}.stage-orders{display:grid;gap:9px;padding:8px}.order-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:12px}.oc{display:grid;gap:8px;width:100%;text-align:right;background:linear-gradient(150deg,#193126,#101d16);border:1px solid #355144;border-radius:11px;padding:12px;min-width:0}.oc:hover{border-color:var(--accent2)}.oc.late{border-inline-start:3px solid var(--red)}.oc-top>b{font-size:16px;color:var(--accent3)}.age{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--muted);white-space:nowrap}.oc.late .age{color:var(--red)}.oc-client{display:flex;gap:6px;align-items:center;min-width:0}.oc-client b{overflow-wrap:anywhere}.oc-client :global(svg){flex:none;color:var(--accent2)}.oc-foot{border-top:1px solid #355144;padding-top:8px;display:flex;gap:4px;justify-content:space-between;align-items:center;flex-wrap:wrap}.oc-foot>span:last-child{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--accent2)}.click{cursor:pointer}.click:hover td{background:var(--card2)}
@media(max-width:1300px){.order-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:700px),(pointer:coarse) and (max-width:1100px){.order-board,.order-list{grid-template-columns:1fr}.order-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.stage-orders{grid-template-columns:1fr}.oc{padding:13px}.work-filter select{flex:1;min-width:100px}.oc-foot{font-size:12px}}
</style>