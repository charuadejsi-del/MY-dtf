<script>
  import { onDestroy } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { liveTick, modal, openModal } from '../lib/store.js';
  import QualityAssess from './QualityAssess.svelte';
  export let machine = null;
  export let compact = false;
  export let autoPrompt = false;
  let rows = [], error = '', loading = true, refresh = 0, seq = 0, destroyed = false, days = 7;
  const prompted = new Set();
  const day = offset => new Date(Date.now() + 3600000 + offset*86400000).toISOString().slice(0,10);
  const pending = r => r.accepted_m == null && ['cancelled','failed'].includes(r.outcome);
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
  $: visible=compact?unresolved.slice(0,5):[...rows].sort((a,b)=>Number(pending(b))-Number(pending(a)));
  onDestroy(()=>{destroyed=true;seq++;});
</script>
<section class="card quality">
  <div class="row between wrap"><div><span class="muted tiny">NEXUS EXPERIENCE X</span><h3>جودة الإنتاج والاسترجاع</h3><p class="muted small">الصالح، الهدر والمتبقي لكل طبعة — دون خصم جديد للمخزون.</p></div><button class="btn quiet" on:click={()=>refresh++}>تحديث</button></div>
  {#if !compact}<div class="row wrap"><button class="btn quiet" class:chosen={days===1} on:click={()=>days=1}>اليوم</button><button class="btn quiet" class:chosen={days===7} on:click={()=>days=7}>7 أيام</button><button class="btn quiet" class:chosen={days===30} on:click={()=>days=30}>30 يوماً</button></div>{/if}
  {#if error}<p class="red small" role="alert">{error}</p>{:else if loading}<p class="muted small">تحميل سجل الجودة…</p>{:else}
    {#if unresolved.length}<p class="notice warn">{unresolved.length} طبعة ملغاة أو فاشلة تنتظر تقييم الجودة ضمن الفترة المعروضة.</p>{/if}
    {#each visible as r (r.id)}
      <div class="quality-row">
        <div><b>{r.job_name||'ملف الطباعة'}</b><div class="muted small">{r.machine_name||''} · {label(r.outcome)} {r.order_code?'· MD'+r.order_code:''}{r.worker_name?' · '+r.worker_name:''}</div>
          <div class="small">المطبوع: {meters(r.reported_m)} · المطلوب: {meters(r.planned_m)}</div>
          {#if r.accepted_m!=null}<div class="small">صالح: {meters(r.accepted_m)} · هدر: {meters(r.waste_m)} · متبقٍ: {meters(r.remaining_m)}</div><div class="muted tiny">{r.reason}</div>{/if}
          {#if r.needs_review}<div class="muted tiny">توجد مراجعة لقراءة الآلة؛ لا تعتمد التقييم قبل الفحص الفعلي.</div>{/if}
        </div>
        {#if r.accepted_m==null}<button class="btn quiet" on:click={()=>show(r)}>تقييم</button>{:else}<span class="green small">تم التقييم</span>{/if}
      </div>
    {:else}<p class="muted small">{compact?'لا توجد طبعات ملغاة تنتظر التقييم.':'لا توجد طبعات في هذه الفترة.'}</p>{/each}
    {#if !compact&&rows.length===200}<p class="muted small">يعرض السجل أحدث 200 طبعة؛ اختر فترة أقصر للمراجعة.</p>{/if}
  {/if}
</section>
<style>
.quality{margin:12px 0}.quality h3{margin:3px 0}.quality-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--border,#444);overflow-wrap:anywhere}.quality-row>div{min-width:0}.chosen{border-color:var(--accent)!important}
</style>
