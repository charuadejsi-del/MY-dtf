<script>
 import {rpc,errMsg} from '../lib/sb.js';import {board,staff,liveTick,staffName} from '../lib/store.js';import {dt,m} from '../lib/fmt.js';import Icon from './Icon.svelte';
 let data=null,error='',tab='current';async function load(){try{data=await rpc('dtf_station_overview');error=''}catch(e){error=errMsg(e)}}$: $liveTick,load();
 const name=(id,list)=>list?.find(x=>x.id===id)?.name||'—';
 const day=v=>new Date(v).toLocaleDateString('en-CA',{timeZone:'Africa/Algiers'});
 $: todayRuns=(data?.runs||[]).filter(x=>day(x.started_at)===day(Date.now()));
</script>
<div class="nx card"><div class="row between"><h3>الإسناد التلقائي للآلات</h3><button class="btn quiet sm" on:click={load}><Icon name="refresh" size={16}/> تحديث</button></div>
{#if error}<div class="notice red">{error}</div>{:else if data}
<div class="nx-tabs"><button class:on={tab==='current'} on:click={()=>tab='current'}>الحواسيب والآلات</button><button class:on={tab==='history'} on:click={()=>tab='history'}>سجل الإسناد</button><button class:on={tab==='production'} on:click={()=>tab='production'}>إنتاج اليوم المسند</button></div>
{#if tab==='current'}<div class="grid g3">{#each data.devices as d}{@const a=data.assignments.find(x=>x.machine_id===d.machine_id&&!x.ended_at)}<div class="tile"><b>{name(d.machine_id,$board)}</b><span class="muted small">{d.name} · {d.printer_key}</span><strong class="green">{a?staffName(a.worker_id):'لا يوجد إسناد تلقائي'}</strong>{#if a}<span class="tiny">{dt(a.started_at)}</span>{/if}</div>{:else}<p class="muted">لم يتم توثيق حاسوب بعد. افتح البرنامج في حاسوب الطباعة بحساب المدير لتوثيقه.</p>{/each}</div>
{:else if tab==='history'}<div class="nx-table"><table><tr><th>الآلة</th><th>العامل</th><th>البداية</th><th>النهاية</th></tr>{#each data.assignments as a}<tr><td>{name(a.machine_id,$board)}</td><td>{staffName(a.worker_id)}</td><td>{dt(a.started_at)}</td><td>{a.ended_at?dt(a.ended_at):'نشط'}</td></tr>{/each}</table></div>
{:else}<div class="nx-table"><table><tr><th>الطابع</th><th>الأمتار المبلغ عنها</th><th>الطبعات المكتملة</th><th>طبعات أخرى</th></tr>{#each [...new Set(todayRuns.map(x=>x.worker_id))] as id}{@const runs=todayRuns.filter(x=>x.worker_id===id)}<tr><td>{staffName(id)}</td><td>{m(runs.reduce((n,r)=>n+(+r.reported_m||0),0),2)}</td><td>{runs.filter(r=>r.outcome==='completed').length}</td><td>{runs.filter(r=>r.outcome!=='completed').length}</td></tr>{/each}</table></div><p class="muted small">يعرض فقط الطبعات الجديدة ذات إسناد موثق عند البداية، وليس مجموع إنتاج الآلة أو خصومات المخزون.</p>{/if}
{:else}<div class="spinner"></div>{/if}</div>