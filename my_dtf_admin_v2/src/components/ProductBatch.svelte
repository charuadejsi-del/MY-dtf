<script>
 import {rpc,errMsg} from '../lib/sb.js';import {services} from '../lib/store.js';import {COLORS,PRESETS,sizesFor} from '../lib/productPresets.js';
 export let product=null;export let onDone=()=>{};export let onClose=()=>{};
 let service=product?.service_id||'dtf',name=product?.name||'',preset=product?.name||'',colors=[],sizes=[],customColor='',customSize='',purchase=0,sale=0,qty=0,low=5,rows=[],busy=false,error='',request=null;
 $: options=sizesFor(preset||name);
 function toggle(a,x){return a.includes(x)?a.filter(y=>y!==x):[...a,x];}
 function choose(p){preset=p.name;name=p.name==='منتج آخر'?'':p.name;sizes=[];colors=[];rows=[];}
 function make(){rows=sizes.flatMap(label=>(colors.length?colors:['']).map(color=>({label,color,purchase_price:purchase,sale_price:sale,stock:qty,low_stock:low}))).filter(v=>!product?.variants.some(e=>e.label.trim().toLowerCase()===v.label.trim().toLowerCase()&&(e.color||'').trim().toLowerCase()===v.color.trim().toLowerCase()));request=null;error=rows.length?'':'كل الأنواع المحددة موجودة مسبقاً';}
 async function save(){if(busy)return;busy=true;error='';try{if(!rows.length||!name.trim())throw Error('أكمل البيانات');request=request||crypto.randomUUID();const id=await rpc('dtf_product_batch_create',{p_request:request,p_product:product?.id||null,p_service:service,p_name:name,p_variants:rows});onDone(id);}catch(e){error=errMsg(e);}finally{busy=false;}}
</script>
<div class="card" dir="rtl">
 <div class="row between"><h3>{product?'إضافة أنواع إلى '+product.name:'إضافة منتج جديد'}</h3><button class="btn quiet" disabled={busy} on:click={onClose}>إغلاق</button></div>
 {#if !product}<div class="row wrap">{#each PRESETS as p}<button class="btn {preset===p.name?'':'quiet'}" disabled={busy||!!request} on:click={()=>choose(p)}>{p.name}</button>{/each}</div><label>اسم المنتج<input bind:value={name} disabled={busy||!!request}></label><label>الخدمة<select bind:value={service} disabled={busy||!!request}>{#each $services.filter(s=>s.active) as s}<option value={s.id}>{s.name}</option>{/each}</select></label>{/if}
 {#if !rows.length}
 <h3>الألوان (اختيار متعدد)</h3><button class="btn quiet sm" on:click={()=>colors=COLORS.map(c=>c[0])}>تحديد الكل</button><div class="choices">{#each COLORS as c}<button class="btn {colors.includes(c[0])?'':'quiet'}" on:click={()=>colors=toggle(colors,c[0])}><span class="swatch" style="background:{c[1]}"></span>{c[0]}</button>{/each}</div>
 <div class="row"><input bind:value={customColor} placeholder="لون خاص"><button class="btn quiet" on:click={()=>{if(customColor.trim())colors=[...new Set([...colors,customColor.trim()])];customColor='';}}>إضافة</button></div>
 <div class="row wrap">{#each colors as c}<button class="btn quiet sm" on:click={()=>colors=toggle(colors,c)}>{c} ×</button>{/each}</div>
 <h3>المقاسات (اختيار متعدد)</h3><button class="btn quiet sm" on:click={()=>sizes=[...options]}>تحديد الكل</button><div class="choices">{#each options as s}<button class="btn {sizes.includes(s)?'':'quiet'}" on:click={()=>sizes=toggle(sizes,s)}>{s}</button>{/each}</div>
 <div class="row"><input bind:value={customSize} placeholder="مقاس خاص"><button class="btn quiet" on:click={()=>{if(customSize.trim())sizes=[...new Set([...sizes,customSize.trim()])];customSize='';}}>إضافة</button></div>
 <div class="row wrap">{#each sizes as s}<button class="btn quiet sm" on:click={()=>sizes=toggle(sizes,s)}>{s} ×</button>{/each}</div>
 <div class="grid g2"><label>سعر الشراء<input type="number" min="0" step=".01" bind:value={purchase}></label><label>سعر البيع<input type="number" min="0" step=".01" bind:value={sale}></label><label>الكمية لكل نوع<input type="number" min="0" bind:value={qty}></label><label>حد التنبيه<input type="number" min="0" bind:value={low}></label></div>
 <button class="btn block" disabled={!sizes.length||!name.trim()} on:click={make}>إنشاء جدول الأنواع</button>
 {:else}
 <div class="table-wrap"><table><thead><tr><th>المقاس</th><th>اللون</th><th>الكمية</th><th>الشراء</th><th>البيع</th><th>حد التنبيه</th></tr></thead><tbody>{#each rows as v}<tr><td>{v.label}</td><td>{v.color||'—'}</td><td><input type="number" min="0" bind:value={v.stock} disabled={busy||!!request}></td><td><input type="number" min="0" step=".01" bind:value={v.purchase_price} disabled={busy||!!request}></td><td><input type="number" min="0" step=".01" bind:value={v.sale_price} disabled={busy||!!request}></td><td><input type="number" min="0" bind:value={v.low_stock} disabled={busy||!!request}></td></tr>{/each}</tbody></table></div>
 <p>{rows.length} نوع · {rows.reduce((n,v)=>n+(+v.stock||0),0)} قطعة</p><button class="btn ok block" disabled={busy||rows.length>100} on:click={save}>حفظ جميع الأنواع</button><button class="btn quiet" disabled={busy||!!request} on:click={()=>rows=[]}>رجوع</button>
 {/if}{#if error}<p class="red">{error}</p>{/if}
</div>
<style>.choices{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.swatch{width:20px;height:20px;border-radius:50%;border:1px solid #888;display:inline-block}h3{margin-top:10px}td input{min-width:65px}</style>
