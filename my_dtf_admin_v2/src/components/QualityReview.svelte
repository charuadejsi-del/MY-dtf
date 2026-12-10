<script>
  import { onDestroy } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { liveTick, modal, openModal } from '../lib/store.js';
  import QualityAssess from './QualityAssess.svelte';
  import RecoveryAction from './RecoveryAction.svelte';
  export let machine = null;
  export let compact = false;
  export let autoPrompt = false;
  let rows = [], error = '', loading = true, refresh = 0, seq = 0, destroyed = false, days = 7;
  let search='',state='attention',page=1;const pageSize=12;
  const prompted = new Set();
  const day = offset => new Date(Date.now() + 3600000 + offset*86400000).toISOString().slice(0,10);
  const active = r => ['ready_to_print','printing'].includes(r.order_status);
  const pending = r => r.accepted_m == null && (['cancelled','failed'].includes(r.outcome) || !!r.recovery_job_id || (r.recovery_candidates||[]).length>0);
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
  $: load(machine,$liveTick,refresh,days);
  $: unresolved=rows.filter(pending);
  $: matches=[...rows].filter(r=>(state==='all'||(state==='attention'&&attention(r))||(state==='reviewed'&&r.accepted_m!=null)||(state==='pending'&&pending(r)))&&[r.job_name,r.machine_name,r.worker_name,r.order_code==null?'':'MD'+r.order_code].some(v=>String(v||'').toLowerCase().includes(search.trim().toLowerCase()))).sort((a,b)=>Number(attention(b))-Number(attention(a)));
  $: pages=Math.max(1,Math.ceil(matches.length/pageSize));
  $: if(page>pages)page=pages;
  $: visible=compact?[...rows].filter(attention).sort((a,b)=>Number(pending(b))-Number(pending(a))).slice(0,8):matches.slice((page-1)*pageSize,page*pageSize);
  onDestroy(()=>{destroyed=true;seq++;});
</script>
<section class="card quality">
  <div class="row between wrap"><div><span class="muted tiny">NEXUS EXPERIENCE X</span><h3>جودة الإنتاج والاسترجاع</h3><p class="muted small">الصالح، الهدر والمتبقي لكل طبعة — دون خصم جديد للمخزون.</p></div><button class="btn quiet" on:click={()=>refresh++}>تحديث</button></div>
  {#if !compact}<div class="row wrap"><button class="btn quiet" class:chosen={days===1} on:click={()=>days=1}>اليوم</button><button class="btn quiet" class:chosen={days===7} on:click={()=>days=7}>7 أيام</button><button class="btn quiet" class:chosen={days===30} on:click={()=>days=30}>30 يوماً</button></div>{/if}
  {#if error}<p class="red small" role="alert">{error}</p>{:else if loading}<p class="muted small">تحميل سجل الجودة…</p>{:else}
    {#if unresolved.length}<p class="notice warn">{unresolved.length} طبعة تنتظر تقييم الجودة ضمن الفترة المعروضة.</p>{/if}
    {#if !compact}<div class="quality-filters"><input bind:value={search} on:input={()=>page=1} placeholder="ابحث بالملف أو الآلة أو العامل أو MD"/><select bind:value={state} on:change={()=>page=1}><option value="attention">تحتاج إجراء</option><option value="pending">تنتظر التقييم</option><option value="reviewed">تم التقييم</option><option value="all">كل السجل</option></select></div><p class="muted small">{matches.length} نتيجة من {rows.length} طبعة في الفترة</p>{/if}
    <div class="quality-grid">{#each visible as r (r.id)}
      <div class="quality-row">
        <div><b>{r.job_name||'ملف الطباعة'}</b><div class="muted small">{r.machine_name||''} · {label(r.outcome)} {r.order_code?'· MD'+r.order_code:''}{r.worker_name?' · '+r.worker_name:''}</div>
          <div class="small">المطبوع: {meters(r.reported_m)} · المطلوب: {meters(r.planned_m)}</div>
          {#if r.accepted_m!=null}<div class="small">صالح: {meters(r.accepted_m)} · هدر: {meters(r.waste_m)} · متبقٍ: {meters(r.remaining_m)}</div><div class="muted tiny">{r.reason}</div>{/if}
          {#if r.recovery_job_id}
            <div class="notice {r.recovery_ready?'':'warn'} small">
              <b>استرجاع الملف: {r.recovery_job}</b><br>
              المستهدف: {meters(r.recovery_target_m)} · الصالح التراكمي: {meters(r.recovery_accepted_m)} · <b>المتبقي: {meters(r.recovery_remaining_m)}</b>
              <br>محاولات تنتظر التقييم: {r.recovery_pending||0}
              {#if active(r)&&r.recovery_remaining_m>0}<br>استكمل الطول المتبقي فقط بنفس اسم الملف، أو اربط الاسم الجديد يدوياً.{/if}
              {#if active(r)&&r.recovery_ready&&!r.recovery_all_ready}<br>هذا الملف مكتمل، لكن يجب إكمال بقية ملفات الطلبية.{/if}
            </div>
          {/if}
          {#if r.needs_review}<div class="muted tiny">توجد مراجعة لقراءة الآلة؛ لا تعتمد التقييم قبل الفحص الفعلي.</div>{/if}
        </div>
        <div class="quality-actions">
          {#if active(r)&&r.recovery_job_id&&r.recovery_target_m==null}<button class="btn quiet sm" on:click={()=>action(r,'target')}>تحديد طول الملف</button>{/if}
          {#if active(r)&&(r.recovery_candidates||[]).length}<button class="btn quiet sm" on:click={()=>action(r,'link')}>ربط بمحاولة سابقة</button>{/if}
          {#if r.accepted_m==null}<button class="btn quiet" on:click={()=>show(r)}>تقييم</button>{:else}<span class="green small">تم التقييم</span>{/if}
          {#if active(r)&&r.recovery_all_ready}<button class="btn ok sm" on:click={()=>action(r,'finish')}>تأكيد اكتمال جميع الملفات</button>{/if}
        </div>
      </div>
    {:else}<p class="muted small">{compact?'لا توجد طبعات ملغاة تنتظر التقييم.':'لا توجد طبعات مطابقة للفلتر.'}</p>{/each}</div>
    {#if !compact&&pages>1}<div class="row between quality-pages"><button class="btn quiet sm" disabled={page===1} on:click={()=>page--}>السابق</button><span>{page} / {pages}</span><button class="btn quiet sm" disabled={page===pages} on:click={()=>page++}>التالي</button></div>{/if}
    {#if !compact&&rows.length===200}<p class="muted small">يعرض السجل أحدث 200 طبعة؛ اختر فترة أقصر للمراجعة.</p>{/if}
  {/if}
</section>
<style>
.quality{margin:12px 0}.quality h3{margin:3px 0}.quality-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--border,#444);overflow-wrap:anywhere}.quality-row>div{min-width:0}.quality-actions{display:flex;flex-direction:column;align-items:stretch;gap:6px;max-width:45%} .chosen{border-color:var(--accent)!important}.quality-filters{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.quality-filters input{flex:1;min-width:170px}.quality-filters select{width:auto;max-width:100%}.quality-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:9px;margin-top:10px}.quality-row{background:#101d16;border:1px solid #35493c;border-radius:10px;padding:12px;align-items:flex-start;flex-direction:column}.quality-row>div{width:100%}.quality-actions{max-width:none;flex-direction:row;flex-wrap:wrap}.quality-pages{margin-top:12px}
</style>
