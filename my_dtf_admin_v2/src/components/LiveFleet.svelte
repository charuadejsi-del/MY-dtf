<script>
 import {onDestroy} from 'svelte';
 import {machineLive} from '../lib/store.js';
 import {fleetMetrics} from '../lib/emeraldMetrics.js';
 import Icon from './Icon.svelte';
 import {createEventDispatcher} from 'svelte';
 export let machines=[];export let selectedId=null;export let compact=false;export let showDetail=true;export let fixedSelection=false;
 const dispatch=createEventDispatcher();
 let now=Date.now(),filter='all',search='';
 const timer=setInterval(()=>now=Date.now(),1000);onDestroy(()=>clearInterval(timer));
 const meter=v=>v==null?'—':v.toFixed(2)+' م';
 const eta=v=>v==null?'—':(v>=3600?Math.floor(v/3600)+' س ':'')+Math.ceil(v%3600/60)+' د';
 $: rows=machines.map(x=>{const lv=machineLive(x,now);return {x,lv,k:fleetMetrics(x,lv)}});
 $: visible=rows.filter(r=>(filter==='all'||(filter==='other'?!['printing','paused','idle'].includes(r.lv.state):r.lv.state===filter))&&(!search||[r.x.name,r.lv.job_name,r.k.client,r.k.order].join(' ').toLowerCase().includes(search.toLowerCase())));
 $: selected=rows.find(r=>r.x.id===selectedId)||visible[0]||null;
 $: counts=[['الآلات',rows.length],['تطبع الآن',rows.filter(r=>r.lv.state==='printing'&&!r.lv.preparing).length],['متوقفة مؤقتاً',rows.filter(r=>r.lv.state==='paused').length],['قراءة غير مؤكدة',rows.filter(r=>!['printing','paused','idle'].includes(r.lv.state)).length]];
 function choose(r){if(!fixedSelection)selectedId=r.x.id;dispatch('select',r.x);}
