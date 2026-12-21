<script>
 import {stockTick,readOperational,invalidateOperational} from '../lib/operationSync.js';
 import {onMount,onDestroy} from 'svelte';
 import NexusHeader from '../components/NexusHeader.svelte';
 import Icon from '../components/Icon.svelte';
 import MaterialReserve from '../components/MaterialReserve.svelte';
 import MachineEconomics from '../components/MachineEconomics.svelte';
 import ProductsPanel from '../components/ProductsPanel.svelte';
 import LegacyStock from './LegacyStock.svelte';
 import MachineSheet from './MachineSheet.svelte';
 import PurchaseOptions from './PurchaseOptions.svelte';
 import Waste from './Waste.svelte';
 import {materials,services,primaryRolls} from '../lib/purchaseCatalog.js';
 import {sb,q,rpc,viewRpc,errMsg,retryRead} from '../lib/sb.js';
 import {me,board,productionTick,openModal,openSheet,loadBoard} from '../lib/store.js';
 import {da,m,num,dt} from '../lib/fmt.js';
 let service='',tab='materials',extra='',data=null,error='',loading=false,history=[],historyError='',historyBusy=false,historySeq=0,rollFilter='current',rollSearch='',alive=true,last=0;
 const tabs=[['materials','المواد','stock'],['purchases','المشتريات','coins'],['machines','الآلات','machine'],['consumption','الاستهلاك','control'],['profit','الربحية','trend']];
 const labels={stock:'احتياطي',active:'مركّب',finished:'منتهٍ'};
 const meta=id=>materials.find(x=>x.id===id);
 const name=id=>services.find(x=>x[0]===id)?.[1]||id;
 const fmt=n=>Number(n||0).toLocaleString('fr-FR',{maximumFractionDigits:3});
 const payment={cash:'نقداً',credit:'بالدين',cheque:'شيك',transfer:'تحويل / إيداع',partial:'دفع جزئي'};
 $: mgr=['admin','manager'].includes($me?.role);
 $: admin=$me?.role==='admin';
 $: cards=services.map(([id,label])=>{
  const rolls=(data?.rolls||[]).filter(r=>r.material_code===primaryRolls[id]&&r.status!=='finished');
  const reserve=(data?.reserve||[]).filter(r=>meta(r.material)?.service===id);
  return {id,label,rolls,reserve,machines:(data?.machines||[]).filter(x=>x.active&&x.service_id===id),remaining:rolls.reduce((n,r)=>n+ +r.remaining_m,0),stockM:rolls.filter(r=>r.status==='stock').reduce((n,r)=>n+ +r.remaining_m,0),rollValue:rolls.reduce((n,r)=>n+(+r.length_m>0?+r.remaining_m* +r.unit_price/ +r.length_m:0),0),missingPrice:rolls.some(r=>+r.remaining_m>0&&!(+r.unit_price>0))};
 });
 $: current=cards.find(c=>c.id===service);
 $: serviceRolls=(data?.rolls||[]).filter(r=>r.material_code===primaryRolls[service]&&(rollFilter==='all'||(rollFilter==='current'?r.status!=='finished':r.status===rollFilter))&&String(r.code+' '+(r.supplier||'')).toLowerCase().includes(rollSearch.toLowerCase()));
 $: machineRows=(current?.machines||[]).map(x=>({...x,...($board||[]).find(b=>b.id===x.id)}));
 $: legacyCount=(data?.rolls||[]).filter(r=>!r.material_code&&r.status!=='finished').length;
 async function rolls(){const out=[];for(let i=0;;i+=200){const p=await retryRead(()=>q(sb.from('dtf_rolls').select('*').order('code',{ascending:false}).order('id').range(i,i+199)));out.push(...p);if(p.length<200)return out;}}
 async function load(force=false){
  if(!alive||extra||loading||document.hidden||(!force&&Date.now()-last<5000))return;
  loading=true;last=Date.now();error='';
  try{const [r,machines,reserve]=await Promise.all([readOperational('stock','rolls',rolls),readOperational('stock','machineMetadata',()=>q(sb.from('dtf_machines').select('id,name,service_id,active'))),mgr?viewRpc('dtf_material_reserve_board'):Promise.resolve({items:[]})]);
   if(alive)data={rolls:r,machines,reserve:reserve.items||[]};
  }catch(e){if(alive)error=errMsg(e)}finally{loading=false}
 }
 async function purchases(id){const seq=++historySeq;historyBusy=true;historyError='';history=[];try{const v=await viewRpc('dtf_stock_service_purchases',{p_service:id});if(alive&&seq===historySeq)history=v;}catch(e){if(alive&&seq===historySeq)historyError=errMsg(e)}finally{if(seq===historySeq)historyBusy=false}}
 function go(id){service=id;tab='materials';extra='';rollSearch='';rollFilter='current';historySeq++;}
 function back(){service='';extra='';tab='materials';historySeq++;load(true)}
 function chooseTab(id){tab=id;if(id==='purchases')purchases(service)}
 function refresh(){invalidateOperational('stock');load(true);if(tab==='purchases'&&service)purchases(service)}
 function buy(){openModal(PurchaseOptions,{initialService:service||'dtf'})}
 $: $stockTick,load(true);

 onMount(()=>{const resume=()=>{if(!document.hidden)load(true)};document.addEventListener('visibilitychange',resume);return()=>document.removeEventListener('visibilitychange',resume)});
 onDestroy(()=>{alive=false;historySeq++});
