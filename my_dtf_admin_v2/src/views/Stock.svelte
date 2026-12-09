<script>
 import NexusHeader from '../components/NexusHeader.svelte';
 import NexusMetric from '../components/NexusMetric.svelte';
  import { sb, q, errMsg, retryRead } from '../lib/sb.js';
  import { me, settings, liveTick, staffName, openModal, openSheet, board, loadBoard } from '../lib/store.js';
  import { da, m, num, dt } from '../lib/fmt.js';
  import MachineSheet from './MachineSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import Supplies from '../components/Supplies.svelte';
  import ProductsPanel from '../components/ProductsPanel.svelte';
  let section='', filmHistory=false,rollFilter='all',rollSearch='';
  import Waste from './Waste.svelte';
  import BuyRolls from './BuyRolls.svelte';
  import PurchaseOptions from './PurchaseOptions.svelte';
  import {materials} from '../lib/purchaseCatalog.js';
  import MaterialReserve from '../components/MaterialReserve.svelte';
  const rollTypes=[['dtf-film','DTF'],['uv-a','UV DTF A'],['sub-paper','Sublimation'],[null,'غير مصنّف (قديم)']];

  let d = null, loadError='', loading=false, requestSeq=0;
  $: mgr = ['admin', 'manager'].includes($me?.role);
  async function loadRolls(){const all=[];for(let offset=0;;offset+=200){const page=await retryRead(()=>q(sb.from('dtf_rolls').select('*').order('code',{ascending:false}).order('id').range(offset,offset+199)));all.push(...page);if(page.length<200)return all;}}
  async function load() {
    const req=++requestSeq;loading=true;loadError='';
    try{
      const [s, rolls, , moves] = await Promise.all([
        retryRead(()=>q(sb.from('dtf_stock_summary').select('*').limit(1).maybeSingle())),
        loadRolls(),
        loadBoard(),
        retryRead(()=>q(sb.from('dtf_film_moves').select('*,roll:dtf_rolls(code),ord:dtf_orders(code),mach:dtf_machines(name)').order('created_at', { ascending: false }).limit(60))),
      ]);
      if(req!==requestSeq)return;
      if(!s)throw Error('ملخص المخزون غير متاح');
      const bought=rolls.reduce((a,r)=>a+(Number(r.unit_price)||0),0),boughtM=rolls.reduce((a,r)=>a+(Number(r.length_m)||0),0);
      d={s,rolls,moves,cpm:boughtM?bought/boughtM:0};
    }catch(e){if(req===requestSeq)loadError=errMsg(e);}
    finally{if(req===requestSeq)loading=false;}
  }
  $: $liveTick, load();
  $: ppm = +($settings?.price_per_meter || 0);
  $: machs = ($board || []).filter(x => x.active);
  $: mname = id => ($board || []).find(x => x.id === id)?.name || '';
  const ST = { stock: 'في المخزون', active: 'مركّب الآن', finished: 'انتهى' };
  const KIND = { print: 'طباعة', waste: 'هدر', adjust: 'تعديل' };
</script>

