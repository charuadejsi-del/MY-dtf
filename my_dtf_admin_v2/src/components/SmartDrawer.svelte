<script>
 import {onMount} from 'svelte';
 import {rpc,errMsg} from '../lib/sb.js';
 import {drawerBridge,drawerAuth,openSmartDrawer} from '../lib/smartDrawer.js';
 import {me} from '../lib/store.js';
 import {da} from '../lib/nexusPayroll.js';
 export let control=false;
 let local=null,ports=[],rules=null,history=[],busy=false,msg='',reason='',purpose='manual';
 const names={enabled:'تفعيل النظام',payment:'بعد الدفع النقدي',expense:'بعد الحركات النقدية',refund:'تصحيح / استرجاع نقدي',open:'عند فتح جلسة الصندوق',close:'عند إغلاق الجلسة',manual:'السماح بالفتح اليدوي مع السبب'};
 const kinds={payment:'دفع',expense:'حركة نقدية',refund:'استرجاع / تصحيح',open:'فتح الصندوق',close:'إغلاق الصندوق',manual:'يدوي',test:'اختبار'};
 const states={sent:'أُرسل الأمر',failed:'تعذر الإرسال',reserved:'النتيجة غير مؤكدة'};
 async function load(){busy=true;msg='';try{if(control){const r=await rpc('dtf_drawer_settings');rules=r.rules;history=await rpc('dtf_drawer_history',{p_limit:100});}if(drawerBridge()){local=await drawerBridge().status();if(control)ports=await drawerBridge().ports();}}catch(e){msg=errMsg(e);}finally{busy=false;}}
 onMount(load);
 async function saveRules(){busy=true;msg='';try{rules=await rpc('dtf_drawer_set_rules',{p_rules:rules});msg='تم حفظ القواعد';}catch(e){msg=errMsg(e);}finally{busy=false;}}
 async function saveLocal(){busy=true;msg='';try{local=await drawerBridge().configure(await drawerAuth(),local);msg='تم حفظ إعداد هذا الحاسوب';}catch(e){msg='تحقق من توصيل Prolific واختيار منفذ صحيح.';}finally{busy=false;}}
 async function trigger(test=false){if(busy||(!test&&!reason.trim()))return;busy=true;try{const r=await openSmartDrawer(test?'test':purpose,null,test?'اختبار المدير':reason,true);msg=(states[r.state]||'لم يُرسل الأمر')+(r.detail&&r.state!=='sent'?' — '+r.detail:'');if(r.state==='sent')reason='';if(control)history=await rpc('dtf_drawer_history',{p_limit:100});}catch(e){msg=errMsg(e);}finally{busy=false;}}
</script>
<div class="card smart-drawer" dir="rtl">
 <div class="row between wrap"><div><h3>NEXUS SMART DRAWER</h3><p class="muted small">درج النقود الذكي · iDIPOS TC-E1</p></div><button class="btn quiet sm" on:click={load} disabled={busy}>تحديث</button></div>
 {#if drawerBridge()&&local}
  <p>منفذ <b dir="ltr">{local.port}</b> · {local.enabled?'مفعّل على هذا الحاسوب':'غير مفعّل على هذا الحاسوب'}</p>
  {#if control&&$me?.role==='admin'}
   <p class={ports.some(p=>p.port===local.port)?'green':'red'}>{ports.some(p=>p.port===local.port)?'تم التعرف على محوّل Prolific في Windows':'لم يتم التعرف على المحوّل في Windows. تحقق من التوصيل ثم اضغط تحديث.'}</p>
   <label>منفذ Prolific</label><select bind:value={local.port}><option value={local.port}>{local.port} ({ports.some(p=>p.port===local.port)?'متصل':'غير مكتشف'})</option>{#each ports.filter(p=>p.port!==local.port) as p}<option value={p.port}>{p.name}</option>{/each}</select>
   <label><input type="checkbox" bind:checked={local.enabled}/> تفعيل الدرج على هذا الحاسوب</label>
   <div class="row wrap"><button class="btn ok" disabled={busy} on:click={saveLocal}>حفظ إعداد الجهاز</button><button class="btn quiet" disabled={busy} on:click={()=>trigger(true)}>اختبار المنفذ المحفوظ</button></div>
   <p class="muted small">9600 baud · 8N1 · احفظ المنفذ قبل الاختبار. لا تغيّر إعداد الطابعة.</p>
  {/if}
  {#if local.enabled}
   <label>سبب فتح الدرج (إجباري)</label>
   {#if $me?.role==='admin'}<select bind:value={purpose}><option value="manual">فتح يدوي / جرد</option><option value="refund">فتح للاسترجاع (لا يسجل استرجاعاً مالياً)</option></select>{/if}
   <input maxlength="500" bind:value={reason} placeholder="صرف نقدي، جرد، أو سبب آخر"/>
   <button class="btn ok" disabled={busy||!reason.trim()} on:click={()=>trigger()}>فتح درج النقود</button>
  {/if}
 {:else}<p class="muted small">فتح الدرج وإعداد المنفذ متاحان من برنامج Windows في الكونتوار فقط.</p>{/if}
 {#if msg}<p role="status">{msg}</p>{/if}
 {#if control&&rules}
  <h3>قواعد الفتح</h3>
  {#each Object.entries(names) as [key,label]}<label class="row"><input type="checkbox" bind:checked={rules[key]}/> {label}</label>{/each}
  <button class="btn ok" disabled={busy} on:click={saveRules}>حفظ قواعد الفتح</button>
  <h3>آخر 100 أمر فتح</h3>
  <p class="muted small">إرسال الأمر لا يثبت أن الدرج فُتح فعلياً. لا يؤثر هذا السجل على الرصيد.</p>
  {#each history as h (h.id)}<div class="tile"><div class="row between"><b>{h.actor_name} · {kinds[h.kind]||h.kind}</b><span>{states[h.state]||h.state}</span></div><p>{h.reason} · {h.port}{h.amount!=null?' · '+da(h.amount):''}</p>{#if h.detail&&h.state==='failed'}<p class="red small" dir="ltr">{h.detail}</p>{/if}<small>{new Date(h.at).toLocaleString('fr-DZ',{timeZone:'Africa/Algiers'})}</small></div>{:else}<p class="muted">لا توجد عمليات مسجلة.</p>{/each}
 {/if}
</div>
<style>.smart-drawer{display:grid;gap:10px}.smart-drawer label{margin-top:5px}</style>
