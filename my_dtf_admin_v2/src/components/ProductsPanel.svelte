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
 <div class="pp-head">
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
 <div class="grid g2 pp-tiles"><div class="tile k-green"><span class="ic"><Icon name="stock" size={19}/></span><b class="v">{all.reduce((s,v)=>s+v.stock,0)}</b><span class="l">عدد القطع</span></div><div class="tile k-amber"><span class="ic"><Icon name="alert" size={19}/></span><b class="v">{all.filter(v=>v.active&&v.stock<=v.low_stock).length}</b><span class="l">مخزون منخفض</span></div>{#if admin}<div class="tile k-blue"><span class="ic"><Icon name="coins" size={19}/></span><b class="v">{da(all.reduce((s,v)=>s+v.stock*v.purchase_price,0))}</b><span class="l">قيمة الشراء</span></div>{/if}<div class="tile k-violet"><span class="ic"><Icon name="wallet" size={19}/></span><b class="v">{da(all.reduce((s,v)=>s+v.stock*v.sale_price,0))}</b><span class="l">قيمة البيع</span></div></div>
 <div class="pp-bar row wrap"><div class="tm-search grow"><Icon name="search" size={16}/><input class="grow" bind:value={search} placeholder="بحث بالاسم أو اللون أو المقاس"/></div><select bind:value={service}><option value="">كل الخدمات</option>{#each $services as s}<option value={s.id}>{s.name}</option>{/each}</select><label class="pp-sw"><input type="checkbox" bind:checked={lowOnly}> مخزون منخفض</label><button class="btn quiet" disabled={busy} on:click={()=>act(load)}><Icon name="refresh" size={16}/> تحديث</button></div>
 <div class="pp-grid">{#each filtered as p}<button class="pp-card" on:click={()=>{selected=p.id;history=null;}}>
   <div class="pp-thumb">{#if p.photo_url}<img src={p.photo_url} alt={p.name}>{:else}<Icon name="image" size={22}/>{/if}</div>
   <div class="grow pp-meta"><b>{p.name}</b><span class="tiny muted">{serviceName(p.service_id)} · {p.variants.length} نوع</span></div>
   <strong class="pp-qty">{p.variants.reduce((s,v)=>s+v.stock,0)}</strong>
   <div class="row wrap pp-flags">{#if p.variants.some(v=>v.active&&v.stock<=v.low_stock)}<span class="chip sm c-red">مخزون منخفض</span>{/if}{#if !p.active}<span class="chip sm c-gray">غير نشط</span>{/if}</div>
  </button>{:else}<p class="muted">لا توجد منتجات</p>{/each}</div>
 {/if}{#if err}<p class="notice bad small">{err}</p>{/if}
</section>
<style>
 .pp-head{display:flex;align-items:center;gap:12px;margin-bottom:14px}
 .pp-ic{flex:none;width:42px;height:42px;border-radius:14px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent2)}
 .pp-head h2{margin:0;font-size:18px}
 .pd-top{display:flex;gap:16px;align-items:flex-start;margin:12px 0;flex-wrap:wrap}
 .pd-photo{flex:none;width:120px;display:grid;gap:8px;justify-items:center}
 .pd-photo img{width:120px;height:120px;object-fit:contain;border-radius:16px;background:var(--card2)}
 .pd-ph-empty{width:120px;height:120px;border-radius:16px;background:var(--card2);display:grid;place-items:center;color:var(--faint)}
 .pd-upload{font-size:11.5px;display:flex;align-items:center;gap:5px;justify-content:center;padding:7px 10px;border-radius:10px;background:var(--card2);border:1px solid var(--line);cursor:pointer}
 .pd-upload input{display:none}
 .pd-info{min-width:220px;display:grid;gap:9px}
 .pd-name{font-size:19px;font-weight:800;padding:9px 12px}
 .pd-active{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}
 .pd-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
 .m-ic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:var(--card2);border:1px solid var(--line);color:var(--muted);flex:none}
 .m-ic:hover{color:var(--accent2);border-color:var(--accent)}
 .chip.sm{padding:2px 8px;font-size:11.5px}

 .pp-tiles{margin:14px 0}
 .pp-bar{margin:12px 0;align-items:center}
 .pp-sw{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);white-space:nowrap}
 .tm-search{display:flex;align-items:center;gap:9px;padding:0 13px;border-radius:13px;background:var(--bg2);border:1px solid var(--line);color:var(--faint)}
 .tm-search:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
 .tm-search input{border:0;background:none;padding:11px 0;box-shadow:none}.tm-search input:focus{box-shadow:none}

 .pp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:12px}
 .pp-card{display:flex;flex-direction:column;align-items:flex-start;gap:9px;text-align:right;padding:14px;border-radius:18px;background:var(--card2);border:1px solid var(--line2);color:inherit;transition:transform .15s,border-color .15s}
 .pp-card:hover{transform:translateY(-2px);border-color:var(--accent)}
 .pp-thumb{width:100%;height:86px;border-radius:13px;background:var(--card3);display:grid;place-items:center;color:var(--faint);overflow:hidden}
 .pp-thumb img{width:100%;height:100%;object-fit:contain}
 .pp-meta{min-width:0;display:grid;gap:2px}.pp-meta b{font-size:14.5px}
 .pp-qty{font-size:22px;font-weight:800;color:var(--accent2)}
 .pp-flags{gap:6px}
</style>
