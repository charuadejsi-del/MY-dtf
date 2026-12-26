<script>
  import {desktopReads} from '../lib/desktopReadPolicy.js';
  import { me, board, productionTick, openSheet, openModal, loadBoard, machineLive } from '../lib/store.js';
  import { m, num } from '../lib/fmt.js';
  import MachineCard from '../components/MachineCard.svelte';
  import Icon from '../components/Icon.svelte';
  import MachineSheet from './MachineSheet.svelte';
  import MachineForm from './MachineForm.svelte';
  import PrintExpPanel from '../components/PrintExpPanel.svelte';
  import StationSetup from '../components/StationSetup.svelte';
  import { stationDesktop } from '../lib/nexusStation.js';
  import NexusStationOverview from '../components/NexusStationOverview.svelte';
  import { onDestroy } from 'svelte';
  import {machineCategory} from '../lib/adminViews.js';
  let now = Date.now(); const clock = setInterval(() => now = Date.now(), 1000); onDestroy(() => clearInterval(clock));
  $: $productionTick, loadBoard(desktopReads());
  $: list = $board || [];
  $: admin = $me?.role === 'admin';
  $: tot7 = list.reduce((s, x) => s + (+x.meters_7d||0), 0);
  let tab='live',filter='all',search='',selectedId=null;
  $: fleet=list.map(x=>({x,lv:machineLive(x,now)})).map(a=>({...a,category:machineCategory(a.x,a.lv)}));
  $: activeFleet=fleet.filter(a=>a.x.active);
  $: counts={all:fleet.length,printing:fleet.filter(a=>a.category==='printing').length,idle:fleet.filter(a=>a.category==='idle').length,attention:fleet.filter(a=>['attention','paused','preparing'].includes(a.category)).length};
  $: filtered=fleet.filter(a=>(filter==='all'||a.category===filter||(filter==='attention'&&['attention','paused','preparing'].includes(a.category)))&&[a.x.name,a.lv.activeJob?a.lv.job_name:'',a.x.operator_name].some(v=>String(v||'').toLowerCase().includes(search.trim().toLowerCase())));
  $: selected=filtered.find(a=>a.x.id===selectedId)||null;
  $: canReview=admin||$me?.role==='manager';
  function setFilter(v){filter=filter===v?'all':v;selectedId=null;}
