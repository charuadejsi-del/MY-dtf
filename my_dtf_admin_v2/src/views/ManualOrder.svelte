<script>
 import Icon from '../components/Icon.svelte';
 import BinPicker from '../components/BinPicker.svelte';
 let redBins=[];
 import {rpc,sb,errMsg} from '../lib/sb.js';
 import {openSmartDrawer} from '../lib/smartDrawer.js';
 import {services,toast,liveTick} from '../lib/store.js';
 import {manualUpload} from '../lib/manualUploads.js';
 import {printManual,manualPrinter,saveManualPrinter} from '../lib/manualPrint.js';
 import {da} from '../lib/fmt.js';
 import {COLORS,PRESETS,sizesFor} from '../lib/productPresets.js';
 import {onMount} from 'svelte';
 export let onClose=()=>{};
 export let acceptedQuote=null;
 export let onCreated=()=>{};
 let step=1, query='', clients=[], client=null,name='',phone='', type='print',service='dtf',catalog=[],lines=[],length=1,override='',quote=null,paid=0,method='cash',promise='',hour='16:00',needsDesign=false,note='',files=[],uploaded=[],draft=null,busy=false,progress='',error='',result=null,printers=[],device=manualPrinter();
 $: variants=catalog.filter(p=>p.active).flatMap(p=>p.variants.filter(v=>v.active).map(v=>({...v,product:p.name,productId:p.id})));
 $: total=type==='print'?(override!=null&&override!==''?+override:+(quote?.print_amount||0)):lines.reduce((s,x)=>{const v=variants.find(v=>v.id===x.variant_id);return s+(+x.quantity||0)*((x.origin==='workshop'?+(v?.sale_price||0):0)+(+x.print_price||0)+(+x.press_price||0))},0);
 $: remaining=Math.max(0,total-(+paid||0));
 async function work(fn){if(busy)return;busy=true;error='';try{await fn();}catch(e){error=errMsg(e);}finally{busy=false;}}
 onMount(async()=>{try{printers=await window.mydtfSlips?.printers()||[];}catch(_){}
 if(acceptedQuote)await work(async()=>{
  const q=acceptedQuote;client={id:q.client_id,full_name:q.client_name,client_code:q.client_code};step=2;type='products';service=q.service_id;
  catalog=await rpc('dtf_manual_catalog',{p_service:service});
  lines=q.items.map(x=>({variant_id:x.variant_id,origin:x.origin,product_name:x.product_name,variant_name:x.variant_name,catalog_product:'',custom_size:'',custom_color:'',quantity:x.quantity,print_price:0,press_price:0,press_required:true}));
  needsDesign=q.items.some(x=>x.design!=='ready');const time=new Date(Date.parse(q.promised_at)+3600000).toISOString();promise=time.slice(0,10);hour=time.slice(11,16);
  note=[q.note,q.offer_note,...q.items.map(x=>x.product_name+' · '+x.placement+' · '+x.design)].filter(Boolean).join('\n');
 });
 });
 function search(){return work(async()=>{clients=await rpc('dtf_counter_search_clients',{p_query:query});});}
 function pick(c){client=c;step=2;}
 function newClient(){return work(async()=>pick(await rpc('dtf_counter_create_client',{p_name:name,p_phone:phone})));}
 function loadCatalog(){return work(async()=>{catalog=await rpc('dtf_manual_catalog',{p_service:service});lines=[];quote=null;});}
 function calculate(){return work(async()=>{const r=await rpc('dtf_price',{p_length_cm:type==='products'?null:+length*100,p_client:client.id,p_service:service});quote=r[0];});}
 function add(){lines=[...lines,{variant_id:variants[0]?.id||'',origin:variants.length?'workshop':'customer',product_name:'',variant_name:'',catalog_product:'',custom_size:'',custom_color:'',quantity:1,print_price:0,press_price:0,press_required:true}];}
 function chooseFiles(e){if(draft)return;files=[...e.currentTarget.files];uploaded=[];}
 async function submit(){await work(async()=>{
  if(!files.length||!client||(type==='print'&&!(+length>0)))throw new Error('أكمل البيانات وارفع الملفات');
  if(type==='print'&&(override==null||override==='')&&!quote)throw new Error('احسب السعر أولاً');
  if(type==='products'&&!redBins.length)throw Error('اختر صندوقاً أحمر قبل التأكيد');
  if(type==='products'&&(!lines.length||!promise))throw new Error('حدد المنتجات والموعد');
  if(type==='products'){const used={};for(const x of lines){if(!Number.isInteger(+x.quantity)||+x.quantity<=0)throw Error('كمية غير صحيحة');if(x.origin==='workshop'){const v=variants.find(v=>v.id===x.variant_id);used[x.variant_id]=(used[x.variant_id]||0)+ +x.quantity;if(!v||used[x.variant_id]>v.stock)throw Error('المخزون غير كافٍ');}else if(!x.variant_id&&(!x.product_name.trim()||!x.variant_name.trim()))throw Error('حدد اسم ومقاس سلعة الزبون');}}
  if(acceptedQuote&&Math.abs(total-Number(acceptedQuote.amount))>0.005)throw Error('إجمالي الطلبية يجب أن يطابق العرض المقبول: '+da(acceptedQuote.amount));
  if(String(paid).trim()===''||!Number.isFinite(+paid)||!(+paid>=0)||+paid>total)throw new Error('المبلغ غير صحيح');
  if(type==='products'&&lines.some(x=>String(x.print_price).trim()===''||String(x.press_price).trim()===''||!Number.isFinite(+x.print_price)||!Number.isFinite(+x.press_price)||+x.print_price<0||+x.press_price<0))throw Error('أدخل أسعاراً صحيحة');
  if(!draft)draft=await rpc('dtf_manual_begin',{p_client:client.id});
  for(let i=0;i<files.length;i++){if(uploaded.includes(i))continue;await manualUpload(draft,files[i],p=>progress=files[i].name+' · '+p+'%');uploaded=[...uploaded,i];}
  const common={p_draft:draft,p_service:service,p_length_cm:type==='products'?null:+length*100,p_paid:+paid,p_method:method,p_note:note||null};
  result=type==='print'?await rpc('dtf_counter_create_print_order',{...common,p_override:(override==null||override==='')?null:+override}):await rpc('dtf_bin_create_product_order',{...common,p_bins:redBins,p_items:lines.map(x=>({...x,quantity:+x.quantity,print_price:+x.print_price,press_price:+x.press_price})),p_promised:new Date(promise+'T'+hour+':00+01:00').toISOString(),p_needs_design:needsDesign});
  step=4;liveTick.update(n=>n+1);toast('تم تسجيل الطلبية');
  if(common.p_method==='cash'&&common.p_paid>0&&result?.id)await openSmartDrawer('manual_order',result.id);
  if(acceptedQuote){try{await rpc('dtf_staff_quote_link',{p_id:acceptedQuote.id,p_code:result.code});onCreated(result);}catch(e){error='تم إنشاء الطلبية MD'+result.code+' — اربط العرض يدوياً: '+errMsg(e);}}
  
 });}
 function printAgain(){return work(()=>printManual(result,device));}

 const zones={front:'الأمام',heart:'جهة القلب',back:'الظهر',right_sleeve:'الكم الأيمن',left_sleeve:'الكم الأيسر',neck:'الرقبة',other:'مكان آخر'};
 async function openDesign(path){try{const {data,error:e}=await sb.storage.from('dtf-images').createSignedUrl(path,300);if(e)throw e;window.open(data.signedUrl,'_blank','noopener')}catch(e){error=errMsg(e)}}
