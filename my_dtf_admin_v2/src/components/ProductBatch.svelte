<script>
 import {rpc,errMsg} from '../lib/sb.js';import {services} from '../lib/store.js';import {COLORS,PRESETS,sizesFor} from '../lib/productPresets.js';import Icon from './Icon.svelte';
 export let product=null;export let onDone=()=>{};export let onClose=()=>{};
 let service=product?.service_id||'dtf',name=product?.name||'',preset=product?.name||'',colors=[],sizes=[],customColor='',customSize='',purchase=0,sale=0,qty=0,low=5,rows=[],busy=false,error='',request=null;
 $: options=sizesFor(preset||name);
 function toggle(a,x){return a.includes(x)?a.filter(y=>y!==x):[...a,x];}
 function choose(p){preset=p.name;name=p.name==='منتج آخر'?'':p.name;sizes=[];colors=[];rows=[];}
 function make(){rows=sizes.flatMap(label=>(colors.length?colors:['']).map(color=>({label,color,purchase_price:purchase,sale_price:sale,stock:qty,low_stock:low}))).filter(v=>!product?.variants.some(e=>e.label.trim().toLowerCase()===v.label.trim().toLowerCase()&&(e.color||'').trim().toLowerCase()===v.color.trim().toLowerCase()));request=null;error=rows.length?'':'كل الأنواع المحددة موجودة مسبقاً';}
 async function save(){if(busy)return;busy=true;error='';try{if(!rows.length||!name.trim())throw Error('أكمل البيانات');request=request||crypto.randomUUID();const id=await rpc('dtf_product_batch_create',{p_request:request,p_product:product?.id||null,p_service:service,p_name:name,p_variants:rows});onDone(id);}catch(e){error=errMsg(e);}finally{busy=false;}}