<div class="nx"><NexusHeader title="مركز إدارة المخزون" sub="الفيلم والمواد الاستهلاكية والمنتجات" icon="stock" code="WAREHOUSE"><button class="btn quiet" disabled={loading} on:click={load}><Icon name="refresh" size={17}/> تحديث</button>{#if mgr}{#if !window.mydtfCollector}<button class="btn" on:click={()=>openModal(PurchaseOptions)}><Icon name="plus" size={18}/> إضافة مشتريات</button>{/if}<button class="btn quiet" on:click={()=>openModal(BuyRolls)}>شراء رولوات</button>{/if}</NexusHeader>{#if loadError}<div class="notice red" role="alert">{loadError}{#if d}<span> · البيانات المعروضة من آخر تحميل ناجح</span>{/if}<button class="btn quiet sm" on:click={load}>إعادة المحاولة</button></div>{/if}{#if !d}{#if loading}<div class="spinner"></div>{/if}{:else}
  <div class="nx-metrics">
    <NexusMetric label="الفيلم المتبقي" value={m(d.s.total_remaining_m,1)} sub={d.s.rolls_in_stock+' رولو احتياطي'} icon="roll"/>
    <NexusMetric label="على الآلات" value={m(d.s.active_remaining_m,1)} sub={machs.filter(x=>x.roll_code).length+' رولو مركّب'} icon="machine" tone={machs.some(x=>x.roll_code&&+x.roll_remaining<=+x.alert_m)?'red':'green'}/>
    {#if mgr}
      <NexusMetric label="تكلفة الفيلم للمتر" value={da(d.cpm)} sub="متوسط الشراء" icon="coins"/>
      <NexusMetric label="فرق السعر قبل باقي التكاليف" value={da(ppm-d.cpm)} sub={'سعر البيع '+da(ppm)} icon="trend"/>
    {/if}
  </div>
  {#if !window.mydtfCollector}<div class="grid g2 stack" style="margin:12px 0">{#each rollTypes as [type,label]}{@const rows=d.rolls.filter(r=>(r.material_code||null)===type&&r.status!=='finished')}<div class="card"><div class="section-title">{label}</div><b class="num">{m(rows.reduce((n,r)=>n+(+r.remaining_m||0),0),1)}</b><div class="small muted">{rows.filter(r=>r.status==='stock').length} رولو احتياطي · {rows.filter(r=>r.status==='active').length} مركب</div>{#if mgr&&rows.length}<div class="tiny faint">متوسط سعر الشراء للمتر: {da(rows.reduce((n,r)=>n+(+r.unit_price||0),0)/Math.max(.01,rows.reduce((n,r)=>n+(+r.length_m||0),0)))}</div>{/if}</div>{/each}</div>{/if}<div class="card nx-film"><div class="row between"><h3>توزيع الفيلم المتبقي</h3><span class="small muted">المخزون الفعلي</span></div><div class="nx-bar"><i style="width:{Math.min(100,100*(+d.s.active_remaining_m||0)/Math.max(.001,+d.s.total_remaining_m||0))}%"></i></div><div class="row between small"><span>على الآلات · {m(d.s.active_remaining_m,1)}</span><span>احتياطي · {m(Math.max(0,+d.s.total_remaining_m-+d.s.active_remaining_m),1)}</span></div></div>
  <div class="nx-tabs"><button class:on={!section} on:click={()=>section=''}><Icon name="control" size={19}/> نظرة عامة</button>
    {#each [['roll','الرولوات','roll'],['ink','الحبر','sparkle'],['powder','البودرة','stock'],['products','المنتجات والسلع','stock']] as item}
      <button class:on={section===item[0]} on:click={()=>{section=section===item[0]?'':item[0];filmHistory=false;}}><Icon name={item[2]} size={19}/><b>{item[1]}</b></button>
    {/each}
  </div>
  {#if !section}{#if mgr&&!window.mydtfCollector}<MaterialReserve/>{/if}<div class="section-title">المخزون القديم المشترك (الاستهلاك التقديري)</div><Supplies compact />
  {/if}
  {#if section==='products'}<ProductsPanel/>
  {:else if section==='ink'||section==='powder'}<Supplies kind={section} showHistory={true}/>
  {:else if section==='roll'}
  <div class="section-title" style="margin-top:18px">الفيلم</div>
  <div class="grid split">
    <div class="card">
      <div class="section-title">رولو كل آلة</div>
      <div class="col">
        {#each machs as x}{@const p = x.roll_code ? (x.roll_remaining / x.roll_length) * 100 : 0}{@const low = x.roll_code && +x.roll_remaining <= +x.alert_m}
          <button class="mr" on:click={() => openSheet(MachineSheet, { id: x.id })}>
            <div class="row between small"><b>{x.name}</b><span class:red={low} class="num">{x.roll_code ? `${(+x.roll_remaining).toFixed(1)} / ${(+x.roll_length).toFixed(0)} م` : 'بدون رولو'}</span></div>
            <div class="bar" class:low class:ok={!low && p > 0}><i style="width:{p}%"></i></div>
            <div class="faint tiny">{x.roll_code ? `الرولو ${x.roll_code} · اضغط لتغييره` : 'اضغط لتركيب رولو'}</div>
          </button>
        {:else}<div class="empty small">أضف الآلات من صفحة «الآلات»</div>{/each}
      </div>
      <div class="col" style="margin-top:14px">
        {#if mgr}<button class="btn" on:click={() => openModal(BuyRolls)}><Icon name="plus" size={18} />تسجيل شراء رولوات</button>{/if}
        <button class="btn quiet" on:click={() => openModal(Waste)}><Icon name="scissors" size={18} />تسجيل هدر أو تجربة</button>
      </div>
    </div>
    <div class="card table-wrap">
      <div class="section-title">الرولوات</div><div class="row wrap"><input class="grow" bind:value={rollSearch} placeholder="رقم الرولو أو المورّد"/><select style="width:auto" bind:value={rollFilter}><option value="all">كل الحالات</option><option value="stock">احتياطي</option><option value="active">مركّب</option><option value="finished">منتهٍ</option></select></div>
      <table>
        <tr><th>الرقم</th><th>الحالة</th><th>المتبقي</th><th></th>{#if mgr}<th>السعر</th>{/if}<th>المورّد</th><th>الشراء</th></tr>
        {#each d.rolls.filter(r=>(rollFilter==='all'||r.status===rollFilter)&&String(r.code+' '+(r.supplier||'')).toLowerCase().includes(rollSearch.toLowerCase())) as r (r.id)}{@const p = (r.remaining_m / r.length_m) * 100}
          <tr><td><b>{num(r.code)}</b>{#if r.material_code}<div class="tiny muted">{materials.find(x=>x.id===r.material_code)?.name||r.material_code}</div>{/if}</td><td>{ST[r.status]}{#if r.status === 'active' && r.machine_id}<div class="faint tiny">{mname(r.machine_id)}</div>{/if}</td><td class="ltr">{(+r.remaining_m).toFixed(1)} / {(+r.length_m).toFixed(0)}</td>
            <td style="width:110px"><div class="bar" class:low={p < 15}><i style="width:{p}%"></i></div></td>
            {#if mgr}<td>{da(r.unit_price)}</td>{/if}<td>{r.supplier || ''}</td><td class="muted small">{dt(r.purchased_at)}</td></tr>
        {/each}
      </table>
      {#if !d.rolls.length}<div class="empty">لم يُسجَّل أي شراء بعد</div>{/if}
    </div>
  </div>
  <button class="btn quiet" on:click={()=>filmHistory=!filmHistory}>{filmHistory?'إخفاء السجل':'عرض حركات الرولوات'}</button>
  {#if filmHistory}<div class="card table-wrap" style="margin-top:12px">
    <div class="section-title">حركات الفيلم · آخر 60 حركة</div>
    <table>
      <tr><th>التاريخ</th><th>النوع</th><th>الأمتار</th><th>الآلة</th><th>الرولو</th><th>الطلبية</th><th>بواسطة</th><th>ملاحظة</th></tr>
      {#each d.moves as x (x.id)}
        <tr><td class="muted small">{dt(x.created_at)}</td><td>{KIND[x.kind]}</td><td><b>{m(x.meters)}</b></td><td>{x.mach?.name || '—'}</td><td>{x.roll ? num(x.roll.code) : '—'}</td><td>{x.ord ? num(x.ord.code) : ''}</td><td>{staffName(x.actor_id)}</td><td class="muted small">{x.note || ''}</td></tr>
      {/each}
    </table>
    {#if !d.moves.length}<div class="empty">لا توجد حركات بعد</div>{/if}
  </div>{/if}{/if}
{/if}

</div>
<style>
  .stock-nav{display:flex;align-items:center;gap:14px;text-align:right;min-height:90px}.stock-nav.selected{border-color:var(--accent)}.stock-nav span{margin-inline-start:auto}
  .split { grid-template-columns: 320px 1fr; }
  .mr { display: flex; flex-direction: column; gap: 6px; text-align: right; padding: 11px; border-radius: 12px; background: var(--bg2); border: 1px solid var(--line); }
  .mr:hover { border-color: var(--accent-line); }
  @media (max-width: 900px) { .split { grid-template-columns: 1fr; } }
.nx-film .nx-bar{height:14px;margin:12px 0}.nx-film .nx-bar i{background:linear-gradient(90deg,#38bd7d,#98ebbc)}.nx-film h3{margin:0}
</style>