</script>
<div class="nx admin-work">
<header class="work-hero"><div class="nx-title"><span class="nx-icon"><Icon name="machine" size={29}/></span><div><span class="nx-kicker">MY DTF · LIVE PRODUCTION</span><h2>مراقبة آلات DTF</h2><p>الملف الحالي، تقدم الطباعة والمخزون — حسب آخر قراءة موثوقة</p></div></div>{#if admin}<button class="btn" on:click={()=>openModal(MachineForm)}><Icon name="plus" size={18}/> إضافة آلة</button>{/if}</header>
<div class="nx-tabs"><button class:on={tab==='live'} on:click={()=>tab='live'}><Icon name="activity" size={18}/> المراقبة المباشرة</button>{#if canReview}<button class:on={tab==='settings'} on:click={()=>tab='settings'}><Icon name="settings" size={18}/> الربط والمحطات</button>{/if}<button class:on={tab==='compare'} on:click={()=>tab='compare'}><Icon name="chart" size={18}/> المقارنة</button></div>
{#if tab==='settings'&&canReview}{#if $me?.role==='admin'&&stationDesktop()}<StationSetup admin={true} inline={true}/>{/if}<NexusStationOverview/><PrintExpPanel/>
{:else if !$board}<div class="spinner"></div>
{:else if tab==='compare'}    <div class="card table-wrap" style="margin-top:14px">
      <div class="section-title">المقارنة</div>
      <table><tbody>
        <tr><th>الآلة</th><th>الحالة</th><th>اليوم</th><th>هدر اليوم</th><th>7 أيام</th><th>حصّة الإنتاج</th><th>الرولو</th></tr>
        {#each list as x}<tr class="click" on:click={() => openSheet(MachineSheet, { id: x.id })}>
          <td><b>{x.name}</b><div class="faint tiny">{x.model || ''}</div></td><td>{#if machineLive(x, now).linked || machineLive(x, now).state === 'unavailable'}<span class="chip c-{machineLive(x, now).c}">{machineLive(x, now).t}</span>{:else}<span class="dot {x.status === 'running' ? 'run' : x.status === 'down' ? 'down' : x.status === 'maintenance' ? 'maint' : 'idle'}"></span>{/if}</td>
          <td>{m(x.meters_today, 1)}</td><td class:amber={+x.waste_today > 0}>{m(x.waste_today, 1)}</td><td><b>{m(x.meters_7d, 1)}</b></td>
          <td style="width:140px"><div class="bar"><i style="width:{tot7 ? (x.meters_7d / tot7) * 100 : 0}%"></i></div></td>
          <td>{x.roll_code ? num(x.roll_code) + ' · ' + m(x.roll_remaining, 1) : '—'}</td></tr>{/each}
      </tbody></table>
    </div>

{:else}
<div class="work-metrics"><button class="work-metric" class:picked={filter==='all'} on:click={()=>setFilter('all')}><span><Icon name="machine" size={19}/> إجمالي الآلات</span><strong>{counts.all}</strong><small>{activeFleet.length} مفعّلة</small></button><button class="work-metric" data-tone="green" class:picked={filter==='printing'} on:click={()=>setFilter('printing')}><span><Icon name="play" size={19}/> تطبع الآن</span><strong>{counts.printing}</strong></button><button class="work-metric" data-tone="blue" class:picked={filter==='idle'} on:click={()=>setFilter('idle')}><span><Icon name="check" size={19}/> متصلة · لا تطبع</span><strong>{counts.idle}</strong></button><button class="work-metric" data-tone="amber" class:picked={filter==='attention'} on:click={()=>setFilter('attention')}><span><Icon name="alert" size={19}/> تحتاج انتباهاً</span><strong>{counts.attention}</strong><small>تحضير / توقف / قراءة غير مؤكدة</small></button><div class="work-metric"><span><Icon name="chart" size={19}/> إنتاج اليوم</span><strong>{m(list.reduce((s,x)=>s+(+x.meters_today||0),0),1)}</strong><small>حسب السجل الحالي</small></div></div>
<div class="card work-tools"><div class="work-search"><Icon name="search" size={19}/><input placeholder="ابحث باسم الآلة أو الملف الحالي أو العامل" bind:value={search}/></div><div class="row between wrap"><b>جميع الآلات · {filtered.length}</b><select aria-label="حالة الآلة" bind:value={filter}><option value="all">كل الحالات</option><option value="printing">تطبع</option><option value="idle">متصلة لا تطبع</option><option value="paused">متوقفة مؤقتاً</option><option value="preparing">في التحضير</option><option value="attention">تحتاج انتباهاً</option><option value="disabled">غير مفعّلة</option></select></div></div>
{#if selected}<div class="card focus-machine"><div class="row between"><h3>الآلة المحددة</h3><button class="btn quiet sm" on:click={()=>selectedId=null}>إغلاق</button></div><MachineCard x={selected.x} big selected on:open={()=>openSheet(MachineSheet,{id:selected.x.id})}/></div>{/if}
{#if filtered.length}<div class="wall">{#each filtered as a(a.x.id)}<div class="machine-tile"><div class="row between machine-select"><b dir="auto">{a.x.name}</b><button class="btn quiet sm" on:click={()=>selectedId=selectedId===a.x.id?null:a.x.id}>{selectedId===a.x.id?'إلغاء التحديد':'تكبير العرض'}</button></div><MachineCard x={a.x} selected={selectedId===a.x.id} on:open={()=>openSheet(MachineSheet,{id:a.x.id})}/></div>{/each}</div>{:else}<div class="card nx-empty"><Icon name="machine" size={36}/><b>لا توجد آلات مطابقة</b><button class="btn quiet" on:click={()=>{filter='all';search=''}}>عرض الكل</button></div>{/if}
{/if}</div>
<style>
.wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,305px),1fr));gap:12px;align-items:stretch}.machine-tile{display:flex;flex-direction:column;gap:7px;min-width:0}.machine-tile :global(.mc){flex:1}.machine-select{font-size:12px;padding-inline:4px;gap:5px}.machine-select>b{min-width:0;overflow-wrap:anywhere}.focus-machine{display:grid;gap:10px}.work-tools select{width:auto;max-width:100%}.click{cursor:pointer}.click:hover td{background:var(--card2)}
</style>