</script>
<div class="pb" dir="rtl">
 <div class="pb-head"><div class="grow"><h2>{product?'إضافة أنواع إلى '+product.name:'إضافة منتج جديد'}</h2>{#if !rows.length}<span class="tiny muted">اختر النوع ثم الألوان والمقاسات والأسعار</span>{/if}</div><button class="btn quiet sm" disabled={busy} on:click={onClose}><Icon name="x" size={15}/> إغلاق</button></div>

 {#if !rows.length}
 <div class="pb-steps">
  {#if !product}
  <section class="pb-step lq"><h3><span class="pb-n">1</span> نوع المنتج</h3>
   <div class="pb-presets">{#each PRESETS as p}<button class="pb-chip pre {preset===p.name?'on':''}" aria-pressed={preset===p.name} disabled={busy||!!request} on:click={()=>choose(p)}>{p.name}</button>{/each}</div>
   <div class="grid g2" style="margin-top:10px"><label>اسم المنتج<input bind:value={name} disabled={busy||!!request} placeholder="مثال: قميص قطن أبيض"></label><label>الخدمة<select bind:value={service} disabled={busy||!!request}>{#each $services.filter(s=>s.active) as s}<option value={s.id}>{s.name}</option>{/each}</select></label></div>
  </section>
  {/if}

  <section class="pb-step lq"><h3><span class="pb-n">2</span> الألوان <span class="tiny muted">(اختيار متعدد)</span></h3>
   <button class="btn quiet sm" on:click={()=>colors=COLORS.map(c=>c[0])}>تحديد الكل</button>
   <div class="pb-colors">{#each COLORS as c}<button class="pb-color {colors.includes(c[0])?'on':''}" aria-pressed={colors.includes(c[0])} on:click={()=>colors=toggle(colors,c[0])}><span class="pb-swatch" style="background:{c[1]}"></span>{c[0]}</button>{/each}</div>
   <div class="row" style="margin-top:8px"><input bind:value={customColor} placeholder="لون خاص"><button class="btn quiet" on:click={()=>{if(customColor.trim())colors=[...new Set([...colors,customColor.trim()])];customColor='';}}>إضافة</button></div>
   {#if colors.length}<div class="row wrap" style="margin-top:6px">{#each colors as c}<button class="chip c-blue" on:click={()=>colors=toggle(colors,c)}>{c} ×</button>{/each}</div>{/if}
  </section>

  <section class="pb-step lq"><h3><span class="pb-n">3</span> المقاسات <span class="tiny muted">(اختيار متعدد)</span></h3>
   <button class="btn quiet sm" on:click={()=>sizes=[...options]}>تحديد الكل</button>
   <div class="pb-colors">{#each options as s}<button class="pb-chip sz {sizes.includes(s)?'on':''}" aria-pressed={sizes.includes(s)} on:click={()=>sizes=toggle(sizes,s)}>{s}</button>{/each}</div>
   <div class="row" style="margin-top:8px"><input bind:value={customSize} placeholder="مقاس خاص"><button class="btn quiet" on:click={()=>{if(customSize.trim())sizes=[...new Set([...sizes,customSize.trim()])];customSize='';}}>إضافة</button></div>
   {#if sizes.length}<div class="row wrap" style="margin-top:6px">{#each sizes as s}<button class="chip c-violet" on:click={()=>sizes=toggle(sizes,s)}>{s} ×</button>{/each}</div>{/if}
  </section>

  <section class="pb-step lq"><h3><span class="pb-n">4</span> الأسعار والكمية</h3>
   <div class="grid g2"><label>سعر الشراء<input type="number" min="0" step=".01" bind:value={purchase}></label><label>سعر البيع<input type="number" min="0" step=".01" bind:value={sale}></label><label>الكمية لكل نوع<input type="number" min="0" bind:value={qty}></label><label>حد التنبيه<input type="number" min="0" bind:value={low}></label></div>
  </section>

  <div class="pb-summary lq">
   <span class="small muted">{sizes.length} مقاس × {colors.length||1} لون = <b class="accent">{sizes.length*(colors.length||1)}</b> نوع</span>
   <button class="pb-go" disabled={!sizes.length||!name.trim()} on:click={make}><Icon name="check" size={16}/> إنشاء جدول الأنواع</button>
  </div>
 </div>
 {:else}
 <div class="table-wrap"><table><thead><tr><th>المقاس</th><th>اللون</th><th>الكمية</th><th>الشراء</th><th>البيع</th><th>حد التنبيه</th></tr></thead><tbody>{#each rows as v}<tr><td>{v.label}</td><td>{v.color||'—'}</td><td><input type="number" min="0" bind:value={v.stock} disabled={busy||!!request}></td><td><input type="number" min="0" step=".01" bind:value={v.purchase_price} disabled={busy||!!request}></td><td><input type="number" min="0" step=".01" bind:value={v.sale_price} disabled={busy||!!request}></td><td><input type="number" min="0" bind:value={v.low_stock} disabled={busy||!!request}></td></tr>{/each}</tbody></table></div>
 <div class="row between" style="margin-top:10px"><p class="small muted">{rows.length} نوع · {rows.reduce((n,v)=>n+(+v.stock||0),0)} قطعة</p><div class="row"><button class="btn quiet" disabled={busy||!!request} on:click={()=>rows=[]}><Icon name="back" size={15}/> رجوع</button><button class="btn ok" disabled={busy||rows.length>100} on:click={save}><Icon name="check" size={16}/> حفظ جميع الأنواع</button></div></div>
 {/if}{#if error}<p class="notice bad small">{error}</p>{/if}
</div>
<style>
 .lq{background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.02));backdrop-filter:blur(22px) saturate(160%);-webkit-backdrop-filter:blur(22px) saturate(160%);border:1px solid rgba(255,255,255,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 20px 50px -24px rgba(0,0,0,.8)}
 .pb{display:grid;gap:18px}
 .pb-head{display:flex;align-items:flex-start;gap:10px}.pb-head h2{margin:0;font-size:24px}.pb-head .btn{border-radius:999px}
 .pb-steps{display:grid;gap:18px}
 .pb-step{padding:22px 24px;border-radius:28px;display:grid;gap:12px;justify-items:start}
 .pb-step>*{justify-self:stretch}.pb-step>.btn{justify-self:start;border-radius:999px;color:var(--accent2);background:rgba(47,164,99,.14);border:0}
 .pb-step h3{margin:0;font-size:16px;display:flex;align-items:center;gap:10px}
 .pb-n{width:28px;height:28px;border-radius:50%;color:#04140B;background:linear-gradient(180deg,#6FE3A0,#2FA463);display:inline-grid;place-items:center;font-size:13px;font-weight:800}
 .pb-presets,.pb-colors{display:flex;flex-wrap:wrap;gap:10px}
 .pb-chip{height:44px;padding:0 18px;border-radius:999px;border:0;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);color:var(--text);font-size:14px;transition:background .15s}
 .pb-chip.sz{border-radius:16px;min-width:64px;font-weight:700;direction:ltr}
 .pb-chip.on{background:linear-gradient(180deg,rgba(111,227,160,.30),rgba(47,164,99,.18));box-shadow:inset 0 0 0 1.5px #5CC98A,inset 0 1px 0 rgba(255,255,255,.25);color:#B4F2CC}
 .pb-chip.pre.on{color:#04140B;font-weight:700;background:linear-gradient(180deg,#6FE3A0,#2FA463);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 8px 20px -8px rgba(47,164,99,.8)}
 .pb-color{display:inline-flex;align-items:center;gap:9px;height:46px;padding:0 16px 0 10px;border-radius:999px;border:0;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);color:var(--text);font-size:14px}
 .pb-color.on{background:linear-gradient(180deg,rgba(111,227,160,.30),rgba(47,164,99,.18));box-shadow:inset 0 0 0 1.5px #5CC98A,inset 0 1px 0 rgba(255,255,255,.25)}
 .pb-swatch{width:26px;height:26px;border-radius:50%;flex:none;box-shadow:inset 0 -3px 6px rgba(0,0,0,.35),inset 0 2px 3px rgba(255,255,255,.45)}
 .pb-color.on .pb-swatch{box-shadow:inset 0 -3px 6px rgba(0,0,0,.35),inset 0 2px 3px rgba(255,255,255,.45),0 0 0 2px #5CC98A}
 .pb-summary{position:sticky;bottom:12px;z-index:2;display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:10px 10px 10px 20px;border-radius:999px;background:linear-gradient(160deg,rgba(47,164,99,.22),rgba(47,164,99,.08))}
 .pb-summary>span{flex:1;padding-right:12px;font-size:15px}
 .pb-summary b.accent{color:var(--accent2);font-size:19px}
 .pb-go{height:50px;padding:0 26px;border-radius:999px;border:0;color:#04140B;font-size:15px;font-weight:800;display:flex;align-items:center;gap:8px;background:linear-gradient(180deg,#6FE3A0,#2FA463);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 10px 24px -8px rgba(47,164,99,.75)}
 .pb-go:disabled{opacity:.5}
 @media(prefers-reduced-motion:reduce){.pb-chip{transition:none}}
</style>
