<script>
 import {stockTick,invalidateOperational} from '../lib/operationSync.js';
 import {rpc,viewRpc,errMsg,sb} from '../lib/sb.js';import {services,me} from '../lib/store.js';import {da,dt} from '../lib/fmt.js';import {onMount} from 'svelte';import ProductBatch from './ProductBatch.svelte';import Icon from './Icon.svelte';
 let list=[],search='',service='',lowOnly=false,selected='',batch=false,busy=false,err='',purchase={},history=null;
 $: admin=$me?.role==='admin';
 $: product=list.find(p=>p.id===selected);
 $: filtered=list.filter(p=>(!service||p.service_id===service)&&(!search||[p.name,...p.variants.flatMap(v=>[v.label,v.color])].join(' ').toLowerCase().includes(search.toLowerCase()))&&(!lowOnly||p.variants.some(v=>v.active&&v.stock<=v.low_stock)));
 $: all=list.flatMap(p=>p.variants);
 $: serviceName=id=>$services.find(s=>s.id===id)?.name||id;
 async function load(){list=await viewRpc('dtf_manual_catalog',{p_service:null});}
 async function act(fn){if(busy)return;busy=true;err='';try{await fn();await load();}catch(e){err=errMsg(e);}finally{busy=false;}}
 $: $stockTick,load().catch(e=>{err=errMsg(e)});
 function uploadPhoto(p,file){return act(async()=>{if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('اختر صورة JPG أو PNG أو WebP حتى 5 MB');const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file.type];const path=p.id+'/'+crypto.randomUUID()+'.'+ext;const {error}=await sb.storage.from('dtf-catalog').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;const url=sb.storage.from('dtf-catalog').getPublicUrl(path).data.publicUrl;await rpc('dtf_product_photo_set',{p_id:p.id,p_url:url});});}
 function save(p){return act(()=>rpc('dtf_product_save',{p_id:p.id,p_service:p.service_id,p_name:p.name,p_active:p.active}));}
 function saveVariant(p,v){return act(()=>rpc('dtf_variant_save',{p_id:v.id,p_product:p.id,p_label:v.label,p_color:v.color||'',p_purchase:+v.purchase_price,p_sale:+v.sale_price,p_low:+v.low_stock,p_active:v.active}));}
 function stock(v){const x=purchase[v.id];return act(async()=>{await rpc('dtf_product_stock_in',{p_variant:v.id,p_qty:+x.qty,p_unit_cost:+x.cost,p_note:x.note||null});purchase={...purchase,[v.id]:null};});}
 function hist(v){return act(async()=>{history={id:v.id,title:v.label+' '+(v.color||''),moves:await rpc('dtf_product_stock_history',{p_variant:v.id})};});}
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
 <button class="btn quiet" on:click={()=>{selected='';history=null;}}><Icon name="back" size={16}/> رجوع إلى المنتجات</button>
 <div class="pd-top">
  <div class="pd-photo">{#if product.photo_url}<img src={product.photo_url} alt={product.name}>{:else}<span class="pd-ph-empty"><Icon name="image" size={26}/></span>{/if}
   {#if admin}<label class="pd-upload"><Icon name="image" size={14}/> {product.photo_url?'تغيير الصورة':'رفع صورة'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} on:change={e=>uploadPhoto(product,e.currentTarget.files[0])}></label>{#if product.photo_url}<button class="btn quiet sm" disabled={busy} on:click={()=>act(()=>rpc('dtf_product_photo_set',{p_id:product.id,p_url:null}))}>إزالة</button>{/if}{/if}
  </div>
  <div class="grow pd-info">
   <input class="pd-name" bind:value={product.name} disabled={!admin}>
   <div class="row wrap"><span class="chip c-blue">{serviceName(product.service_id)}</span><label class="pd-active"><input type="checkbox" bind:checked={product.active} disabled={!admin}> نشط</label>{#if admin}<button class="btn quiet sm" disabled={busy} on:click={()=>save(product)}><Icon name="check" size={14}/> حفظ المنتج</button>{/if}</div>
  </div>
 </div>
 <div class="table-wrap"><table><thead><tr><th>المقاس</th><th>اللون</th><th>المخزون</th>{#if admin}<th>الشراء</th>{/if}<th>البيع</th><th>حد التنبيه</th><th>إدارة</th></tr></thead><tbody>
 {#each product.variants as v (v.id)}<tr><td><input bind:value={v.label} disabled={!admin}></td><td><input bind:value={v.color} disabled={!admin}></td><td><b class="chip sm {v.stock<=v.low_stock?'c-red':'c-green'}">{v.stock}</b></td>{#if admin}<td><input type="number" min="0" bind:value={v.purchase_price}></td>{/if}<td><input type="number" min="0" bind:value={v.sale_price} disabled={!admin}></td><td><input type="number" min="0" bind:value={v.low_stock} disabled={!admin}></td><td>{#if admin}<div class="pd-actions"><label class="pd-active"><input type="checkbox" bind:checked={v.active}> نشط</label><button class="m-ic" title="حفظ" disabled={busy} on:click={()=>saveVariant(product,v)}><Icon name="check" size={15}/></button><button class="m-ic" title="شراء" on:click={()=>purchase={...purchase,[v.id]:{qty:1,cost:v.purchase_price,note:''}}}><Icon name="coins" size={15}/></button><button class="m-ic" title="السجل" on:click={()=>hist(v)}><Icon name="clock" size={15}/></button></div>{/if}</td></tr>
 {#if purchase[v.id]}<tr><td colspan={admin?7:6}><div class="row wrap"><label>الكمية<input type="number" min="1" bind:value={purchase[v.id].qty}></label><label>سعر الشراء<input type="number" min="0" bind:value={purchase[v.id].cost}></label><input bind:value={purchase[v.id].note} placeholder="ملاحظة"><button class="btn" disabled={busy} on:click={()=>stock(v)}><Icon name="check" size={15}/> تأكيد الشراء</button></div></td></tr>{/if}{/each}</tbody></table></div>
 {#if history}<div class="card"><div class="row between"><h3>سجل {history.title}</h3><button class="btn quiet sm" on:click={()=>history=null}>إغلاق</button></div>{#each history.moves as h}<p class="small">{dt(h.created_at)} · {h.kind==='purchase'?'شراء':h.kind==='sale'?'خروج':'إرجاع'} · {h.qty}</p>{:else}<p class="muted small">لا توجد حركات</p>{/each}</div>{/if}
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
 <div class="pp-grid">{#each filtered as p,i}<button class="pp-card lq" on:click={()=>{selected=p.id;history=null;}}>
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
 .pp-head .btn,.pd-top .btn{border-radius:999px}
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
 .pd-top{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
 .pd-photo{flex:none;width:120px;display:grid;gap:8px;justify-items:center}
 .pd-photo img{width:120px;height:120px;object-fit:contain;border-radius:20px;background:var(--card2)}
 .pd-ph-empty{width:120px;height:120px;border-radius:20px;background:var(--card2);display:grid;place-items:center;color:var(--faint)}
 .pd-upload{font-size:11.5px;display:flex;align-items:center;gap:5px;justify-content:center;padding:7px 10px;border-radius:999px;background:var(--card2);border:1px solid var(--line);cursor:pointer}
 .pd-upload input{display:none}
 .pd-info{min-width:220px;display:grid;gap:9px}
 .pd-name{font-size:19px;font-weight:800;padding:9px 12px}
 .pd-active{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}
 .pd-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
 .m-ic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:var(--card2);border:1px solid var(--line);color:var(--muted);flex:none}
 .m-ic:hover{color:var(--accent2);border-color:var(--accent)}
 .chip.sm{padding:2px 8px;font-size:11.5px}
 @media(prefers-reduced-motion:reduce){.pp-card{transition:none}}
</style>
