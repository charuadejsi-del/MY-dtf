<script>
 import {rpc,errMsg} from '../lib/sb.js';import {liveTick,toast} from '../lib/store.js';import {dt} from '../lib/fmt.js';
 import {onMount} from 'svelte';
 let queue=[],qty={},pending={},busy=false,error='';
 const stage=o=>o.status==='in_design'||o.status==='new'?'عند المصمم':o.status==='ready_to_print'?'تنتظر الطباعة':o.status==='printing'?'قيد الطباعة':!o.print_ready?'بانتظار تأكيد انتهاء كل الملفات':!o.received?'جاهزة لجلب DTF':'قيد الضغط';
 async function receive(o){if(busy)return;busy=true;try{await rpc('dtf_press_receive',{p_order:o.id});await load();toast('تم استلام DTF');}catch(e){error=errMsg(e);}finally{busy=false;}}
 onMount(()=>{const t=setInterval(load,15000);return()=>clearInterval(t);});
 async function load(){try{queue=await rpc('dtf_press_queue');}catch(e){error=errMsg(e);}}
 $: $liveTick,load();
 async function done(o){if(busy)return;busy=true;error='';const n=+qty[o.id];try{if(!(n>0&&n<=o.press_qty_total-o.press_qty_done))throw new Error('عدد غير صحيح');const r=pending[o.id]||{id:crypto.randomUUID(),qty:n};if(r.qty!==n)throw new Error('أعد محاولة الكمية السابقة');pending={...pending,[o.id]:r};await rpc('dtf_press_done',{p_order:o.id,p_qty:n,p_request:r.id});pending={...pending,[o.id]:null};qty={...qty,[o.id]:1};toast('تم تسجيل الضغط');await load();}catch(e){error=errMsg(e);}finally{busy=false;}}
</script>
<div dir="rtl"><h2>محطة الضغط</h2><button class="btn quiet" on:click={load}>تحديث</button>
{#each queue as o (o.id)}<div class="card"><div class="row between"><b>MD{o.code}</b><span class:red={Date.parse(o.promised_at)<Date.now()}>{dt(o.promised_at)}</span></div>
{#each o.items||[] as x}<p>{x.product_name} · {x.variant_name} · {x.quantity} · {x.origin==='customer'?'سلعة الزبون':'سلعة الورشة'}</p>{/each}
<p class="green">{stage(o)}</p><p>تم الضغط: {o.press_qty_done} / {o.press_qty_total}</p><progress value={o.press_qty_done} max={o.press_qty_total}></progress>
{#if o.print_ready&&!o.received}<button class="btn ok block" disabled={busy} on:click={()=>receive(o)}>تأكيد استلام DTF من الطابع</button>{:else if o.received&&o.print_ready}<div class="row"><input type="number" min="1" max={o.press_qty_total-o.press_qty_done} bind:value={qty[o.id]} placeholder="عدد القطع"><button class="btn ok" disabled={busy} on:click={()=>done(o)}>ضغطت القطع</button></div>{/if}</div>{:else}<p>لا توجد طلبيات تنتظر الضغط</p>{/each}{#if error}<p class="red">{error}</p>{/if}</div>