</script>
<section class="em-fleet">
 <div class="row between wrap em-fleet-head"><div><div class="em-eyebrow">LIVE FACTORY · PRINTEXP</div><h2>مراقبة الطباعة المباشرة</h2><p class="muted small">حالة الآلات والملفات والزبائن من القراءات الفعلية</p></div>{#if compact}<a class="btn quiet sm" href="#machines">مركز الآلات</a>{/if}</div>
 {#if !compact}<div class="em-kpis">{#each counts as c}<div class="em-kpi"><span class="muted">{c[0]}</span><b class="num">{c[1]}</b></div>{/each}</div>{/if}
 {#if !fixedSelection}<div class="em-filters row wrap"><div class="seg">{#each [['all','كل الآلات'],['printing','طباعة'],['paused','توقف مؤقت'],['idle','خاملة'],['other','غير مؤكدة']] as f}<button class:on={filter===f[0]} on:click={()=>filter=f[0]}>{f[1]}</button>{/each}</div><input class="grow" bind:value={search} placeholder="آلة، ملف، زبون، طلبية" aria-label="بحث الآلات"/></div>
 <div class="em-machine-list">
 {#each visible as r (r.x.id)}
 <button class="em-machine-row" class:chosen={selected?.x.id===r.x.id} on:click={()=>choose(r)}>
  <div class="em-machine-name"><span class="em-printer"><Icon name="machine" size={30}/></span><div><b>{r.x.name}</b><span class="chip c-{r.lv.c}">{r.lv.t}</span></div></div>
  <div class="em-file"><span class="muted tiny">الملف الحالي</span><b dir="auto">{r.k.active?r.lv.job_name||'اسم الملف غير متاح':'—'}</b><span class="tiny muted">{r.k.client|| (r.k.active?'الزبون غير مرتبط':'—')}{r.k.order!=null?' · MD'+r.k.order:''}</span></div>
  <div class="em-progress"><b class="num">{r.k.progress===null?'—':r.k.progress.toFixed(1)+'%'}</b>{#if r.k.progress!==null}<progress max="100" value={r.k.progress} aria-label="نسبة الطباعة"/>{/if}</div>
  <div class="em-number"><span>المطبوع</span><b>{meter(r.k.printed)}</b></div><div class="em-number"><span>المتبقي</span><b>{meter(r.k.remaining)}</b></div><div class="em-number"><span>الوقت المتبقي</span><b>{eta(r.k.eta)}</b></div>
  <div class="em-operator"><span class="muted tiny">العامل</span><b>{r.x.operator_name||'—'}</b></div>
 </button>
 {:else}<div class="empty">لا توجد آلات مطابقة</div>{/each}
 </div>{/if}
 {#if selected&&showDetail}
 <div class="em-detail card">
  <div class="row between wrap"><div class="row"><span class="em-printer big"><Icon name="machine" size={42}/></span><div><div class="em-eyebrow">CURRENT JOB</div><h2>{selected.x.name}</h2><span class="chip c-{selected.lv.c}">{selected.lv.t}</span></div></div><button class="btn quiet" on:click={()=>dispatch('open',selected.x)}>تفاصيل الآلة</button></div>
  <div class="em-job"><span class="muted">ملف الطباعة الحالي</span><strong dir="auto">{selected.k.active?selected.lv.job_name||'اسم الملف غير متاح':'لا توجد طبعة مباشرة مؤكدة'}</strong><div class="row wrap"><span>الزبون: <b>{selected.k.client||'غير مؤكد'}</b></span><span>الطلبية: <b>{selected.k.order!=null?'MD'+selected.k.order:'—'}</b></span><span>العامل: <b>{selected.x.operator_name||'—'}</b></span></div></div>
  {#if selected.k.progress!==null}<div class="row between"><span>تقدم الطباعة</span><b class="gold num">{selected.k.progress.toFixed(1)}%</b></div><progress class="large" max="100" value={selected.k.progress} aria-label="تقدم الطباعة"/>{/if}
  <div class="em-kpis detail-kpis">{#each [['الطول المطلوب',meter(selected.k.planned)],['المطبوع',meter(selected.k.printed)],['المتبقي',meter(selected.k.remaining)],['الوقت المتبقي (تقديري)',eta(selected.k.eta)],['سرعة الطباعة',selected.k.speed===null?'—':selected.k.speed.toFixed(2)+' م/سـاعة'],['الرولو · رصيد مسجل',selected.x.roll_code?meter(Number(selected.x.roll_remaining)): '—']] as c}<div class="em-kpi"><span class="muted">{c[0]}</span><b>{c[1]}</b></div>{/each}</div>
  <div class="row between wrap tiny muted"><span>المصدر: {selected.lv.source||'—'} · آخر قراءة: {selected.lv.read_at?new Date(selected.lv.read_at).toLocaleTimeString('ar-DZ'):'—'}</span><span>{selected.k.active&&!selected.k.reliable?'قياس غير مؤكد — لا يتم تخمين الأمتار':selected.lv.stale?'بيانات قديمة — ليست قراءة مباشرة':''}</span></div>
 </div>{/if}
</section>
<style>
 .em-fleet{display:grid;gap:12px;margin-bottom:16px}.em-fleet-head{padding:8px 0}.em-eyebrow{font-size:10px;letter-spacing:2px;color:var(--accent2);font-weight:700}.em-machine-list{display:grid;gap:7px}.em-machine-row{display:grid;grid-template-columns:minmax(150px,1.3fr) minmax(150px,1.6fr) minmax(65px,.65fr) repeat(3,minmax(66px,.7fr)) minmax(75px,.8fr);gap:12px;align-items:center;background:linear-gradient(115deg,#0e2220,#101a1a);border:1px solid var(--line2);padding:12px;border-radius:11px;text-align:right;width:100%;min-width:0}.em-machine-row:hover,.em-machine-row.chosen{border-color:var(--accent);background:linear-gradient(115deg,#103627,#111e1c)}.em-machine-name{display:flex;align-items:center;gap:8px;min-width:0}.em-machine-name>div,.em-file,.em-number,.em-operator{display:flex;flex-direction:column;gap:4px;min-width:0}.em-file b,.em-operator b{overflow-wrap:anywhere}.em-machine-name .chip{align-self:flex-start;white-space:normal;font-size:11px}.em-number span{font-size:11px;color:var(--muted)}.em-printer{display:grid;place-items:center;background:#1a3d2d;color:var(--accent2);border:1px solid #28734e;border-radius:10px;width:46px;height:46px;flex-shrink:0}.em-printer.big{width:75px;height:75px}.em-progress{display:grid;gap:6px;color:var(--accent2)}progress{width:100%;height:7px;appearance:none;border:0;border-radius:999px;overflow:hidden;background:#283b37}progress::-webkit-progress-bar{background:#283b37}progress::-webkit-progress-value{background:linear-gradient(90deg,#16a34a,#6ee7a4);border-radius:999px}progress.large{height:13px}.em-detail{display:grid;gap:15px;border-color:#28734e}.em-job{display:grid;gap:7px;border:1px solid #28734e;padding:16px;border-radius:10px;background:linear-gradient(110deg,#0e2820,#12201d)}.em-job strong{font-size:clamp(17px,2.3vw,28px);overflow-wrap:anywhere}.em-job .row{gap:24px}.em-filters input{min-width:150px;max-width:300px}.detail-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}
 @media(max-width:1150px){.em-machine-row{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.em-machine-name,.em-file{grid-column:span 2}.em-operator{grid-column:span 2}}
 @media(max-width:600px){.em-machine-row{grid-template-columns:repeat(2,minmax(0,1fr))}.detail-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>