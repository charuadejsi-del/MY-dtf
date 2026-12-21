<script>
 import {onMount,onDestroy} from 'svelte';
 import {rpc,errMsg} from '../lib/sb.js';
 import {materials} from '../lib/purchaseCatalog.js';
 import {da,dt} from '../lib/fmt.js';
 import {productionTick, liveTick,toast,openModal} from '../lib/store.js';
 import PurchaseOptions from '../views/PurchaseOptions.svelte';
 export let service='';
 let data=null,error='',loading=false,busy=false,selected='',machine='',quantity='',note='',request=null,history=false,alive=true,last=0;
 const meta=id=>materials.find(x=>x.id===id);
 const fmt=v=>Number(v||0).toLocaleString('fr-FR',{maximumFractionDigits:3});
 $: items=(data?.items||[]).filter(i=>!service||meta(i.material)?.service===service);
 $: issues=(data?.issues||[]).filter(i=>!service||meta(i.material)?.service===service);
 $: current=data?.items?.find(i=>i.material===selected);
 $: choices=data?.machines?.filter(m=>m.service_id===meta(selected)?.service)||[];
 $: if(machine&&!choices.some(m=>m.id===machine))machine='';
 $: valid=!!current&&!!machine&&choices.some(m=>m.id===machine)&&Number(quantity)>0&&Number(quantity)<=Number(current.quantity)&&note.trim().length>0;
 async function load(force=false){
  if(!alive||loading||(!force&&(document.hidden||Date.now()-last<3000)))return;
  loading=true;last=Date.now();
  try{const d=await rpc('dtf_material_reserve_board');if(alive){data=d;error='';}}
  catch(e){if(alive)error=errMsg(e);}finally{loading=false}
 }
 function begin(i){selected=i.material;machine='';quantity='';note='';request=null;}
 async function issue(){
  if(busy||!valid)return;
  const args={p_material:selected,p_machine:machine,p_quantity:+quantity,p_note:note.trim()};
  const key=JSON.stringify(args);if(!request||request.key!==key)request={key,id:crypto.randomUUID()};
  busy=true;error='';
  try{await rpc('dtf_material_reserve_issue',{...args,p_request:request.id});toast('سُجلت كمية التسليم للآلة');selected='';request=null;await load(true);liveTick.update(n=>n+1);}
  catch(e){error=errMsg(e)+' — أعد المحاولة بنفس البيانات';}finally{busy=false}
 }
 $: $productionTick, load();
 onMount(()=>{const resume=()=>{if(!document.hidden)load(true)};document.addEventListener('visibilitychange',resume);return()=>document.removeEventListener('visibilitychange',resume)});
 onDestroy(()=>{alive=false});
</script>
<div class="card" style="margin:12px 0">
 <div class="row between wrap"><h3>المواد الاستهلاكية في الاحتياط</h3><button class="btn quiet sm" disabled={loading} on:click={()=>load(true)}>تحديث</button></div>
 <p class="small muted">الكميات المتاحة للتسليم. اختر المادة والآلة والكمية؛ رصيد الآلة التقديري يظهر في الاستهلاك.</p>
 {#if error}<div class="notice bad small" role="alert">{error}</div>{/if}
 {#if data}
 <div class="grid g2 stack">
  {#each items as i(i.material)}
   <div class="card"><div class="section-title">{meta(i.material)?.name||i.material}</div>
    <b class="num">{fmt(i.quantity)} {meta(i.material)?.measure}</b>
    <div class="small muted">القيمة المتبقية: {da(i.value_dzd)}</div>
    <div class="tiny faint">متوسط سعر الوحدة: {+i.quantity>0?da(i.value_dzd/i.quantity):'—'}</div>
    <button class="btn quiet sm" disabled={+i.quantity<=0||busy} on:click={()=>begin(i)}>تسليم للآلة</button>
   </div>
  {/each}
 </div>
 {#if selected&&current}
  <div class="notice" style="margin-top:10px">
   <h4>تسليم {meta(selected)?.name}</h4>
   <label>الآلة</label><select bind:value={machine} disabled={busy}><option value="">اختر آلة متوافقة</option>{#each choices as m}<option value={m.id}>{m.name}</option>{/each}</select>
   <label>الكمية ({meta(selected)?.measure})</label><input type="number" min=".001" step=".001" max={current.quantity} bind:value={quantity} disabled={busy} dir="ltr"/>
   <label>السبب / رقم السجل</label><input bind:value={note} maxlength="300" disabled={busy}/>
   <p class="small muted">قيمة التسليم التقديرية حسب متوسط سعر الشراء: {da(+current.quantity>0?(+quantity||0)*current.value_dzd/current.quantity:0)}</p>
   <div class="row"><button class="btn" disabled={!valid||busy} on:click={issue}>{busy?'جارٍ التسجيل…':'تأكيد التسليم'}</button><button class="btn quiet" disabled={busy} on:click={()=>selected=''}>إلغاء</button></div>
  </div>
 {/if}
 <button class="btn quiet sm" style="margin-top:10px" on:click={()=>history=!history}>{history?'إخفاء السجل':'سجل تسليم المواد للآلات'}</button>
 {#if history}<div class="table-wrap"><table><tbody><tr><th>التاريخ</th><th>الآلة</th><th>المادة</th><th>الكمية</th><th>قيمة التسليم</th><th>السبب</th></tr>
 {#each issues as i(i.request_id)}<tr><td>{dt(i.created_at)}</td><td>{i.machine_name}</td><td>{meta(i.material)?.name}</td><td>{fmt(i.quantity)} {meta(i.material)?.measure}</td><td>{da(i.value_dzd)}</td><td>{i.note}</td></tr>{:else}<tr><td colspan="6">لا توجد عمليات تسليم بعد</td></tr>{/each}</tbody></table></div>{/if}
 {:else if loading}<div class="spinner"></div>{/if}
</div>