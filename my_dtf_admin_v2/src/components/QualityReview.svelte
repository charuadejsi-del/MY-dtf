<script>
  import { onDestroy } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { productionTick, modal, openModal } from '../lib/store.js';
  import QualityAssess from './QualityAssess.svelte';
  import RecoveryAction from './RecoveryAction.svelte';
  export let machine = null;
  export let compact = false;
  export let autoPrompt = false;
  export let hideEmpty = false;   // poste d'impression : rien à l'écran quand rien n'attend
  export let pendingCount = 0;
  let rows = [], error = '', loading = true, refresh = 0, seq = 0, destroyed = false, days = 7;
  let search='',state='pending',page=1;const pageSize=12;
  const prompted = new Set();
  const day = offset => new Date(Date.now() + 3600000 + offset*86400000).toISOString().slice(0,10);
  const active = r => ['ready_to_print','printing'].includes(r.order_status);
  const pending = r => r.requires_quality_assessment ?? (r.accepted_m == null && !r.needs_review && ['cancelled','failed'].includes(r.outcome) && Number(r.reported_m)>=2);
  const actionable = r => active(r) && (!!r.recovery_job_id || (r.recovery_candidates||[]).length>0);
  const attention = r => pending(r) || actionable(r);
  function action(r,kind){openModal(RecoveryAction,{run:r,kind,onDone:()=>{refresh++;}});}
  const meters = v => v == null ? '—' : Number(v).toFixed(3)+' م';
  const label = v => ({completed:'مكتملة',cancelled:'ملغاة',failed:'فاشلة'}[v]||v);
  function show(r) { openModal(QualityAssess,{run:r,onDone:()=>{refresh++;}}); }
  function wasPrompted(id) { try{return prompted.has(id)||sessionStorage.getItem('quality-prompt:'+id)==='1';}catch(_){return prompted.has(id);} }
  function mark(id) { prompted.add(id);try{sessionStorage.setItem('quality-prompt:'+id,'1');}catch(_){} }
  async function load(mid, tick, version, period) {
    const current=++seq;
    try{
      const data=await rpc('dtf_quality_runs',{p_from:day(1-period),p_to:day(0),p_machine:mid||null});
      if(destroyed||current!==seq)return;
      rows=Array.isArray(data)?data:[]; error='';
      if(autoPrompt && mid && !$modal){
        const recent=rows.find(r=>pending(r)&&!wasPrompted(r.id)&&Date.now()-Date.parse(r.created_at)>=0&&Date.now()-Date.parse(r.created_at)<600000);
        if(recent){mark(recent.id);show(recent);}
      }
    }catch(e){if(!destroyed&&current===seq)error=errMsg(e);}
    finally{if(!destroyed&&current===seq)loading=false;}
  }
  $: load(machine,$productionTick,refresh,days);
  $: unresolved=rows.filter(pending);
  $: pendingCount=unresolved.length;
  $: matches=[...rows].filter(r=>(state==='all'||(state==='attention'&&attention(r))||(state==='reviewed'&&r.accepted_m!=null)||(state==='pending'&&pending(r)))&&[r.job_name,r.machine_name,r.worker_name,r.order_code==null?'':'MD'+r.order_code].some(v=>String(v||'').toLowerCase().includes(search.trim().toLowerCase()))).sort((a,b)=>Number(attention(b))-Number(attention(a)));
  $: pages=Math.max(1,Math.ceil(matches.length/pageSize));
  $: if(page>pages)page=pages;
  $: visible=compact?[...rows].filter(attention).sort((a,b)=>Number(pending(b))-Number(pending(a))).slice(0,8):matches.slice((page-1)*pageSize,page*pageSize);
  onDestroy(()=>{destroyed=true;seq++;});
