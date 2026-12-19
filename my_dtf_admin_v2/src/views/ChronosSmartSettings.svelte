<script>
 import {onMount} from 'svelte';
 import {sb,q,errMsg} from '../lib/sb.js';
 import {moneyCents,confirmAction} from '../lib/smartInput.js';
 let data=null,loading=true,busy=false,error='',notice='',normalHours=8,meal='25',factor=1.5,effective='';
 const da=n=>Number(n||0).toLocaleString('fr-DZ',{maximumFractionDigits:2})+' دج';
 const duration=m=>Math.floor(Number(m)/60)+' س '+(Number(m)%60)+' د';
 function fill(v){if(!v)return;normalHours=v.normal_minutes/60;meal=String(v.meal_cents_per_hour/100);factor=v.overtime_percent/100;}
 function accept(v){data=v;const next=v.scheduled?.[0];fill(next||v.active);effective=next?.effective_day||v.active?.effective_day||v.earliest_effective;}
 async function load(){loading=true;error='';try{accept(await q(sb.rpc('chronos_smart_policy_get')));}catch(e){error=errMsg(e);}finally{loading=false;}}
 onMount(load);
 $: normalMinutes=Math.round(Number(normalHours)*60);
 $: mealCents=moneyCents(String(meal));
 $: percent=Math.round(Number(factor)*100);
 $: valid=data&&effective>=data.earliest_effective&&Number.isFinite(Number(normalHours))&&Math.abs(normalMinutes-Number(normalHours)*60)<0.000001&&normalMinutes>=60&&normalMinutes<=1440&&Number.isSafeInteger(mealCents)&&mealCents>=0&&mealCents<=1000000&&Number.isFinite(Number(factor))&&Math.abs(percent-Number(factor)*100)<0.000001&&percent>=100&&percent<=500;
 async function save(){
  if(busy||!valid)return;
  const args={p_effective_day:effective,p_normal_minutes:normalMinutes,p_meal_cents_per_hour:mealCents,p_overtime_percent:percent,p_expected_revision:data.revision};
  busy=true;error='';notice='';
  try{if(!await confirmAction('تطبيق سياسة الأجور العامة على جميع العمال ابتداءً من '+effective+'؟ ستُعاد حسابات الفترات غير المغلقة حتى السياسة التالية، ولن تتغير الكشوف المغلقة.'))return;
   accept(await q(sb.rpc('chronos_smart_policy_save',args)));notice='تم حفظ الإعدادات العامة بنجاح. يبدأ تطبيقها في التاريخ المحدد.';
  }catch(e){error=errMsg(e);}finally{busy=false;}
 }
</script>
<section dir="rtl" class="smart-settings">
 <div class="card smart-head"><div><span class="eyebrow">NEXUS CHRONOS · SMART PAYROLL X</span><h2>إعدادات الأجور العامة</h2><p class="faint small">سياسة واحدة لكل العمال · لا حاجة لتعديل كل عامل</p></div><button class="btn quiet" on:click={load} disabled={loading||busy}>تحديث</button></div>
 {#if error}<div class="card red small" role="alert">{error}</div>{/if}
 {#if notice}<div class="card teal small" role="status">{notice}</div>{/if}
 {#if loading}<div class="spinner"></div>{:else if data}
  {#if data.active}<div class="card"><h3>السياسة الحالية · منذ {data.active.effective_day}</h3><div class="smart-grid">
    <div><small>مدة العمل العادية</small><strong>{duration(data.active.normal_minutes)}</strong></div>
    <div><small>منحة الوجبة بالساعة</small><strong>{da(data.active.meal_cents_per_hour/100)}</strong></div>
    <div><small>معامل الساعات الإضافية</small><strong dir="ltr">× {data.active.overtime_percent/100}</strong></div>
    <div><small>أقصى منحة يومية</small><strong>{da(Math.round(data.active.normal_minutes*data.active.meal_cents_per_hour/60)/100)}</strong></div>
  </div></div>{/if}
  <div class="card"><h3>تعديل الإعدادات لجميع العمال</h3>
   <div class="smart-form">
    <label>مدة العمل العادية يومياً (ساعة)<input type="number" min="1" max="24" step="0.25" bind:value={normalHours} disabled={busy}/></label>
    <label>منحة الوجبة لكل ساعة عادية (دج)<input type="text" inputmode="decimal" bind:value={meal} disabled={busy}/></label>
    <label>معامل الساعات الإضافية (×)<input type="number" min="1" max="5" step="0.01" bind:value={factor} disabled={busy}/></label>
    <label>تاريخ بدء التطبيق<input type="date" min={data.earliest_effective} bind:value={effective} disabled={busy}/></label>
   </div>
   {#if valid}<div class="smart-grid"><div><small>أقصى منحة يومية</small><strong>{da(Math.round(normalMinutes*mealCents/60)/100)}</strong></div><div><small>زيادة الساعات الإضافية</small><strong>{percent-100}%</strong></div></div>{/if}
   <p class="faint small">يمكن اختيار تاريخ سابق ابتداءً من 1 ديسمبر 2026. تسري السياسة حتى تاريخ السياسة التالية إن وجدت، وتُعاد حسابات الفترات غير المغلقة تلقائياً. سعر الساعة الأساسي والكشوف المغلقة محفوظان. لا منحة وجبة بعد الساعات العادية.</p>
   <button class="btn ok" disabled={busy||!valid} on:click={save}>{busy?'جارٍ الحفظ…':'حفظ الإعدادات العامة'}</button>
  </div>
  {#if data.scheduled?.length}<div class="card"><h3>السياسات المجدولة</h3>{#each data.scheduled as v (v.id)}<div class="row between smart-history"><span>{v.effective_day} · {duration(v.normal_minutes)} · {da(v.meal_cents_per_hour/100)} /س · ×{v.overtime_percent/100}</span><button class="btn quiet" disabled={busy} on:click={()=>{fill(v);effective=v.effective_day;}}>تعديل</button></div>{/each}</div>{/if}
  <div class="card"><h3>سجل الإعدادات</h3>{#each data.history||[] as v (v.id)}<div class="smart-history"><b>{v.effective_day}</b>{#if v.superseded_at} <span class="faint">· تاريخ سابق مصحح</span>{/if} · {duration(v.normal_minutes)} · {da(v.meal_cents_per_hour/100)} /س · ×{v.overtime_percent/100}</div>{/each}</div>
 {:else}<div class="card"><p>تعذر تحميل إعدادات الأجور.</p><button class="btn quiet" on:click={load}>إعادة المحاولة</button></div>{/if}
</section>
<style>
 .smart-settings{display:grid;gap:12px}.smart-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.smart-head h2{margin:5px 0}.eyebrow{font-size:.75rem;font-weight:800;color:var(--accent3);letter-spacing:.06em}
 .smart-grid,.smart-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}.smart-grid>div{padding:14px;border:1px solid var(--line2);border-radius:12px;background:var(--card2);display:grid;gap:6px}.smart-grid small{color:var(--muted)}.smart-grid strong{font-size:1.4rem;color:var(--accent3)}
 .smart-form label{display:grid;gap:7px;min-width:0}.smart-form input{min-width:0;width:100%}.smart-history{padding:10px 0;border-bottom:1px solid var(--line2);flex-wrap:wrap;gap:8px}.smart-history:last-child{border:0}
 @media(max-width:500px){.smart-form{grid-template-columns:1fr}.smart-grid strong{font-size:1.1rem}}
</style>
