<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {materials,services} from '../lib/purchaseCatalog.js';
 import {toast} from '../lib/store.js';
 export let supplier;let editing=false,busy=false,available=false,items=[],err='',seq=0;
 async function load(id){const n=++seq;available=false;items=[];err='';try{const x=await rpc('dtf_material_catalog');if(n!==seq)return;items=x.suppliers?.[id]||[];available=true;}catch(e){if(n===seq)err='كتالوج المورد غير مفعّل بعد';}}
 $: if(supplier){editing=false;load(supplier);}
 async function save(){if(!available||busy)return;busy=true;try{await rpc('dtf_material_supplier_save',{p_supplier:supplier,p_items:items});toast('حُفظت مواد المورد');editing=false;}catch(e){err=errMsg(e)}finally{busy=false}}
 function toggle(id){items=items.includes(id)?items.filter(x=>x!==id):[...items,id]}
</script>
<div class="notice small" style="margin-top:12px"><div class="row between"><b>المواد التي يبيعها المورد</b><button class="btn quiet sm" on:click={()=>editing=!editing}>{editing?'إخفاء':'تحديد المواد'}</button></div>
{#if !available}<p class="tiny muted">{err||'جارٍ التحميل…'} — لا يتم حفظ أي تغيير حتى تفعيل الربط.</p>{:else if !editing}<p>{items.length?materials.filter(x=>items.includes(x.id)).map(x=>x.name).join(' · '):'لم تُحدد المواد بعد'}</p>{/if}
{#if editing}{#each services as [id,name]}<div style="margin-top:8px"><b dir="ltr">{name}</b>{#each materials.filter(x=>x.service===id) as x}<label class="row"><input type="checkbox" style="width:auto" checked={items.includes(x.id)} on:change={()=>toggle(x.id)}/>{x.name}</label>{/each}</div>{/each}<button class="btn sm" disabled={!available||busy} on:click={save}>حفظ قائمة المواد</button>{/if}</div>