</script>
{#if !hideEmpty||error||visible.length}<section class="card quality">
  <div class="row between wrap"><div><span class="muted tiny">NEXUS EXPERIENCE X</span><h3>جودة الإنتاج والاسترجاع</h3><p class="muted small">الصالح، الهدر والمتبقي لكل طبعة — دون خصم جديد للمخزون.</p></div><button class="btn quiet" on:click={()=>refresh++}>تحديث</button></div>
  {#if !compact}<div class="seg q-period">{#each [[1,'اليوم'],[7,'7 أيام'],[30,'30 يوماً']] as [n,t]}<button class:on={days===n} on:click={()=>days=n}>{t}</button>{/each}</div>{/if}
  {#if error}<p class="red small" role="alert">{error}</p>{:else if loading}<p class="muted small">تحميل سجل الجودة…</p>{:else}
    <div class="q-summary">
      <button class="q-stat" class:warn={unresolved.length>0} on:click={()=>{state='pending';page=1}} disabled={compact}><strong>{unresolved.length}</strong><span>تقييم مطلوب</span></button>
      <button class="q-stat" class:sel={state==='all'} on:click={()=>{state='all';page=1}} disabled={compact}><strong>{rows.length}</strong><span>كل السجل</span></button>
    </div>
    {#if !compact}<div class="quality-filters"><input bind:value={search} on:input={()=>page=1} placeholder="ابحث بالملف أو الآلة أو العامل أو MD"/><select bind:value={state} on:change={()=>page=1}><option value="attention">تحتاج إجراء</option><option value="pending">تنتظر التقييم</option><option value="reviewed">تم التقييم</option><option value="all">كل السجل</option></select></div><p class="muted small">{matches.length} نتيجة من {rows.length} طبعة في الفترة</p>{/if}
    <div class="quality-grid">{#each visible as r (r.id)}
      <article class="q-card">
        <header class="q-head">
          <div class="q-title"><b class="q-file" dir="ltr" title={r.job_name||''}>{r.job_name||'ملف الطباعة'}</b><span class="muted small">{r.machine_name||''}{r.order_code?' · MD'+r.order_code:''}{r.worker_name?' · '+r.worker_name:''}</span></div>
          <span class="chip {r.outcome==='completed'?'c-green':['cancelled','failed'].includes(r.outcome)?'c-red':'c-gray'}">{label(r.outcome)}</span>
        </header>
        <div class="q-metrics">
          <div><span>المطبوع</span><b>{meters(r.reported_m)}</b></div>
          <div><span>المطلوب</span><b>{meters(r.planned_m)}</b></div>
          <div><span>المتبقي</span><b>{r.planned_m!=null&&r.reported_m!=null?meters(Math.max(0,r.planned_m-r.reported_m)):'—'}</b></div>
        </div>
        {#if r.accepted_m!=null}<div class="q-metrics q-done">
          <div><span>صالح</span><b class="green">{meters(r.accepted_m)}</b></div>
          <div><span>هدر</span><b class="red">{meters(r.waste_m)}</b></div>
          <div><span>متبقٍ</span><b>{meters(r.remaining_m)}</b></div>
        </div>{#if r.reason}<div class="muted tiny">{r.reason}</div>{/if}{/if}
        {#if r.recovery_job_id}
          <div class="q-recovery" class:warn={!r.recovery_ready}>
            <div class="row between"><span class="small">استرجاع الملف</span>{#if r.recovery_pending}<span class="chip c-orange">{r.recovery_pending} تنتظر التقييم</span>{/if}</div>
            <b class="q-file small" dir="ltr" title={r.recovery_job||''}>{r.recovery_job}</b>
            {#if r.recovery_target_m>0}{@const pct=Math.min(100,Math.max(0,Math.round(100*(r.recovery_accepted_m||0)/r.recovery_target_m)))}
              <div class="row between tiny muted"><span>صالح {meters(r.recovery_accepted_m)} من {meters(r.recovery_target_m)}</span><span>{pct}%</span></div>
              <div class="q-bar"><i style="width:{pct}%"></i></div>
            {/if}
            <div class="small"><b>المتبقي: {meters(r.recovery_remaining_m)}</b></div>
            {#if active(r)&&r.recovery_remaining_m>0}<div class="tiny muted">استكمل الطول المتبقي فقط بنفس اسم الملف، أو اربط الاسم الجديد يدوياً.</div>{/if}
            {#if active(r)&&r.recovery_ready&&!r.recovery_all_ready}<div class="tiny muted">هذا الملف مكتمل، لكن يجب إكمال بقية ملفات الطلبية.</div>{/if}
          </div>
        {/if}
        {#if r.needs_review}<span class="chip c-orange q-review">قراءة تحتاج مراجعة — افحص فعلياً قبل التقييم</span>{/if}
        <div class="quality-actions">
          {#if pending(r)}<button class="btn ok" on:click={()=>show(r)}>تقييم سريع</button>{:else if r.accepted_m!=null}<span class="chip c-green">{r.automatic_quality?'تلقائي':'تم التقييم'}</span>{/if}
          {#if active(r)&&r.recovery_job_id&&r.recovery_target_m==null}<button class="btn quiet sm" on:click={()=>action(r,'target')}>تحديد طول الملف</button>{/if}
          {#if active(r)&&(r.recovery_candidates||[]).length}<button class="btn quiet sm" on:click={()=>action(r,'link')}>ربط بمحاولة سابقة</button>{/if}
          {#if active(r)&&r.recovery_all_ready}<button class="btn ok sm" on:click={()=>action(r,'finish')}>تأكيد اكتمال جميع الملفات</button>{/if}
        </div>
      </article>
    {:else}<p class="muted small">{compact?'لا توجد طبعات ملغاة تنتظر التقييم.':'لا توجد طبعات مطابقة للفلتر.'}</p>{/each}</div>
    {#if !compact&&pages>1}<div class="row between quality-pages"><button class="btn quiet sm" disabled={page===1} on:click={()=>page--}>السابق</button><span>{page} / {pages}</span><button class="btn quiet sm" disabled={page===pages} on:click={()=>page++}>التالي</button></div>{/if}
    {#if !compact&&rows.length===200}<p class="muted small">يعرض السجل أحدث 200 طبعة؛ اختر فترة أقصر للمراجعة.</p>{/if}
  {/if}
</section>{/if}
<style>
.quality{margin:12px 0}.quality h3{margin:3px 0}
.q-period{margin:10px 0 4px}
.q-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}
.q-stat{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:12px 14px;border-radius:14px;background:var(--card2);border:1px solid var(--line2);color:var(--muted);font:inherit;text-align:start}
.q-stat strong{font-size:28px;line-height:1.1;color:var(--text)}
.q-stat.sel{outline:2px solid var(--accent2)}
.q-stat.warn{background:#FB923C14;border-color:#FB923C55;color:#F3C9A3;cursor:pointer}.q-stat.warn strong{color:var(--orange)}
.quality-filters{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.quality-filters input{flex:1;min-width:170px}.quality-filters select{width:auto;max-width:100%}
.quality-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:10px;margin-top:10px}
.q-card{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;background:var(--card2);border:1px solid var(--line2);min-width:0}
.q-head{display:flex;align-items:flex-start;gap:10px}.q-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.q-file{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right;unicode-bidi:isolate}
.q-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.q-metrics>div{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px;border-radius:10px;background:var(--bg2)}
.q-metrics span{font-size:11.5px;color:var(--muted)}.q-metrics b{font-size:14.5px}
.q-recovery{display:flex;flex-direction:column;gap:5px;padding:10px 12px;border-radius:10px;background:var(--bg2);border:1px solid var(--line2)}
.q-recovery.warn{border-color:#FB923C44}
.q-bar{height:7px;border-radius:4px;background:var(--card);overflow:hidden}.q-bar i{display:block;height:100%;background:var(--accent2);border-radius:4px}
.q-review{white-space:normal;align-self:flex-start}
.quality-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.quality-actions .btn.ok{flex:1}
.quality-pages{margin-top:12px}
</style>
