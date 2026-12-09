<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {liveTick,staffName,me} from '../lib/store.js';
 import {dt,m} from '../lib/fmt.js';
 let rows=[],days=7,error='',loading=true,seq=0;
 async function load(tick,n){const s=++seq;loading=true;try{const r=await rpc('dtf_switch_production',{p_days:n});if(s===seq){rows=r||[];error=''}}catch(e){if(s===seq)error=errMsg(e)}finally{if(s===seq)loading=false}}
 $:load($liveTick,days);
 $:segments=rows.flatMap(r=>(r.allocation?.segments||[]).map(s=>({...s,run:r.id})));
 $:workers=[...new Set(segments.map(s=>s.worker_id))];
 const label=id=>id?staffName(id):'دون عامل مباشر';
 const time=s=>s==null?'—':Math.floor(Number(s)/3600)+'س '+Math.floor(Number(s)%3600/60)+'د';
 const sum=(items,k)=>items.reduce((a,x)=>a+Number(x[k]||0),0);
</script>
<section class="card">
 <div class="row between wrap"><div><span class="gold tiny">NEXUS LIVE HANDOVER X</span><h3>الإنتاج المشترك بين العمال</h3></div><div class="seg">{#each [1,7,30] as n}<button class:on={days===n} on:click={()=>days=n}>{n===1?'اليوم':n+' أيام'}</button>{/each}</div></div>
 <p class="muted small">الأمتار المقروءة عند انتقال المسؤولية؛ لا تُخصم من المخزون مرة أخرى. البيانات غير المؤكدة لا توزّع تقديرياً.</p>
 {#if error}<p class="notice red">{error}</p>{:else if loading&&!rows.length}<div class="spinner"></div>{:else}
 <div class="grid g3">{#each workers as id}{@const ss=segments.filter(s=>s.worker_id===id)}<div class="tile"><b>{label(id)}</b><h3 class="gold">{m(sum(ss,'meters'),3)}</h3><span class="small">الصالح المعتمد: {m(sum(ss,'accepted_m'),3)} · الهدر: {m(sum(ss,'waste_m'),3)}</span><span class="tiny muted">وقت مقروء: {time(sum(ss,'active_seconds'))}{ss.some(s=>s.active_seconds==null)?' + فترات غير محددة':''}</span></div>{/each}</div>
 {#each rows as r (r.id)}<div class="tile handover-run"><div class="row between"><b>{r.order_code?'MD'+r.order_code+' · ':''}{r.job_name||'ملف'}</b><span class="small muted">{r.machine_name}</span></div><span class="small muted">{dt(r.started_at)} → {dt(r.ended_at)} · {r.outcome}</span>
 {#if r.allocation.review}<p class="notice warn">نقطة انتقال أو قراءة غير مؤكدة — تحتاج مراجعة المدير. لم تُنسب الأمتار إلى أي عامل.</p>
 {:else}{#each r.allocation.segments||[] as s}<div class="row between wrap"><b>{label(s.worker_id)}</b><span>{m(s.from_m,3)} → {m(s.to_m,3)}</span><strong class="gold">{m(s.meters,3)}</strong><span class="small muted">{time(s.active_seconds)}</span></div>{/each}
 {#if r.allocation.quality_review}<p class="notice warn small">جودة جزئية — لا يمكن توزيع الصالح والهدر على العمال دون تحديد الأجزاء.</p>{:else if r.allocation.quality_pending}<p class="muted small">تقييم الجودة قيد الانتظار.</p>{/if}
 {#if Number(r.allocation.credit_difference_m)>0}<p class="muted tiny">فرق اعتماد نهاية الملف: {m(r.allocation.credit_difference_m,3)} — ليس إنتاجاً مقروءاً للعامل.</p>{/if}
 {/if}</div>{:else}<p class="muted">تظهر الطبعات الجديدة بعد توثيق الحاسوب وتسجيل انتقالات العمال.</p>{/each}
 {/if}
</section>
<style>.handover-run{margin-top:12px;display:flex;flex-direction:column;gap:8px;overflow-wrap:anywhere}</style>