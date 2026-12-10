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
 let onlyReview=false,closed={};
 $:total=sum(segments,'meters');
 $:reviewCount=rows.filter(r=>r.allocation?.review).length;
 $:shown=onlyReview?rows.filter(r=>r.allocation?.review):rows;
 $:groups=Object.entries(shown.reduce((g,r)=>{const k=r.machine_name||'آلة غير محددة';(g[k]=g[k]||[]).push(r);return g},{}));
 const runMeters=r=>sum(r.allocation?.segments||[],'meters');
</script>
<section class="card">
 <div class="row between wrap"><div><span class="gold tiny">NEXUS LIVE HANDOVER X</span><h3>الإنتاج المشترك بين العمال</h3></div><div class="seg">{#each [1,7,30] as n}<button class:on={days===n} on:click={()=>days=n}>{n===1?'اليوم':n+' أيام'}</button>{/each}</div></div>
 <p class="muted small">الأمتار المقروءة عند انتقال المسؤولية؛ لا تُخصم من المخزون مرة أخرى. البيانات غير المؤكدة لا توزّع تقديرياً.</p>
 {#if error}<p class="notice red">{error}</p>{:else if loading&&!rows.length}<div class="spinner"></div>{:else}
 <div class="sp-summary">
  <div class="sp-stat"><strong>{m(total,2)}</strong><span>الأمتار المقروءة</span></div>
  <button class="sp-stat" class:warn={reviewCount>0} class:on={onlyReview} on:click={()=>onlyReview=!onlyReview} disabled={!reviewCount&&!onlyReview}><strong>{reviewCount}</strong><span>{onlyReview?'عرض الكل':'تحتاج مراجعة المدير'}</span></button>
 </div>
 {#if workers.length}<div class="grid g3">{#each workers as id}{@const ss=segments.filter(s=>s.worker_id===id)}<div class="tile"><b>{label(id)}</b><h3 class="gold">{m(sum(ss,'meters'),3)}</h3><span class="small">الصالح المعتمد: {m(sum(ss,'accepted_m'),3)} · الهدر: {m(sum(ss,'waste_m'),3)}</span><span class="tiny muted">وقت مقروء: {time(sum(ss,'active_seconds'))}{ss.some(s=>s.active_seconds==null)?' + فترات غير محددة':''}</span></div>{/each}</div>{/if}
 {#each groups as [name,list] (name)}
  <div class="sp-group">
   <button class="sp-ghead" aria-expanded={!closed[name]} on:click={()=>closed={...closed,[name]:!closed[name]}}><b>{name}</b><span class="muted small">{list.length} طبعة{list.some(r=>r.allocation?.review)?' · '+list.filter(r=>r.allocation?.review).length+' مراجعة':''}</span><span class="sp-caret" class:shut={closed[name]} aria-hidden="true">▾</span></button>
   {#if !closed[name]}{#each list as r (r.id)}<div class="sp-run">
    <div class="sp-line"><b class="sp-file" dir="ltr" title={r.job_name||''}>{r.order_code?'MD'+r.order_code+' · ':''}{r.job_name||'ملف'}</b>{#if r.allocation.review}<span class="chip c-orange">مراجعة</span>{:else}<strong class="gold">{m(runMeters(r),2)}</strong>{/if}</div>
    <span class="tiny muted">{dt(r.started_at)} → {dt(r.ended_at)} · {r.outcome}</span>
    {#if r.allocation.review}<span class="tiny muted">نقطة انتقال أو قراءة غير مؤكدة — لم تُنسب الأمتار إلى أي عامل.</span>
    {:else}{#each r.allocation.segments||[] as s}<div class="sp-seg"><span class="chip {s.worker_id?'c-green':'c-gray'}">{label(s.worker_id)}</span><span class="small">{m(s.from_m,2)} → {m(s.to_m,2)}</span><b>{m(s.meters,2)}</b><span class="tiny muted">{time(s.active_seconds)}</span></div>{/each}
    {#if r.allocation.quality_review}<span class="chip c-orange sp-wrap">جودة جزئية — لا يمكن توزيع الصالح والهدر دون تحديد الأجزاء</span>{:else if r.allocation.quality_pending}<span class="tiny muted">تقييم الجودة قيد الانتظار.</span>{/if}
    {#if Number(r.allocation.credit_difference_m)>0}<span class="tiny muted">فرق اعتماد نهاية الملف: {m(r.allocation.credit_difference_m,3)} — ليس إنتاجاً مقروءاً للعامل.</span>{/if}
    {/if}
   </div>{/each}{/if}
  </div>
 {:else}<p class="muted">{onlyReview?'لا توجد طبعات تحتاج مراجعة.':'تظهر الطبعات الجديدة بعد توثيق الحاسوب وتسجيل انتقالات العمال.'}</p>{/each}
 {/if}
</section>
<style>
.sp-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}
.sp-stat{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:12px 14px;border-radius:14px;background:var(--card2);border:1px solid var(--line2);color:var(--muted);font:inherit;text-align:start}
.sp-stat strong{font-size:26px;line-height:1.1;color:var(--text)}
.sp-stat.warn{background:#FB923C14;border-color:#FB923C55;color:#F3C9A3;cursor:pointer}.sp-stat.warn strong{color:var(--orange)}.sp-stat.on{outline:2px solid var(--orange)}
.sp-group{margin-top:12px;border:1px solid var(--line2);border-radius:14px;background:var(--card2);overflow:hidden}
.sp-ghead{width:100%;display:flex;align-items:center;gap:10px;padding:12px 14px;background:transparent;border:0;border-bottom:1px solid var(--line2);color:var(--text);font:inherit;cursor:pointer;text-align:start}
.sp-ghead b{flex:1}.sp-caret{transition:transform .2s}.sp-caret.shut{transform:rotate(90deg)}
.sp-run{display:flex;flex-direction:column;gap:6px;padding:11px 14px;border-top:1px solid var(--line)}
.sp-run:first-of-type{border-top:0}
.sp-line{display:flex;align-items:center;gap:10px}.sp-file{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right;unicode-bidi:isolate}
.sp-seg{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sp-seg b{margin-inline-start:auto}
.sp-wrap{white-space:normal}
</style>
