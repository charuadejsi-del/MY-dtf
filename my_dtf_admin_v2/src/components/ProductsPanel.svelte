<script>
 import {stockTick,invalidateOperational} from '../lib/operationSync.js';
 import {rpc,viewRpc,errMsg,sb} from '../lib/sb.js';import {services,me} from '../lib/store.js';import {da,dt} from '../lib/fmt.js';import {onMount} from 'svelte';import ProductBatch from './ProductBatch.svelte';import {COLORS} from '../lib/productPresets.js';import Icon from './Icon.svelte';
 let list=[],search='',service='',lowOnly=false,selected='',batch=false,busy=false,err='',selV='',bulk=null,hMoves=null,hFor='',add={qty:1,cost:0,note:''};
 const BULK=[['p_sale','سعر البيع'],['p_purchase','سعر الشراء'],['p_low','حد التنبيه']];
 const hex=c=>COLORS.find(x=>x[0]===c)?.[1]||'#6b7280';
 const tn=v=>!v.active?'off':v.stock<=0?'red':v.stock<=v.low_stock?'amber':'green';
 $: admin=$me?.role==='admin';
 $: product=list.find(p=>p.id===selected);
 $: filtered=list.filter(p=>(!service||p.service_id===service)&&(!search||[p.name,...p.variants.flatMap(v=>[v.label,v.color])].join(' ').toLowerCase().includes(search.toLowerCase()))&&(!lowOnly||p.variants.some(v=>v.active&&v.stock<=v.low_stock)));
 $: all=list.flatMap(p=>p.variants);
 $: variants=product?product.variants:[];
 $: sizes=[...new Set(variants.map(v=>v.label))];
 $: colors=[...new Set(variants.map(v=>v.color||''))];
 $: cellMap=variants.reduce((m,v)=>{const k=v.label+'||'+(v.color||'');(m[k]=m[k]||[]).push(v);return m;},{});
 $: dups=Object.values(cellMap).flatMap(a=>a.slice(1));
 $: if(product&&!variants.some(v=>v.id===selV))selV=variants[0]?.id||'';
 $: sel=variants.find(v=>v.id===selV)||null;
 $: if(sel&&sel.id!==hFor){hFor=sel.id;add={qty:1,cost:sel.purchase_price,note:''};loadHist(sel.id);}
 $: if(!product){hFor='';hMoves=null;}
 $: serviceName=id=>$services.find(s=>s.id===id)?.name||id;
 async function load(){list=await viewRpc('dtf_manual_catalog',{p_service:null});}
 async function act(fn){if(busy)return;busy=true;err='';try{await fn();await load();}catch(e){err=errMsg(e);}finally{busy=false;}}
 $: $stockTick,load().catch(e=>{err=errMsg(e)});
 function uploadPhoto(p,file){return act(async()=>{if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('اختر صورة JPG أو PNG أو WebP حتى 5 MB');const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file.type];const path=p.id+'/'+crypto.randomUUID()+'.'+ext;const {error}=await sb.storage.from('dtf-catalog').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;const url=sb.storage.from('dtf-catalog').getPublicUrl(path).data.publicUrl;await rpc('dtf_product_photo_set',{p_id:p.id,p_url:url});});}
 function save(p){return act(()=>rpc('dtf_product_save',{p_id:p.id,p_service:p.service_id,p_name:p.name,p_active:p.active}));}
 function saveVariant(p,v){return act(()=>rpc('dtf_variant_save',vArgs(p,v)));}
 function vArgs(p,v,o={}){return {p_id:v.id,p_product:p.id,p_label:v.label,p_color:v.color||'',p_purchase:+v.purchase_price,p_sale:+v.sale_price,p_low:+v.low_stock,p_active:v.active,...o};}
 async function loadHist(id){hMoves=null;try{const m=await rpc('dtf_product_stock_history',{p_variant:id});if(hFor===id)hMoves=m||[];}catch(e){if(hFor===id)hMoves=[];}}
 function addStock(v){return act(async()=>{await rpc('dtf_product_stock_in',{p_variant:v.id,p_qty:+add.qty,p_unit_cost:+add.cost,p_note:add.note||null});add={qty:1,cost:v.purchase_price,note:''};await loadHist(v.id);});}
 function applyBulk(){const b=bulk;if(!b||b.val===''||+b.val<0||!product)return;const p=product;return act(async()=>{for(const v of p.variants)await rpc('dtf_variant_save',vArgs(p,v,{[b.k]:+b.val}));bulk=null;});}
 function batchDone(id){batch=false;selected=id;invalidateOperational('stock');act(load);}
