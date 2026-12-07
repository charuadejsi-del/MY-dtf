<script>
 import {rpc,errMsg} from '../lib/sb.js';import {services,me} from '../lib/store.js';import {da,dt} from '../lib/fmt.js';import {onMount} from 'svelte';import ProductBatch from './ProductBatch.svelte';
 let list=[],search='',service='',lowOnly=false,selected='',batch=false,busy=false,err='',purchase={},history=null;
 $: admin=$me?.role==='admin';
 $: product=list.find(p=>p.id===selected);
 $: filtered=list.filter(p=>(!service||p.service_id===service)&&(!search||[p.name,...p.variants.flatMap(v=>[v.label,v.color])].join(' ').toLowerCase().includes(search.toLowerCase()))&&(!lowOnly||p.variants.some(v=>v.active&&v.stock<=v.low_stock)));
 $: all=list.flatMap(p=>p.variants);
 async function load(){list=await rpc('dtf_manual_catalog',{p_service:null});}
 async function act(fn){if(busy)return;busy=true;err='';try{await fn();await load();}catch(e){err=errMsg(e);}finally{busy=false;}}
 onMount(()=>act(load));
 function save(p){return act(()=>rpc('dtf_product_save',{p_id:p.id,p_service:p.service_id,p_name:p.name,p_active:p.active}));}
 function saveVariant(p,v){return act(()=>rpc('dtf_variant_save',{p_id:v.id,p_product:p.id,p_label:v.label,p_color:v.color||'',p_purchase:+v.purchase_price,p_sale:+v.sale_price,p_low:+v.low_stock,p_active:v.active}));}
 function stock(v){const x=purchase[v.id];return act(async()=>{await rpc('dtf_product_stock_in',{p_variant:v.id,p_qty:+x.qty,p_unit_cost:+x.cost,p_note:x.note||null});purchase={...purchase,[v.id]:null};});}
 function hist(v){return act(async()=>{history={id:v.id,title:v.label+' '+(v.color||''),moves:await rpc('dtf_product_stock_history',{p_variant:v.id})};});}
 function batchDone(id){batch=false;selected=id;act(load);}
</script>
<section class="card" dir="rtl">
 <div class="row between"><h2>المنتجات والسلع</h2>{#if admin&&!batch}<button class="btn" on:click={()=>batch=true}>+ {selected?'إضافة ألوان ومقاسات':'منتج جديد'}</button>{/if}</div>
 {#if batch}<ProductBatch product={product||null} onDone={batchDone} onClose={()=>batch=false}/>
 {:else if product}
 <button class="btn quiet" on:click={()=>{selected='';history=null;}}>رجوع إلى المنتجات</button>
 <div class="row wrap"><input class="grow" bind:value={product.name} disabled={!admin}><label><input type="checkbox" bind:checked={product.active} disabled={!admin}> نشط</label>{#if admin}<button class="btn quiet" disabled={busy} on:click={()=>save(product)}>حفظ المنتج</button>{/if}</div>
 <div class="table-wrap"><table><thead><tr><th>المقاس</th><th>اللون</th><th>المخزون</th>{#if admin}<th>الشراء</th>{/if}<th>البيع</th><th>حد التنبيه</th><th>إدارة</th></tr></thead><tbody>
 {#each product.variants as v (v.id)}<tr><td><input bind:value={v.label} disabled={!admin}></td><td><input bind:value={v.color} disabled={!admin}></td><td class:red={v.stock<=v.low_stock}><b>{v.stock}</b></td>{#if admin}<td><input type="number" min="0" bind:value={v.purchase_price}></td>{/if}<td><input type="number" min="0" bind:value={v.sale_price} disabled={!admin}></td><td><input type="number" min="0" bind:value={v.low_stock} disabled={!admin}></td><td>{#if admin}<label><input type="checkbox" bind:checked={v.active}> نشط</label><button class="btn quiet sm" disabled={busy} on:click={()=>saveVariant(product,v)}>حفظ</button><button class="btn quiet sm" on:click={()=>purchase={...purchase,[v.id]:{qty:1,cost:v.purchase_price,note:''}}}>شراء</button><button class="btn quiet sm" on:click={()=>hist(v)}>السجل</button>{/if}</td></tr>
 {#if purchase[v.id]}<tr><td colspan={admin?7:6}><div class="row wrap"><label>الكمية<input type="number" min="1" bind:value={purchase[v.id].qty}></label><label>سعر الشراء<input type="number" min="0" bind:value={purchase[v.id].cost}></label><input bind:value={purchase[v.id].note} placeholder="ملاحظة"><button class="btn" disabled={busy} on:click={()=>stock(v)}>تأكيد الشراء</button></div></td></tr>{/if}{/each}</tbody></table></div>
 {#if history}<div class="card"><div class="row between"><h3>سجل {history.title}</h3><button class="btn quiet" on:click={()=>history=null}>إغلاق</button></div>{#each history.moves as h}<p>{dt(h.created_at)} · {h.kind==='purchase'?'شراء':h.kind==='sale'?'خروج':'إرجاع'} · {h.qty}</p>{:else}<p>لا توجد حركات</p>{/each}</div>{/if}
 {:else}
 <div class="grid g2"><div class="tile">عدد القطع <b>{all.reduce((s,v)=>s+v.stock,0)}</b></div><div class="tile">مخزون منخفض <b>{all.filter(v=>v.active&&v.stock<=v.low_stock).length}</b></div>{#if admin}<div class="tile">قيمة الشراء <b>{da(all.reduce((s,v)=>s+v.stock*v.purchase_price,0))}</b></div>{/if}<div class="tile">قيمة البيع <b>{da(all.reduce((s,v)=>s+v.stock*v.sale_price,0))}</b></div></div>
 <div class="row wrap"><input class="grow" bind:value={search} placeholder="بحث بالاسم أو اللون أو المقاس"><select bind:value={service}><option value="">كل الخدمات</option>{#each $services as s}<option value={s.id}>{s.name}</option>{/each}</select><label><input type="checkbox" bind:checked={lowOnly}> مخزون منخفض</label><button class="btn quiet" on:click={()=>act(load)}>تحديث</button></div>
 <div class="grid g2">{#each filtered as p}<button class="card product" on:click={()=>{selected=p.id;history=null;}}><b>{p.name}</b><span class="muted">{p.service_id} · {p.variants.length} نوع</span><strong>{p.variants.reduce((s,v)=>s+v.stock,0)} قطعة</strong>{#if p.variants.some(v=>v.active&&v.stock<=v.low_stock)}<span class="red">مخزون منخفض</span>{/if}{#if !p.active}<span class="muted">غير نشط</span>{/if}</button>{:else}<p>لا توجد منتجات</p>{/each}</div>
 {/if}{#if err}<p class="red">{err}</p>{/if}
</section>
<style>.product{text-align:right;display:flex;flex-direction:column;gap:7px}.product strong{font-size:22px}td input{min-width:65px}.row{margin:10px 0}</style>