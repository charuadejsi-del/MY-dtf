<script>
 import {binsTick} from '../lib/operationSync.js';import {rpc,viewRpc,errMsg} from '../lib/sb.js';import {normalizeNumericText} from '../lib/numericInput.js';
 export let color='red',selected=[],suggest=false,disabled=false;
 let rows=[],raw='',err='',loaded=false,suggested='';
 const prefix=()=>color==='red'?'R':'G';
 async function load(){try{const b=await viewRpc('dtf_bins_board');rows=(b.bins||[]).filter(x=>x.color===color);loaded=true;if(suggest&&!selected.length){const f=rows.find(x=>!x.assignment_id);if(f){suggested=f.code;selected=[f.code];}}}catch(e){err=errMsg(e);}}
 $: if(color==='red'){ $binsTick; load(); }
 function add(value){err='';const v=normalizeNumericText(value).trim().toUpperCase();const m=v.match(/^(?:DGBOX:)?([RG]):?([0-9]{1,3})$/);const k=m?m[1]:prefix();const n=Number(m?m[2]:/^[0-9]{1,3}$/.test(v)?v:NaN);
 if(k!==prefix()){err=k==='G'?'هذا صندوق أخضر — امسح صندوقاً أحمر':'هذا صندوق أحمر — امسح صندوقاً أخضر';return;}
 if(!Number.isInteger(n)||n<1||n>999){err='أدخل رقم الصندوق الصحيح';return;}
 const code='DGBOX:'+k+':'+n;const row=rows.find(x=>x.code===code);if(loaded&&(!row||row.assignment_id)){err=row?'الصندوق مشغول بالطلبية MD'+row.order_code:'الصندوق غير متاح';return;}
 if(suggested&&selected?.length===1&&selected[0]===suggested){selected=[code];suggested='';}else if(!(selected||[]).includes(code))selected=[...(selected||[]),code];raw='';}
</script>
<div class="card"><b>{color==='red'?'🟥 الصناديق الحمراء':'🟩 الصناديق الخضراء'}</b><p class="muted">اكتب الرقم أو امسح QR ثم اضغط Enter. يمكنك إضافة أكثر من صندوق.</p>
<div class="row wrap"><input class="grow" dir="ltr" inputmode="numeric" bind:value={raw} placeholder="21 / DGBOX:R:21" on:keydown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();add(raw)}}} {disabled}><button type="button" class="btn quiet" on:click={()=>add(raw)} {disabled}>إضافة</button></div>
{#if loaded}<select disabled={disabled} value="" on:change={e=>{add(e.currentTarget.value);e.currentTarget.value=''}}><option value="">اختر من الصناديق الفارغة</option>{#each rows.filter(x=>!x.assignment_id&&!(selected||[]).includes(x.code)) as b}<option value={b.code}>{b.number}</option>{/each}</select>{/if}
{#if suggested&&selected?.includes(suggested)}<p class="muted">الصندوق المقترح: {suggested.split(":").pop()} — <button type="button" class="btn quiet sm" on:click={()=>suggested=""} {disabled}>اعتماد وإضافة صندوق آخر</button></p>{/if}
<div class="row wrap">{#each selected||[] as x}<button type="button" class="btn quiet" on:click={()=>{selected=selected.filter(v=>v!==x);if(x===suggested)suggested=""}} {disabled}>{x.split(':').pop()} ×</button>{/each}</div>{#if err}<p class="red">{err}</p>{/if}</div>