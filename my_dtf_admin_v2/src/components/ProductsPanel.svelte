<script>
 import {rpc,errMsg} from '../lib/sb.js';import {services,toast} from '../lib/store.js';import {onMount} from 'svelte';
 let list=[],service='dtf',name='',busy=false,err='',editing={},variant={},purchase={},history=[];
 async function load(){list=await rpc('dtf_manual_catalog',{p_service:null});}
 async function act(fn){if(busy)return;busy=true;err='';try{await fn();await load();}catch(e){err=errMsg(e);}finally{busy=false;}}
 onMount(()=>act(load));
 function add(){return act(async()=>{await rpc('dtf_product_save',{p_id:null,p_service:service,p_name:name,p_active:true});name='';});}
 function save(p){return act(()=>rpc('dtf_product_save',{p_id:p.id,p_service:p.service_id,p_name:p.name,p_active:p.active}));}
 function saveVariant(p,v){return act(()=>rpc('dtf_variant_save',{p_id:v.id||null,p_product:p.id,p_label:v.label,p_color:v.color||'',p_purchase:+v.purchase_price,p_sale:+v.sale_price,p_low:+v.low_stock,p_active:v.active!==false}));}
 function stock(v){const x=purchase[v.id];return act(async()=>{await rpc('dtf_product_stock_in',{p_variant:v.id,p_qty:+x.qty,p_unit_cost:+x.cost,p_note:x.note||null});purchase={...purchase,[v.id]:null};});}
 function hist(v){return act(async()=>{history=await rpc('dtf_product_stock_history',{p_variant:v.id});});}
</script>
<section class="card" dir="rtl"><h2>المنتجات والمخزون</h2>
<div class="row wrap"><select bind:value={service}>{#each $services as s}<option value={s.id}>{s.name}</option>{/each}</select><input class="grow" bind:value={name} placeholder="اسم المنتج"><button class="btn" disabled={busy||!name.trim()} on:click={add}>إضافة</button></div>
{#each list as p (p.id)}
<div class="card"><div class="row wrap"><input class="grow" bind:value={p.name}><label><input type="checkbox" bind:checked={p.active}> نشط</label><button class="btn quiet" disabled={busy} on:click={()=>save(p)}>حفظ المنتج</button></div>
<p class="muted">{p.service_id}</p>
{#each p.variants as v (v.id)}
<div class="card"><b class:red={v.stock<=v.low_stock}>المخزون: {v.stock}</b><div class="grid g2">
<label>المقاس<input bind:value={v.label}></label><label>اللون<input bind:value={v.color}></label><label>الشراء<input type="number" min="0" bind:value={v.purchase_price}></label><label>البيع<input type="number" min="0" bind:value={v.sale_price}></label><label>تنبيه المخزون<input type="number" min="0" bind:value={v.low_stock}></label><label><input type="checkbox" bind:checked={v.active}> نشط</label></div>
<div class="row wrap"><button class="btn quiet" disabled={busy} on:click={()=>saveVariant(p,v)}>حفظ</button><button class="btn quiet" on:click={()=>purchase={...purchase,[v.id]:{qty:1,cost:v.purchase_price,note:''}}}>إدخال مخزون</button><button class="btn quiet" disabled={busy} on:click={()=>hist(v)}>السجل</button></div>
{#if purchase[v.id]}<label>الكمية<input type="number" min="1" bind:value={purchase[v.id].qty}></label><label>سعر الشراء<input type="number" min="0" bind:value={purchase[v.id].cost}></label><input bind:value={purchase[v.id].note} placeholder="ملاحظة"><button class="btn" disabled={busy} on:click={()=>stock(v)}>تأكيد الإدخال</button>{/if}
</div>{/each}
{#if variant[p.id]}<div class="card"><input bind:value={variant[p.id].label} placeholder="المقاس"><input bind:value={variant[p.id].color} placeholder="اللون"><label>الشراء<input type="number" min="0" bind:value={variant[p.id].purchase_price}></label><label>البيع<input type="number" min="0" bind:value={variant[p.id].sale_price}></label><label>الحد الأدنى<input type="number" min="0" bind:value={variant[p.id].low_stock}></label><button class="btn" disabled={busy} on:click={async()=>{await saveVariant(p,variant[p.id]);variant={...variant,[p.id]:null};}}>حفظ النوع</button></div>{:else}<button class="btn quiet" on:click={()=>variant={...variant,[p.id]:{label:'',color:'',purchase_price:0,sale_price:0,low_stock:5,active:true}}}>إضافة مقاس / لون</button>{/if}
</div>{/each}
{#if history.length}<h3>حركات المخزون</h3>{#each history as h}<p>{h.created_at} · {h.kind==='purchase'?'شراء':h.kind==='sale'?'خروج':'إرجاع'} · {h.qty}</p>{/each}{/if}
{#if err}<p class="red">{err}</p>{/if}</section>