</script>
<section class="pp" dir="rtl">
 <div class="pp-head lq">
  <span class="pp-ic"><Icon name="stock" size={21}/></span>
  <div class="grow"><h2>المنتجات والسلع</h2><span class="tiny muted">القمصان، الأكواب، الحقائب وكل سلعة جاهزة للبيع</span></div>
  {#if admin&&!batch}<button class="btn" on:click={()=>batch=true}><Icon name="plus" size={17}/> {selected?'إضافة ألوان ومقاسات':'منتج جديد'}</button>{/if}
 </div>
 {#if batch}<ProductBatch product={product||null} onDone={batchDone} onClose={()=>batch=false}/>
 {:else if product}
 <button class="btn quiet" on:click={()=>{selected='';}}><Icon name="back" size={16}/> رجوع إلى المنتجات</button>
 <div class="pd-hero lq">
  <div class="pd-photo">{#if product.photo_url}<img src={product.photo_url} alt={product.name}>{:else}<span class="pd-ph-empty"><Icon name="image" size={26}/></span>{/if}
   {#if admin}<label class="pd-upload"><Icon name="image" size={14}/> {product.photo_url?'تغيير الصورة':'رفع صورة'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} on:change={e=>uploadPhoto(product,e.currentTarget.files[0])}></label>{#if product.photo_url}<button class="btn quiet sm" disabled={busy} on:click={()=>act(()=>rpc('dtf_product_photo_set',{p_id:product.id,p_url:null}))}>إزالة</button>{/if}{/if}
  </div>
  <div class="grow pd-info">
   <input class="pd-name" bind:value={product.name} disabled={!admin} aria-label="اسم المنتج">
   <div class="row wrap"><span class="chip c-blue">{serviceName(product.service_id)}</span><label class="pd-switch"><input type="checkbox" bind:checked={product.active} disabled={!admin}><i></i> {product.active?'نشط':'غير نشط'}</label>{#if admin}<button class="btn quiet sm" disabled={busy} on:click={()=>save(product)}><Icon name="check" size={14}/> حفظ المنتج</button>{/if}</div>
   <div class="pd-sum">
    <span class="pd-chip" style="--k:var(--green)"><b>{variants.reduce((s,v)=>s+v.stock,0)}</b> قطعة</span>
    <span class="pd-chip" style="--k:var(--blue)"><b>{variants.length}</b> نوع</span>
    <span class="pd-chip" style="--k:var(--red)"><b>{variants.filter(v=>v.stock<=0).length}</b> نافد</span>
    <span class="pd-chip" style="--k:var(--violet)"><b>{da(variants.reduce((s,v)=>s+v.stock*v.sale_price,0))}</b> قيمة البيع</span>
   </div>
  </div>
 </div>
 <div class="pd-main">
  <div class="pd-mx lq">
   <div class="pd-mx-head"><h3>المقاسات والألوان</h3><div class="pd-legend"><span class="g">متوفر</span><span class="a">منخفض</span><span class="r">نافد</span></div></div>
   {#if variants.length}
   <div class="pd-scroll"><div class="mx" style="grid-template-columns:96px repeat({colors.length},minmax(84px,1fr))">
    <span></span>
    {#each colors as c}<span class="mx-col"><i style="background:{hex(c)}"></i>{c||'بدون لون'}</span>{/each}
    {#each sizes as s}
     <span class="mx-row">{s}</span>
     {#each colors as c}
      {#if cellMap[s+'||'+c]}
       <button class="mx-cell {tn(cellMap[s+'||'+c][0])}" class:sel={cellMap[s+'||'+c][0].id===selV} on:click={()=>selV=cellMap[s+'||'+c][0].id} aria-label="{s} {c} : {cellMap[s+'||'+c][0].stock}"><b>{cellMap[s+'||'+c][0].stock}</b><small>{cellMap[s+'||'+c][0].sale_price}</small></button>
      {:else}<span class="mx-empty">—</span>{/if}
     {/each}
    {/each}
   </div></div>
   {#if dups.length}<div class="pd-dups"><span class="small muted">أنواع بنفس المقاس واللون:</span>{#each dups as v (v.id)}<button class="pb-dup" class:on={v.id===selV} on:click={()=>selV=v.id}>{v.label} · {v.color||'بدون لون'} · {v.stock}</button>{/each}</div>{/if}
   {:else}<p class="muted small">لا توجد أنواع بعد. أضف ألوانًا ومقاسات من الزر أعلاه.</p>{/if}
   {#if admin&&variants.length}
   <div class="pd-bulk">
    <span class="small muted">تعديل سريع للكل:</span>
    {#each BULK as b}<button class="pd-pill" class:on={bulk?.k===b[0]} on:click={()=>bulk=bulk?.k===b[0]?null:{k:b[0],val:''}}>{b[1]}</button>{/each}
    {#if bulk}<input class="pd-bulk-in" type="number" min="0" placeholder="القيمة" bind:value={bulk.val}><button class="btn sm" disabled={busy||bulk.val===''||+bulk.val<0} on:click={applyBulk}>تطبيق على {variants.length} نوع</button>{/if}
   </div>
   {/if}
  </div>
  <aside class="pd-side lq">
   {#if sel}
   <div class="sd-head"><i class="sd-dot" style="background:{hex(sel.color)}"></i><div class="grow"><b>{sel.label}</b><span class="small muted"> · {sel.color||'بدون لون'}</span></div><span class="chip sm {sel.stock<=0?'c-red':sel.stock<=sel.low_stock?'c-amber':'c-green'}">{sel.stock} قطعة</span></div>
   <div class="sd-grid">
    <label>المقاس<input bind:value={sel.label} disabled={!admin}></label>
    <label>اللون<input bind:value={sel.color} disabled={!admin}></label>
    {#if admin}<label>سعر الشراء<input type="number" min="0" bind:value={sel.purchase_price}></label>{/if}
    <label>سعر البيع<input type="number" min="0" bind:value={sel.sale_price} disabled={!admin}></label>
    <label>حد التنبيه<input type="number" min="0" bind:value={sel.low_stock} disabled={!admin}></label>
   </div>
   {#if admin}
   <div class="sd-profit"><span>ربح القطعة</span><b class:neg={sel.sale_price-sel.purchase_price<0}>{da(sel.sale_price-sel.purchase_price)}</b></div>
   <label class="pd-switch"><input type="checkbox" bind:checked={sel.active}><i></i> {sel.active?'نشط':'غير نشط'}</label>
   <button class="btn" disabled={busy} on:click={()=>saveVariant(product,sel)}><Icon name="check" size={15}/> حفظ هذا النوع</button>
   <div class="sd-stock">
    <h4>إضافة مخزون (شراء)</h4>
    <div class="sd-step"><button aria-label="أقل" on:click={()=>add.qty=Math.max(1,+add.qty-1)}><Icon name="minus" size={16}/></button><input type="number" min="1" bind:value={add.qty} aria-label="الكمية"><button aria-label="أكثر" on:click={()=>add.qty=+add.qty+1}><Icon name="plus" size={16}/></button></div>
    <div class="sd-grid"><label>سعر الشراء<input type="number" min="0" bind:value={add.cost}></label><label>ملاحظة<input bind:value={add.note} placeholder="اختياري"></label></div>
    <button class="btn quiet" disabled={busy||!(+add.qty>=1)} on:click={()=>addStock(sel)}><Icon name="coins" size={15}/> تأكيد الشراء</button>
   </div>
   {/if}
   <div class="sd-hist"><h4>آخر الحركات</h4>
    {#if hMoves===null}<p class="muted small">…</p>{:else}{#each hMoves.slice(0,8) as h}<p class="small"><span class="muted">{dt(h.created_at)}</span> · {h.kind==='purchase'?'شراء':h.kind==='sale'?'خروج':'إرجاع'} · <b>{h.qty}</b></p>{:else}<p class="muted small">لا توجد حركات</p>{/each}{/if}
   </div>
   {:else}<p class="muted small">اختر خانة من الجدول لعرض تفاصيلها.</p>{/if}
  </aside>
 </div>
 {:else}
 <div class="pp-tiles">
  <div class="pp-stat lq" style="--k:var(--green)"><span class="ic"><Icon name="stock" size={20}/></span><div><b>{all.reduce((s,v)=>s+v.stock,0)}</b><span>عدد القطع</span></div></div>
  <div class="pp-stat lq" style="--k:var(--amber)"><span class="ic"><Icon name="alert" size={20}/></span><div><b>{all.filter(v=>v.active&&v.stock<=v.low_stock).length}</b><span>مخزون منخفض</span></div></div>
  {#if admin}<div class="pp-stat lq" style="--k:var(--blue)"><span class="ic"><Icon name="coins" size={20}/></span><div><b>{da(all.reduce((s,v)=>s+v.stock*v.purchase_price,0))}</b><span>قيمة الشراء</span></div></div>{/if}
  <div class="pp-stat lq" style="--k:var(--violet)"><span class="ic"><Icon name="wallet" size={20}/></span><div><b>{da(all.reduce((s,v)=>s+v.stock*v.sale_price,0))}</b><span>قيمة البيع</span></div></div>
 </div>
 <div class="pp-bar lq">
  <label class="pp-search"><Icon name="search" size={17}/><input bind:value={search} placeholder="بحث بالاسم أو اللون أو المقاس" aria-label="بحث"/></label>
  <div class="pp-seg"><button class:on={!service} on:click={()=>service=''}>الكل</button>{#each $services as s}<button class:on={service===s.id} on:click={()=>service=s.id}>{s.name}</button>{/each}</div>
  <button class="pp-low" class:on={lowOnly} aria-pressed={lowOnly} on:click={()=>lowOnly=!lowOnly}>مخزون منخفض فقط</button>
  <button class="pp-ref" disabled={busy} aria-label="تحديث" on:click={()=>act(load)}><Icon name="refresh" size={17}/></button>
 </div>
 <div class="pp-grid">{#each filtered as p,i}<button class="pp-card lq" on:click={()=>{selected=p.id;}}>
   <div class="pp-thumb" style="--k:var(--{['violet','green','blue','orange','teal','amber'][i%6]})">{#if p.photo_url}<img src={p.photo_url} alt={p.name}>{:else}<span>{(p.name||'?').trim().charAt(0).toUpperCase()}</span>{/if}</div>
   <div class="pp-meta"><div class="pp-row"><b>{p.name}</b><span class="pp-svc" dir="ltr">{serviceName(p.service_id)}</span></div><span class="small muted">{p.variants.length} نوع</span></div>
   <div class="pp-row"><strong class="pp-qty">{p.variants.reduce((s,v)=>s+v.stock,0)}</strong><span class="small muted grow">قطعة</span>{#if p.variants.some(v=>v.active&&v.stock<=v.low_stock)}<span class="pp-flag red">منخفض</span>{/if}{#if !p.active}<span class="pp-flag">غير نشط</span>{/if}</div>
  </button>{:else}<p class="muted">لا توجد منتجات</p>{/each}</div>
 {/if}{#if err}<p class="notice bad small">{err}</p>{/if}
</section>
<style>
 .lq{background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.02));backdrop-filter:blur(22px) saturate(160%);-webkit-backdrop-filter:blur(22px) saturate(160%);border:1px solid rgba(255,255,255,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 20px 50px -24px rgba(0,0,0,.8)}
 .pp{display:grid;gap:20px}
 .pp-head{display:flex;align-items:center;gap:16px;padding:20px 24px;border-radius:28px;flex-wrap:wrap}
 .pp-ic{flex:none;width:54px;height:54px;border-radius:20px;display:grid;place-items:center;color:#04140B;background:linear-gradient(160deg,#3BD17D,#1E7A47);box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 10px 26px -8px rgba(47,164,99,.7)}
 .pp-head h2{margin:0;font-size:26px}
 .pp-head .btn,.pd-hero .btn{border-radius:999px}
 .pp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}
 .pp-stat{border-radius:24px;padding:18px 20px;display:flex;align-items:center;gap:14px}
 .pp-stat .ic{flex:none;width:46px;height:46px;border-radius:16px;display:grid;place-items:center;color:var(--k);background:color-mix(in srgb,var(--k) 14%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--k) 32%,transparent)}
 .pp-stat b{display:block;font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums}.pp-stat span{font-size:13px;color:var(--muted)}
 .pp-bar{border-radius:999px;padding:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .pp-search{flex:1 1 260px;display:flex;align-items:center;gap:10px;padding:0 16px;height:44px;border-radius:999px;background:rgba(0,0,0,.25);box-shadow:inset 0 1px 2px rgba(0,0,0,.4);color:var(--faint);margin:0}
 .pp-search input{flex:1;border:0;background:none;box-shadow:none;padding:0;height:44px}.pp-search input:focus{box-shadow:none}
 .pp-seg{display:flex;gap:4px;padding:4px;border-radius:999px;background:rgba(0,0,0,.25);flex-wrap:wrap}
 .pp-seg button{height:36px;padding:0 16px;border-radius:999px;border:0;background:transparent;color:var(--text);font-size:13px}
 .pp-seg button.on{color:#04140B;font-weight:700;background:linear-gradient(180deg,#6FE3A0,#2FA463)}
 .pp-low{height:44px;padding:0 16px;border-radius:999px;border:0;font-size:13px;color:#FFD58A;background:rgba(251,191,36,.10);box-shadow:inset 0 0 0 1px rgba(251,191,36,.28)}
 .pp-low.on{background:rgba(251,191,36,.25)}
 .pp-ref{width:44px;height:44px;border-radius:50%;border:0;display:grid;place-items:center;color:var(--text);background:rgba(255,255,255,.06)}
 .pp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:18px}
 .pp-card{display:flex;flex-direction:column;gap:12px;text-align:right;padding:14px;border-radius:28px;color:inherit;transition:transform .2s}
 .pp-card:hover{transform:translateY(-3px)}
 .pp-thumb{height:160px;border-radius:20px;display:grid;place-items:center;overflow:hidden;background:linear-gradient(150deg,color-mix(in srgb,var(--k) 45%,transparent),color-mix(in srgb,var(--k) 8%,transparent));box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 0 0 1px rgba(255,255,255,.06)}
 .pp-thumb span{font-size:56px;font-weight:800;color:rgba(255,255,255,.85)}
 .pp-thumb img{width:100%;height:100%;object-fit:contain}
 .pp-meta{display:grid;gap:4px;padding:0 6px}
 .pp-row{display:flex;align-items:center;gap:8px;padding:0 6px}.pp-meta .pp-row{padding:0}
 .pp-row b{flex:1;font-size:16px;min-width:0}
 .pp-svc{padding:3px 10px;border-radius:999px;font-size:11px;background:rgba(255,255,255,.08);color:var(--muted)}
 .pp-qty{font-size:26px;font-weight:800;color:var(--accent2);font-variant-numeric:tabular-nums}
 .pp-flag{padding:4px 10px;border-radius:999px;font-size:11px;background:rgba(255,255,255,.08);color:var(--muted)}
 .pp-flag.red{background:rgba(240,90,90,.16);color:#FFB4B4;box-shadow:inset 0 0 0 1px rgba(240,90,90,.35)}
 .pd-hero{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap;padding:20px;border-radius:28px}
 .pd-photo{flex:none;width:120px;display:grid;gap:8px;justify-items:center}
 .pd-photo img{width:120px;height:120px;object-fit:contain;border-radius:20px;background:rgba(0,0,0,.25)}
 .pd-ph-empty{width:120px;height:120px;border-radius:20px;background:rgba(0,0,0,.25);display:grid;place-items:center;color:var(--faint)}
 .pd-upload{font-size:11.5px;display:flex;align-items:center;gap:5px;justify-content:center;padding:7px 10px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid var(--line);cursor:pointer}
 .pd-upload input{display:none}
 .pd-info{min-width:240px;display:grid;gap:12px}
 .pd-name{font-size:22px;font-weight:800;padding:9px 14px}
 .pd-switch{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--muted);cursor:pointer}
 .pd-switch input{position:absolute;opacity:0;width:0;height:0}
 .pd-switch i{width:40px;height:23px;border-radius:999px;background:rgba(255,255,255,.12);position:relative;transition:background .2s}
 .pd-switch i::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:17px;height:17px;border-radius:50%;background:#fff;transition:inset-inline-start .2s}
 .pd-switch input:checked+i{background:linear-gradient(180deg,#6FE3A0,#2FA463)}
 .pd-switch input:checked+i::after{inset-inline-start:20px}
 .pd-switch input:focus-visible+i{outline:2px solid var(--accent2);outline-offset:2px}
 .pd-sum{display:flex;gap:8px;flex-wrap:wrap}
 .pd-chip{padding:7px 14px;border-radius:999px;font-size:12.5px;color:var(--muted);background:color-mix(in srgb,var(--k) 12%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--k) 30%,transparent)}
 .pd-chip b{color:var(--k);font-size:15px;font-variant-numeric:tabular-nums}
 .pd-main{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px;align-items:start;direction:ltr}
 .pd-main>*{direction:rtl}
 .pd-mx,.pd-side{border-radius:28px;padding:20px;display:grid;gap:16px}
 .pd-mx-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 .pd-mx-head h3,.pd-side h4{margin:0}
 .pd-legend{display:flex;gap:6px;font-size:11.5px}
 .pd-legend span{padding:3px 10px;border-radius:999px}
 .pd-legend .g,.mx-cell.green{--k:52,211,153}.pd-legend .a,.mx-cell.amber{--k:251,191,36}.pd-legend .r,.mx-cell.red{--k:240,90,90}
 .pd-legend span{color:rgb(var(--k));background:rgba(var(--k),.14)}
 .pd-scroll{overflow-x:auto;padding-bottom:4px}
 .mx{display:grid;gap:8px;align-items:center;min-width:max-content;width:100%}
 .mx-col{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
 .mx-col i{width:26px;height:26px;border-radius:50%;box-shadow:inset 0 -3px 6px rgba(0,0,0,.35),inset 0 2px 3px rgba(255,255,255,.45)}
 .mx-row{font-weight:700;font-size:13px;white-space:nowrap}
 .mx-empty{text-align:center;color:var(--faint)}
 .mx-cell{height:62px;border-radius:18px;border:0;display:grid;place-items:center;align-content:center;gap:1px;color:rgb(var(--k));background:rgba(var(--k),.12);box-shadow:inset 0 0 0 1px rgba(var(--k),.30);transition:transform .15s}
 .mx-cell:hover{transform:translateY(-2px)}
 .mx-cell.sel{box-shadow:inset 0 0 0 2px rgb(var(--k)),0 8px 22px -8px rgba(var(--k),.7);background:rgba(var(--k),.24)}
 .mx-cell.off{--k:156,163,175;opacity:.55}
 .mx-cell b{font-size:20px;font-variant-numeric:tabular-nums}.mx-cell small{font-size:11px;color:var(--muted)}
 .pd-dups{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
 .pb-dup{padding:5px 12px;border-radius:999px;border:0;font-size:12px;color:var(--text);background:rgba(255,255,255,.07)}.pb-dup.on{box-shadow:inset 0 0 0 1.5px #5CC98A}
 .pd-bulk{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}
 .pd-pill{height:36px;padding:0 16px;border-radius:999px;border:0;font-size:13px;color:var(--text);background:rgba(255,255,255,.07)}
 .pd-pill.on{color:#04140B;font-weight:700;background:linear-gradient(180deg,#6FE3A0,#2FA463)}
 .pd-bulk-in{width:120px;border-radius:999px;height:36px}
 .sd-head{display:flex;align-items:center;gap:12px}
 .sd-dot{width:34px;height:34px;border-radius:50%;flex:none;box-shadow:inset 0 -4px 8px rgba(0,0,0,.35),inset 0 2px 4px rgba(255,255,255,.45)}
 .sd-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
 .sd-grid label{display:grid;gap:5px;font-size:12px;color:var(--muted);margin:0}
 .sd-profit{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:16px;background:rgba(52,211,153,.10);font-size:13px}
 .sd-profit b{color:#6FE3A0}.sd-profit b.neg{color:#FFB4B4}
 .sd-stock{display:grid;gap:10px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}
 .sd-step{display:flex;align-items:center;gap:8px}
 .sd-step button{width:42px;height:42px;border-radius:50%;border:0;display:grid;place-items:center;color:var(--text);background:rgba(255,255,255,.08)}
 .sd-step input{text-align:center;font-size:18px;font-weight:700;flex:1;min-width:0}
 .sd-hist{display:grid;gap:4px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}
 .sd-hist p{margin:0}
 @media(max-width:960px){.pd-main{grid-template-columns:1fr}}
 @media(prefers-reduced-motion:reduce){.pp-card,.mx-cell,.pd-switch i,.pd-switch i::after{transition:none}}
 .chip.sm{padding:2px 8px;font-size:11.5px}
</style>