</script>
<div class="nx">
 {#if extra}
  <button class="btn quiet" style="margin-bottom:12px" on:click={back}>← العودة إلى أقسام المخزون</button>
  {#if extra==='legacy'}<LegacyStock/>{:else}<ProductsPanel/>{/if}
 {:else}
 <NexusHeader title={service?'مخزون '+name(service):'مركز إدارة المخزون'} sub={service?'المواد والآلات والاستهلاك في مكان واحد':'اختر نوع التقنية للتحكم في المخزون'} icon="stock" code="WAREHOUSE">
  {#if service}<button class="btn quiet" on:click={back}>← جميع الأقسام</button>{/if}
  <button class="btn quiet" disabled={loading} on:click={refresh}><Icon name="refresh" size={17}/> تحديث</button>
  {#if mgr}<button class="btn" on:click={buy}><Icon name="plus" size={18}/> إضافة مشتريات</button>{/if}
 </NexusHeader>
 {#if error}<div class="notice bad small" role="alert">{error}{#if data} · آخر بيانات ناجحة{/if}<button class="btn quiet sm" on:click={refresh}>إعادة المحاولة</button></div>{/if}
 {#if !data}{#if loading}<div class="spinner"></div>{/if}
 {:else if !service}
 <div class="stock-services">
  {#each cards as c(c.id)}
   <button class="card stock-entry" on:click={()=>go(c.id)}>
    <div class="row between"><span class="stock-icon"><Icon name="machine" size={25}/></span><span class="small muted">{c.machines.length} آلة</span></div>
    <h2 dir="ltr"> {c.label}</h2><div class="small muted">الفيلم الرئيسي المتبقي (مصنّف)</div><strong class="stock-number">{m(c.remaining,1)}</strong>
    <div class="stock-stats"><span>احتياطي <b>{m(c.stockM,1)}</b></span><span>رولوات <b>{c.rolls.length}</b></span></div>
    {#if mgr}<div class="small muted">قيمة الاحتياط والرولوات المتبقية <b>{da(c.rollValue+c.reserve.reduce((n,r)=>n+ +r.value_dzd,0))}</b>{#if c.missingPrice}<span class="red"> · تكلفة ناقصة</span>{/if}</div>{/if}
    <div class="stock-link">دخول المخزون ←</div>
   </button>
  {/each}
 </div>
 <div class="row wrap stock-extra"><button class="btn quiet sm" on:click={()=>extra='legacy'}><Icon name="roll" size={16}/> المخزون المشترك والأدوات القديمة {legacyCount?' · '+legacyCount+' غير مصنف':''}</button><button class="btn quiet sm" on:click={()=>extra='products'}><Icon name="stock" size={16}/> المنتجات والسلع</button></div>
 {:else if current}
 <div class="stock-breadcrumb small muted">المخزون / <b>{name(service)}</b></div>
 <div class="grid g2 stack stock-summary"><div class="card"><div class="small muted">الفيلم المصنف المتبقي</div><b class="stock-number">{m(current.remaining,1)}</b><div class="tiny muted">احتياطي {m(current.stockM,1)} · مركب {m(current.remaining-current.stockM,1)}</div></div><div class="card"><div class="small muted">الآلات المرتبطة</div><b class="stock-number">{current.machines.length}</b><div class="tiny muted">المواد حسب هذه التقنية فقط</div></div></div>
 <div class="nx-tabs stock-tabs">{#each tabs.filter(t=>mgr||t[0]==='machines'||t[0]==='materials') as t}<button class:on={tab===t[0]} on:click={()=>chooseTab(t[0])}><Icon name={t[2]} size={18}/><b>{t[1]}</b></button>{/each}</div>
 {#if tab==='materials'}
 <div class="card"><div class="row between wrap"><h3>{meta(primaryRolls[service])?.name}</h3>{#if mgr}<button class="btn quiet sm" on:click={buy}>إضافة مشتريات</button>{/if}</div>
 <div class="row wrap"><input class="grow" bind:value={rollSearch} placeholder="رقم الرولو أو المورد"/><select style="width:auto" bind:value={rollFilter}><option value="current">المتاح والمركب</option><option value="stock">احتياطي</option><option value="active">مركّب</option><option value="finished">منتهٍ</option><option value="all">كل الحالات</option></select></div>
 <div class="table-wrap"><table><tbody><tr><th>الرولو</th><th>الحالة</th><th>المتبقي</th>{#if mgr}<th>التكلفة / متر</th>{/if}<th>المورد</th></tr>{#each serviceRolls as r(r.id)}<tr><td>{num(r.code)}</td><td>{labels[r.status]}{#if r.status==='active'}<div class="tiny muted">{machineRows.find(x=>x.id===r.machine_id)?.name||''}</div>{/if}</td><td>{m(r.remaining_m,1)} / {m(r.length_m,1)}</td>{#if mgr}<td>{+r.unit_price>0&&+r.length_m>0?da(r.unit_price/r.length_m):'—'}</td>{/if}<td>{r.supplier||'—'}</td></tr>{:else}<tr><td colspan={mgr?5:4}>لا توجد رولوات مطابقة</td></tr>{/each}</tbody></table></div></div>
 {#if mgr}{#key service}<MaterialReserve {service}/>{/key}{/if}
 <p class="tiny muted">الرولوات القديمة غير المصنفة محفوظة في العرض المشترك، ولا تُنسب تلقائياً إلى هذه التقنية.</p>
 {:else if tab==='purchases'}
 <div class="card"><div class="row between wrap"><h3>سجل مشتريات {name(service)}</h3><button class="btn quiet sm" on:click={()=>purchases(service)}>تحديث</button></div><p class="small muted">آخر 100 فاتورة أو عملية شراء مصنفة. المدفوع والباقي عند الشراء؛ للتسويات اللاحقة راجع المورد.</p>{#if historyError}<div class="notice bad small">{historyError}</div>{/if}
 {#each history as inv(inv.purchase_id)}<details class="tile" style="margin:8px 0"><summary><b>{inv.supplier_name} · {inv.invoice_ref||'FA-'+inv.purchase_id}</b> · {inv.invoice_date} · {da(inv.result.total)}</summary><div class="small muted">{payment[inv.method]||inv.method} · المدفوع {da(inv.result.paid)} · الباقي {da(inv.result.remaining)}</div>{#each inv.result.lines||[] as l}<div class="row between small"><span>{meta(l.material)?.name||l.material} · {l.qty} × {l.pack} {meta(l.material)?.measure}</span><b>{da(+l.qty*+l.price)}</b></div>{/each}{#if inv.result.discount||inv.result.fees}<div class="small muted">خصم {da(inv.result.discount)} · مصاريف {da(inv.result.fees)}</div>{/if}</details>{:else}<div class="empty">{historyBusy?'جارٍ التحميل…':'لا توجد مشتريات مصنفة بعد'}</div>{/each}</div>
 {:else if tab==='machines'}
 <div class="stock-services machine-services">{#each machineRows as x(x.id)}<div class="card"><div class="row between"><span class="stock-icon"><Icon name="machine" size={24}/></span><span class="small muted">{x.status||''}</span></div><h3>{x.name}</h3><div class="small muted">الرولو المركب</div><b class="stock-number">{x.roll_code?m(x.roll_remaining,1):'—'}</b>{#if x.roll_code&&+x.roll_length>0}<div class="bar"><i style="width:{Math.max(0,Math.min(100,100*x.roll_remaining/x.roll_length))}%"></i></div><div class="small muted">رولو {x.roll_code} · {m(x.roll_length,1)}</div>{/if}<button class="btn block" on:click={()=>openSheet(MachineSheet,{id:x.id})}>تفاصيل الآلة / تركيب الرولو</button></div>{:else}<div class="empty">لا توجد آلات نشطة لهذه التقنية</div>{/each}</div><button class="btn quiet" on:click={()=>openModal(Waste)}>تسجيل هدر أو تجربة</button>
 {:else if tab==='consumption'||tab==='profit'}
 {#if admin}{#key service+tab}<MachineEconomics {service} mode={tab==='consumption'?'consumption':'profit'}/>{/key}{:else}<div class="notice">إعداد المعاملات والربحية المالية من صلاحيات المدير.</div>{/if}
 {/if}
 {/if}
 {/if}
</div>
<style>
 .stock-services{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:16px 0}.stock-entry{text-align:right;display:flex;flex-direction:column;gap:9px;min-width:0;color:inherit;cursor:pointer}.stock-entry:hover{border-color:var(--accent)}.stock-entry h2{font-size:21px;align-self:flex-start;margin:0;font-weight:800}.stock-icon{display:grid;place-items:center;width:45px;height:45px;border-radius:12px;background:var(--accent-soft);color:var(--accent2)}.stock-number{font-size:25px;font-weight:800;color:var(--accent2);font-variant-numeric:tabular-nums}.stock-stats{display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);font-size:12px}.stock-link{margin-top:4px;padding:10px;border-radius:9px;text-align:center;background:var(--accent-soft);color:var(--accent2);font-weight:700}.stock-extra{margin:12px 0}.stock-summary{margin:12px 0}.stock-breadcrumb{margin-top:12px}.stock-tabs{margin-bottom:14px}.machine-services .card{display:flex;flex-direction:column;gap:10px}.machine-services h3{margin:0}.machine-services .btn{margin-top:auto}@media(max-width:580px){.stock-services{grid-template-columns:1fr}.stock-entry h2{font-size:19px}.stock-number{font-size:23px}}
</style>