</script>
<div class="card nx-manual" dir="rtl">
 <div class="row between"><h2>إدخال طلبية يدوية</h2><button class="btn quiet" disabled={busy} on:click={onClose}>إغلاق</button></div>
 <div class="nx-steps">{#each [['user','الزبون'],['stock','الطلبية والملفات'],['wallet','الدفع'],['check','التأكيد']] as s,i}<div class:active={step===i+1} class:done={step>i+1}><span><Icon name={step>i+1?'check':s[0]} size={19}/></span><b>{i+1} · {s[1]}</b></div>{/each}</div>
 {#if acceptedQuote}<div class="notice">عرض مقبول: {da(acceptedQuote.amount)} — أدخل توزيع سعر الطباعة والضغط المطابق، وارفع ملفات الإنتاج قبل التأكيد.</div>{#each acceptedQuote.items||[] as x}<h4>{x.product_name} · {x.variant_name}</h4>{#each x.designs||[] as d}<div class="card" style="margin:8px 0"><b>{zones[d.zone]||d.zone} · {d.name}</b>{#if d.width_cm&&d.height_cm}<p class="small">{d.width_cm} × {d.height_cm} سم</p>{/if}{#if d.note}<p class="small">{d.note}</p>{/if}<button class="btn quiet sm" on:click={()=>openDesign(d.path)}>فتح التصميم</button></div>{/each}{/each}{/if}
 {#if step===1}
 <form on:submit|preventDefault={search}><div class="row"><input class="grow" bind:value={query} placeholder="الاسم، الهاتف أو رمز الزبون"><button class="btn" disabled={busy}>بحث</button></div></form>
 {#each clients as c}<button class="btn quiet block" on:click={()=>pick(c)}>{c.full_name} · {c.phone} · {c.client_code}</button>{/each}
 <h3>زبون جديد</h3><input bind:value={name} placeholder="الاسم الكامل"><input bind:value={phone} placeholder="رقم الهاتف" dir="ltr"><button class="btn block" disabled={busy} on:click={newClient}>إضافة الزبون</button>
 {:else if step===2}
 <p>{client.full_name} · {client.client_code}</p>
 <div class="row wrap nx-types"><button class="btn {type==='print'?'':'quiet'}" on:click={()=>{type='print';lines=[];}}><Icon name="machine" size={22}/> طباعة فقط</button><button class="btn {type==='products'?'':'quiet'}" on:click={()=>{type='products';loadCatalog();}}><Icon name="stock" size={22}/> طباعة المنتجات</button></div>
 <label>الخدمة<select bind:value={service} on:change={()=>{quote=null;override='';if(type==='products')loadCatalog();}}>{#each $services.filter(s=>s.active) as s}<option value={s.id}>{s.name}</option>{/each}</select></label>
 {#if type==='print'}
 <label>الطول بالمتر<input type="text" inputmode="decimal" dir="ltr" bind:value={length} on:input={()=>quote=null}></label>
 <button class="btn quiet" on:click={calculate} disabled={busy}>احسب السعر</button>{#if quote}<p>السعر المقترح: {da(quote.print_amount)}</p>{/if}
 <label>السعر اليدوي (اختياري)<input type="text" inputmode="decimal" dir="ltr" bind:value={override}></label>
 {:else}
 <label><input type="checkbox" bind:checked={needsDesign}> يحتاج تصميم</label>
 <div class="manual-grid"><label>تاريخ الاستلام<input type="date" bind:value={promise}></label><label>ساعة الاستلام<input type="time" bind:value={hour}></label></div>
 {#if catalog.length}<div class="nx-catalog">{#each catalog.filter(p=>p.active) as p}<button class="nx-product" disabled={busy||!p.variants.some(v=>v.active&&v.stock>0)} on:click={()=>{const v=p.variants.find(v=>v.active&&v.stock>0);if(v){add();lines[lines.length-1]={...lines[lines.length-1],origin:'workshop',catalog_product:p.id,variant_id:v.id};lines=[...lines];}}}>{#if p.photo_url}<img src={p.photo_url} alt={p.name} loading="lazy"/>{:else}<div class="nx-product-fallback"><Icon name="stock" size={30}/></div>{/if}<b>{p.name}</b><span class="tiny muted">{p.variants.filter(v=>v.active).reduce((n,v)=>n+(+v.stock||0),0)} قطعة متاحة</span><span class="green small">+ إضافة إلى الطلبية</span></button>{/each}</div>{/if}
 {#each lines as x,i}
 <div class="card nx-line"><div class="row between"><b>المنتج {i+1}</b><span class="chip c-green">{x.origin==='workshop'?'المخزون':'سلعة الزبون'}</span></div>
 <label>مصدر السلعة<select bind:value={x.origin} on:change={()=>{x.variant_id=x.origin==='workshop'?(variants[0]?.id||''):'';}}><option value="workshop">سلعة الورشة</option><option value="customer">سلعة الزبون</option></select></label>
 {#if x.origin==='workshop'}<label>المنتج<select bind:value={x.catalog_product} on:change={()=>x.variant_id=''}><option value="">جميع المنتجات</option>{#each catalog.filter(p=>p.active) as p}<option value={p.id}>{p.name}</option>{/each}</select></label><label>المقاس واللون من المخزون<select bind:value={x.variant_id}><option value="">اختر المنتج</option>{#each variants.filter(v=>!x.catalog_product||v.productId===x.catalog_product) as v}<option value={v.id} disabled={v.stock<=0}>{v.product} · {v.label} · {v.color||''} · باقي {v.stock}</option>{/each}</select></label>
 {:else}<label>سلعة الزبون (حتى خارج الكتالوج)<select bind:value={x.variant_id}><option value="">منتج خاص / غير موجود في المخزون</option>{#each variants as v}<option value={v.id}>{v.product} · {v.label} · {v.color||''}</option>{/each}</select></label>{#if !x.variant_id}<label>اسم المنتج<input bind:value={x.product_name} list="customer-products"></label><datalist id="customer-products">{#each ['Tote Bag','T-shirt','Casquette','Gilet','Stylo','Agenda','Mug'] as p}<option value={p}/>{/each}</datalist><div class="manual-grid"><label>المقاس<input list={'sizes-'+i} bind:value={x.custom_size} on:input={()=>x.variant_name=[x.custom_size,x.custom_color].filter(Boolean).join(' · ')}><datalist id={'sizes-'+i}>{#each sizesFor(x.product_name) as s}<option value={s}/>{/each}</datalist></label><label>اللون<input list={'colors-'+i} bind:value={x.custom_color} on:input={()=>x.variant_name=[x.custom_size,x.custom_color].filter(Boolean).join(' · ')}><datalist id={'colors-'+i}>{#each COLORS as c}<option value={c[0]}/>{/each}</datalist></label></div>{/if}<p class="green">سعر السلعة 0 دج — لا خصم من المخزون</p>{/if}
 <div class="manual-grid"><label>الكمية<input type="text" inputmode="numeric" dir="ltr" bind:value={x.quantity}></label>
 <label>سعر الطباعة للقطعة<input type="text" inputmode="decimal" dir="ltr" bind:value={x.print_price}></label>
 <label><input type="checkbox" bind:checked={x.press_required} on:change={()=>{if(!x.press_required)x.press_price=0;}}> يحتاج ضغط</label><label>سعر الضغط للقطعة<input type="text" inputmode="decimal" dir="ltr" bind:value={x.press_price} disabled={!x.press_required}></label>
 </div><p class="green">إجمالي السطر: {da((+x.quantity||0)*((x.origin==='workshop'?+(variants.find(v=>v.id===x.variant_id)?.sale_price||0):0)+(+x.print_price||0)+(+x.press_price||0)))}</p><button class="btn danger sm" on:click={()=>lines=lines.filter((_,j)=>i!==j)}>حذف</button>
 </div>{/each}
 <button class="btn quiet block" on:click={add} disabled={busy}>إضافة منتج</button>
 {/if}
 <label>الملفات<input type="file" multiple accept=".tif,.tiff,.png,.pdf,.psd,.ai,.jpg,.jpeg,.webp" on:change={chooseFiles}></label>
 <label>ملاحظة<textarea bind:value={note}></textarea></label>
 <div class="tile"><b>الإجمالي: {da(total)}</b></div><button class="btn block" disabled={busy||!files.length} on:click={()=>{if(type==='products'&&(!lines.length||!promise||!hour||Date.parse(promise+'T'+hour+':00+01:00')<=Date.now())){error='حدد المنتجات وموعد الاستلام القادم';return;}error='';step=3;}}>التالي — الدفع</button>
 {:else if step===3}
 {#if type==='products'}<BinPicker color="red" bind:selected={redBins} suggest={true} disabled={busy}/>{/if}
 <div class="tile"><b>الإجمالي: {da(total)}</b><p>الباقي: {da(remaining)}</p></div>
 <label>{type==='products'?'العربون (اختياري)':'المدفوع'}<input type="text" inputmode="decimal" dir="ltr" bind:value={paid}></label>
 <button class="btn quiet" disabled={busy} on:click={()=>paid=total}>دفع كامل</button>
 <select bind:value={method}><option value="cash">نقداً</option><option value="transfer">تحويل</option><option value="other">أخرى</option></select>
 {#if type==='print'&&!client.credit_allowed&&remaining>0}<p class="red">غير مسموح لهذا الزبون بالدين</p>{/if}
 {#if window.mydtfSlips?.printLabel}<label>طابعة الوصل 10 × 15<select bind:value={device} on:change={()=>saveManualPrinter(device)}><option value="">اختر الطابعة</option>{#each printers as p}<option value={p.name}>{p.name}</option>{/each}</select></label>{/if}
 <p>{progress}</p>
 <button class="btn ok block lg" disabled={busy||(type==='print'&&!client.credit_allowed&&remaining>0)} on:click={submit}>تأكيد الطلبية</button>
 <button class="btn quiet" disabled={busy||!!draft} on:click={()=>step=2}>رجوع</button>
 {:else if result}
 <h3>تم تسجيل الطلبية MD{result.code}</h3>{#if result.bins?.red?.length}<p class="red">الصندوق الأحمر: {result.bins.red.join('، ')}</p>{/if}<p>رمز الاستلام: {result.pickup_code}</p>
 <button class="btn block" disabled={busy} on:click={printAgain}>طباعة الوصل (اختياري)</button>
 {/if}
 {#if error}<p class="red">{error}</p>{/if}
 {#if busy}<p class="muted">جاري المعالجة…</p>{/if}
</div>

<style>.manual-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:10px 0}.manual-grid label{min-width:0}@media(max-width:600px){.manual-grid{grid-template-columns:1fr}}.nx-manual{display:grid;gap:10px}.nx-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;padding:9px 0 16px}.nx-steps>div{display:flex;align-items:center;gap:7px;border-bottom:2px solid var(--line2);padding:7px;color:var(--muted);font-size:12px}.nx-steps>div>span{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:var(--card2);flex:none}.nx-steps>div.active,.nx-steps>div.done{border-color:var(--green);color:var(--accent2)}.nx-types>button{min-height:65px;flex:1}.nx-catalog{display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:10px}.nx-product{display:grid;gap:6px;padding:10px;border:1px solid var(--line2);border-radius:12px;text-align:right;background:var(--card2)}.nx-product:disabled{opacity:.5}.nx-product img,.nx-product-fallback{width:100%;height:88px;object-fit:contain;background:#101913;border-radius:9px}.nx-product-fallback{display:grid;place-items:center;color:var(--accent2)}.nx-line{border-inline-start:3px solid var(--accent)!important}@media(max-width:650px){.nx-steps>div{flex-direction:column;text-align:center;font-size:10px}}</style>
