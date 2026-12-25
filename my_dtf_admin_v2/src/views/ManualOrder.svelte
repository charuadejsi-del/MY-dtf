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
 let step=1, query='', clients=[], client=null,name='',phone='', type='print',service='dtf',catalog=[],lines=[],length=1,override='',quote=null,paid=0,method='cash',promise='',hour='16:00',needsDesign=false,note='',files=[],uploaded=[],drag=-1,draft=null,busy=false,progress='',error='',result=null,printers=[],device=manualPrinter();
 $: variants=catalog.filter(p=>p.active).flatMap(p=>p.variants.filter(v=>v.active).map(v=>({...v,product:p.name,productId:p.id})));
 $: total=type==='print'?(override!=null&&override!==''?+override:+(quote?.print_amount||0)):lines.reduce((s,x)=>{const v=variants.find(v=>v.id===x.variant_id);return s+(+x.quantity||0)*((x.origin==='workshop'?+(v?.sale_price||0):0)+(+x.print_price||0)+(+x.press_price||0))},0);
 $: remaining=Math.max(0,total-(+paid||0));
 async function work(fn){if(busy)return;busy=true;error='';try{await fn();}catch(e){error=errMsg(e);}finally{busy=false;}}
 onMount(async()=>{try{printers=await window.mydtfSlips?.printers()||[];}catch(_){}
 if(acceptedQuote)await work(async()=>{
  const q=acceptedQuote;client={id:q.client_id,full_name:q.client_name,client_code:q.client_code};step=2;type='products';service=q.service_id;
  catalog=await rpc('dtf_manual_catalog',{p_service:service});
  lines=q.items.map(x=>({variant_id:x.variant_id,origin:x.origin,product_name:x.product_name,variant_name:x.variant_name,catalog_product:'',custom_size:'',custom_color:'',quantity:x.quantity,print_price:0,press_price:0,press_required:true,files:[]}));
  needsDesign=q.items.some(x=>x.design!=='ready');const time=new Date(Date.parse(q.promised_at)+3600000).toISOString();promise=time.slice(0,10);hour=time.slice(11,16);
  note=[q.note,q.offer_note,...q.items.map(x=>x.product_name+' · '+x.placement+' · '+x.design)].filter(Boolean).join('\n');
 });
 });
 function search(){return work(async()=>{clients=await rpc('dtf_counter_search_clients',{p_query:query});});}
 function pick(c){client=c;step=2;}
 function newClient(){return work(async()=>pick(await rpc('dtf_counter_create_client',{p_name:name,p_phone:phone})));}
 function loadCatalog(){return work(async()=>{catalog=await rpc('dtf_manual_catalog',{p_service:service});lines=[];quote=null;});}
 function calculate(){return work(async()=>{const r=await rpc('dtf_price',{p_length_cm:type==='products'?null:+length*100,p_client:client.id,p_service:service});quote=r[0];});}
 function add(){lines=[...lines,{variant_id:variants[0]?.id||'',origin:variants.length?'workshop':'customer',product_name:'',variant_name:'',catalog_product:'',custom_size:'',custom_color:'',quantity:1,print_price:0,press_price:0,press_required:true,files:[]}];}
 const EXT=/\.(tiff?|png|pdf|psd|ai|jpe?g|webp)$/i;
 function chooseFiles(e){if(draft)return;files=[...e.currentTarget.files];uploaded=[];}
 // ملفات كل منتج: تُضاف إلى بطاقته فقط
 function addTo(i,list){if(draft)return;const ok=[...list].filter(f=>EXT.test(f.name));if(ok.length<[...list].length)error='تم تجاهل ملفات غير مدعومة';else error='';const cur=lines[i].files;lines[i].files=[...cur,...ok.filter(f=>!cur.some(c=>c.name===f.name&&c.size===f.size))];lines=[...lines];}
 function dropOn(i,e){drag=-1;addTo(i,e.dataTransfer?.files||[]);}
 function dropPrint(e){drag=-2;drag=-1;if(draft)return;files=[...files,...[...(e.dataTransfer?.files||[])].filter(f=>EXT.test(f.name))];uploaded=[];}
 function rmFile(i,j){if(draft)return;lines[i].files=lines[i].files.filter((_,k)=>k!==j);lines=[...lines];}
 function rmPrintFile(j){if(draft)return;files=files.filter((_,k)=>k!==j);uploaded=[];}
 function size(n){return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';}
 function lineTotal(x){return (+x.quantity||0)*((x.origin==='workshop'?+(variants.find(v=>v.id===x.variant_id)?.sale_price||0):0)+(+x.print_price||0)+(+x.press_price||0));}
 function lineName(x,i){if(x.origin==='workshop'){const v=variants.find(v=>v.id===x.variant_id);return v?v.product:'المنتج '+(i+1);}return x.product_name?.trim()||'المنتج '+(i+1);}
 function goStep(n){if(draft||busy||n>=step||step===4)return;error='';step=n;}
 $: allFiles=type==='products'?lines.flatMap(l=>l.files||[]):files;
 $: missing=type==='products'?lines.map((l,i)=>(l.files||[]).length?null:lineName(l,i)).filter(Boolean):[];
 function next(){if(type==='products'&&(!lines.length||!promise||!hour||Date.parse(promise+'T'+hour+':00+01:00')<=Date.now())){error='حدد المنتجات وموعد الاستلام القادم';return;}error='';step=3;}

 async function submit(){await work(async()=>{
  if(!allFiles.length||!client||(type==='print'&&!(+length>0)))throw new Error('أكمل البيانات وارفع الملفات');
  if(type==='print'&&(override==null||override==='')&&!quote)throw new Error('احسب السعر أولاً');
  if(type==='products'&&!redBins.length)throw Error('اختر صندوقاً أحمر قبل التأكيد');
  if(type==='products'&&(!lines.length||!promise))throw new Error('حدد المنتجات والموعد');
  if(type==='products'){const used={};for(const x of lines){if(!Number.isInteger(+x.quantity)||+x.quantity<=0)throw Error('كمية غير صحيحة');if(x.origin==='workshop'){const v=variants.find(v=>v.id===x.variant_id);used[x.variant_id]=(used[x.variant_id]||0)+ +x.quantity;if(!v||used[x.variant_id]>v.stock)throw Error('المخزون غير كافٍ');}else if(!x.variant_id&&(!x.product_name.trim()||!x.variant_name.trim()))throw Error('حدد اسم ومقاس سلعة الزبون');}}
  if(acceptedQuote&&Math.abs(total-Number(acceptedQuote.amount))>0.005)throw Error('إجمالي الطلبية يجب أن يطابق العرض المقبول: '+da(acceptedQuote.amount));
  if(String(paid).trim()===''||!Number.isFinite(+paid)||!(+paid>=0)||+paid>total)throw new Error('المبلغ غير صحيح');
  if(type==='products'&&lines.some(x=>String(x.print_price).trim()===''||String(x.press_price).trim()===''||!Number.isFinite(+x.print_price)||!Number.isFinite(+x.press_price)||+x.print_price<0||+x.press_price<0))throw Error('أدخل أسعاراً صحيحة');
  if(!draft)draft=await rpc('dtf_manual_begin',{p_client:client.id});
  for(const f of allFiles){if(uploaded.includes(f))continue;await manualUpload(draft,f,p=>progress=f.name+' · '+p+'%');uploaded=[...uploaded,f];}
  const common={p_draft:draft,p_service:service,p_length_cm:type==='products'?null:+length*100,p_paid:+paid,p_method:method,p_note:note||null};
  result=type==='print'?await rpc('dtf_counter_create_print_order',{...common,p_override:(override==null||override==='')?null:+override}):await rpc('dtf_bin_create_product_order',{...common,p_bins:redBins,p_items:lines.map(({files:fl,...x})=>({...x,quantity:+x.quantity,print_price:+x.print_price,press_price:+x.press_price,files:(fl||[]).map(f=>({name:f.name,size:f.size}))})),p_promised:new Date(promise+'T'+hour+':00+01:00').toISOString(),p_needs_design:needsDesign});
  step=4;liveTick.update(n=>n+1);toast('تم تسجيل الطلبية');
  if(common.p_method==='cash'&&common.p_paid>0&&result?.id)await openSmartDrawer('manual_order',result.id);
  if(acceptedQuote){try{await rpc('dtf_staff_quote_link',{p_id:acceptedQuote.id,p_code:result.code});onCreated(result);}catch(e){error='تم إنشاء الطلبية MD'+result.code+' — اربط العرض يدوياً: '+errMsg(e);}}
  
 });}
 function printAgain(){return work(()=>printManual(result,device));}

 const zones={front:'الأمام',heart:'جهة القلب',back:'الظهر',right_sleeve:'الكم الأيمن',left_sleeve:'الكم الأيسر',neck:'الرقبة',other:'مكان آخر'};
 async function openDesign(path){try{const {data,error:e}=await sb.storage.from('dtf-images').createSignedUrl(path,300);if(e)throw e;window.open(data.signedUrl,'_blank','noopener')}catch(e){error=errMsg(e)}}
</script>
<div class="card nx-manual" dir="rtl">
 <div class="nx-hero"><div><h2>{acceptedQuote?'طلبية من عرض مقبول':'طلبية جديدة'}</h2>{#if client}<span class="nx-cl">{client.full_name} · {client.client_code}</span>{/if}</div><button class="btn quiet" disabled={busy} on:click={onClose}>إغلاق</button></div>
 <div class="nx-steps">{#each [['user','الزبون'],['stock','الطلبية والملفات'],['wallet','الدفع'],['check','التأكيد']] as s,i}<button type="button" class:active={step===i+1} class:done={step>i+1} disabled={!(i+1<step&&step<4&&!draft&&!busy)} on:click={()=>goStep(i+1)}><span><Icon name={step>i+1?'check':s[0]} size={19}/></span><b>{i+1} · {s[1]}</b></button>{/each}</div>
 {#if acceptedQuote}<div class="notice">عرض مقبول: {da(acceptedQuote.amount)} — أدخل توزيع سعر الطباعة والضغط المطابق، وارفع ملفات الإنتاج قبل التأكيد.</div>{#each acceptedQuote.items||[] as x}<h4>{x.product_name} · {x.variant_name}</h4>{#each x.designs||[] as d}<div class="card" style="margin:8px 0"><b>{zones[d.zone]||d.zone} · {d.name}</b>{#if d.width_cm&&d.height_cm}<p class="small">{d.width_cm} × {d.height_cm} سم</p>{/if}{#if d.note}<p class="small">{d.note}</p>{/if}<button class="btn quiet sm" on:click={()=>openDesign(d.path)}>فتح التصميم</button></div>{/each}{/each}{/if}
 {#if step===1}
 <form on:submit|preventDefault={search}><div class="row"><input class="grow" bind:value={query} placeholder="الاسم، الهاتف أو رمز الزبون"><button class="btn" disabled={busy}>بحث</button></div></form>
 <div class="nx-clients">{#each clients as c}<button class="nx-client" on:click={()=>pick(c)}><b>{c.full_name}</b><span class="muted">{c.phone} · {c.client_code}</span></button>{/each}</div>
 <h3>زبون جديد</h3><div class="manual-grid"><input bind:value={name} placeholder="الاسم الكامل"><input bind:value={phone} placeholder="رقم الهاتف" dir="ltr"></div><button class="btn block" disabled={busy} on:click={newClient}>إضافة الزبون</button>
 {:else if step===2||step===3}
 <div class="nx-mg">
 <div class="nx-main">
 {#if step===2}
 <div class="row wrap nx-types"><button class="btn {type==='print'?'':'quiet'}" on:click={()=>{type='print';lines=[];}}><Icon name="machine" size={22}/> طباعة فقط</button><button class="btn {type==='products'?'':'quiet'}" on:click={()=>{type='products';loadCatalog();}}><Icon name="stock" size={22}/> طباعة المنتجات</button></div>
 <label>الخدمة<select bind:value={service} on:change={()=>{quote=null;override='';if(type==='products')loadCatalog();}}>{#each $services.filter(s=>s.active) as s}<option value={s.id}>{s.name}</option>{/each}</select></label>
 {#if type==='print'}
 <label>الطول بالمتر<input type="text" inputmode="decimal" dir="ltr" bind:value={length} on:input={()=>quote=null}></label>
 <button class="btn quiet" on:click={calculate} disabled={busy}>احسب السعر</button>{#if quote}<p>السعر المقترح: {da(quote.print_amount)}</p>{/if}
 <label>السعر اليدوي (اختياري)<input type="text" inputmode="decimal" dir="ltr" bind:value={override}></label>
 <div class="nx-dz" class:over={drag===-2} on:dragover|preventDefault={()=>drag=-2} on:dragleave={()=>drag=-1} on:drop|preventDefault={dropPrint}><b>اسحب الملفات هنا أو اضغط للاختيار</b><span class="muted small">عدة ملفات ممكنة</span><input type="file" multiple accept=".tif,.tiff,.png,.pdf,.psd,.ai,.jpg,.jpeg,.webp" on:change={chooseFiles}></div>
 {#if files.length}<div class="nx-chips">{#each files as f,j}<span class="nx-chip"><b>{f.name}</b><i>{size(f.size)}</i><button type="button" disabled={!!draft} on:click={()=>rmPrintFile(j)} aria-label="حذف الملف">×</button></span>{/each}</div>{/if}
 {:else}
 <label class="nx-sw"><input type="checkbox" bind:checked={needsDesign}> يحتاج تصميم</label>
 <div class="manual-grid"><label>تاريخ الاستلام<input type="date" bind:value={promise}></label><label>ساعة الاستلام<input type="time" bind:value={hour}></label></div>
 {#if catalog.length}<div class="nx-catalog">{#each catalog.filter(p=>p.active) as p}<button class="nx-product" disabled={busy||!p.variants.some(v=>v.active&&v.stock>0)} on:click={()=>{const v=p.variants.find(v=>v.active&&v.stock>0);if(v){add();lines[lines.length-1]={...lines[lines.length-1],origin:'workshop',catalog_product:p.id,variant_id:v.id};lines=[...lines];}}}>{#if p.photo_url}<img src={p.photo_url} alt={p.name} loading="lazy"/>{:else}<div class="nx-product-fallback"><Icon name="stock" size={30}/></div>{/if}<b>{p.name}</b><span class="tiny muted">{p.variants.filter(v=>v.active).reduce((n,v)=>n+(+v.stock||0),0)} قطعة متاحة</span><span class="green small">+ إضافة إلى الطلبية</span></button>{/each}</div>{/if}
 {#each lines as x,i (i)}
 <div class="card nx-line"><div class="row between"><b>{i+1} · {lineName(x,i)}</b><span class="chip c-green">{x.origin==='workshop'?'المخزون':'سلعة الزبون'}</span></div>
 <label>مصدر السلعة<select bind:value={x.origin} on:change={()=>{x.variant_id=x.origin==='workshop'?(variants[0]?.id||''):'';}}><option value="workshop">سلعة الورشة</option><option value="customer">سلعة الزبون</option></select></label>
 {#if x.origin==='workshop'}<label>المنتج<select bind:value={x.catalog_product} on:change={()=>x.variant_id=''}><option value="">جميع المنتجات</option>{#each catalog.filter(p=>p.active) as p}<option value={p.id}>{p.name}</option>{/each}</select></label><label>المقاس واللون من المخزون<select bind:value={x.variant_id}><option value="">اختر المنتج</option>{#each variants.filter(v=>!x.catalog_product||v.productId===x.catalog_product) as v}<option value={v.id} disabled={v.stock<=0}>{v.product} · {v.label} · {v.color||''} · باقي {v.stock}</option>{/each}</select></label>
 {:else}<label>سلعة الزبون (حتى خارج الكتالوج)<select bind:value={x.variant_id}><option value="">منتج خاص / غير موجود في المخزون</option>{#each variants as v}<option value={v.id}>{v.product} · {v.label} · {v.color||''}</option>{/each}</select></label>{#if !x.variant_id}<label>اسم المنتج<input bind:value={x.product_name} list="customer-products"></label><datalist id="customer-products">{#each ['Tote Bag','T-shirt','Casquette','Gilet','Stylo','Agenda','Mug'] as p}<option value={p}/>{/each}</datalist><div class="manual-grid"><label>المقاس<input list={'sizes-'+i} bind:value={x.custom_size} on:input={()=>x.variant_name=[x.custom_size,x.custom_color].filter(Boolean).join(' · ')}><datalist id={'sizes-'+i}>{#each sizesFor(x.product_name) as s}<option value={s}/>{/each}</datalist></label><label>اللون<input list={'colors-'+i} bind:value={x.custom_color} on:input={()=>x.variant_name=[x.custom_size,x.custom_color].filter(Boolean).join(' · ')}><datalist id={'colors-'+i}>{#each COLORS as c}<option value={c[0]}/>{/each}</datalist></label></div>{/if}<p class="green">سعر السلعة 0 دج — لا خصم من المخزون</p>{/if}
 <div class="manual-grid"><label>الكمية<input type="text" inputmode="numeric" dir="ltr" bind:value={x.quantity}></label>
 <label>سعر الطباعة للقطعة<input type="text" inputmode="decimal" dir="ltr" bind:value={x.print_price}></label>
 <label class="nx-sw"><input type="checkbox" bind:checked={x.press_required} on:change={()=>{if(!x.press_required)x.press_price=0;}}> يحتاج ضغط</label><label>سعر الضغط للقطعة<input type="text" inputmode="decimal" dir="ltr" bind:value={x.press_price} disabled={!x.press_required}></label>
 </div>
 <div class="nx-dz" class:over={drag===i} class:has={x.files.length} on:dragover|preventDefault={()=>drag=i} on:dragleave={()=>drag=-1} on:drop|preventDefault={e=>dropOn(i,e)}><b>اسحب ملفات «{lineName(x,i)}» هنا أو اضغط للاختيار</b><span class="muted small">عدة ملفات ممكنة</span><input type="file" multiple accept=".tif,.tiff,.png,.pdf,.psd,.ai,.jpg,.jpeg,.webp" disabled={!!draft} on:change={e=>{addTo(i,e.currentTarget.files);e.currentTarget.value='';}}></div>
 {#if x.files.length}<div class="nx-chips">{#each x.files as f,j}<span class="nx-chip"><b>{f.name}</b><i>{size(f.size)}</i><button type="button" disabled={!!draft} on:click={()=>rmFile(i,j)} aria-label="حذف الملف">×</button></span>{/each}</div>{/if}
 <div class="row between"><p class="green">إجمالي السطر: {da(lineTotal(x))}</p><button class="btn danger sm" disabled={!!draft} on:click={()=>lines=lines.filter((_,j)=>i!==j)}>حذف</button></div>
 </div>{/each}
 <button class="btn quiet block" on:click={add} disabled={busy||!!draft}>+ إضافة منتج</button>
 {/if}
 <label>ملاحظة<textarea bind:value={note}></textarea></label>
 {:else}
 {#if type==='products'}<BinPicker color="red" bind:selected={redBins} suggest={true} disabled={busy}/>{/if}
 <div class="tile"><b>الإجمالي: {da(total)}</b><p>الباقي: {da(remaining)}</p></div>
 <label>{type==='products'?'العربون (اختياري)':'المدفوع'}<input type="text" inputmode="decimal" dir="ltr" bind:value={paid}></label>
 <div class="row wrap"><button class="btn quiet" disabled={busy} on:click={()=>paid=total}>دفع كامل</button><button class="btn quiet" disabled={busy} on:click={()=>paid=Math.round(total/2)}>النصف</button><button class="btn quiet" disabled={busy} on:click={()=>paid=0}>بدون عربون</button></div>
 <select bind:value={method}><option value="cash">نقداً</option><option value="transfer">تحويل</option><option value="other">أخرى</option></select>
 {#if type==='print'&&!client.credit_allowed&&remaining>0}<p class="red">غير مسموح لهذا الزبون بالدين</p>{/if}
 {#if window.mydtfSlips?.printLabel}<label>طابعة الوصل 10 × 15<select bind:value={device} on:change={()=>saveManualPrinter(device)}><option value="">اختر الطابعة</option>{#each printers as p}<option value={p.name}>{p.name}</option>{/each}</select></label>{/if}
 <p>{progress}</p>
 {/if}
 </div>
 <aside class="nx-side">
 <b>ملخص الطلبية</b>
 {#if type==='products'}{#each lines as x,i}<div class="nx-srow"><span>{lineName(x,i)} <i>×{+x.quantity||0}</i></span><span class="muted small">{x.files.length} ملف</span><b>{da(lineTotal(x))}</b></div>{/each}{:else}<div class="nx-srow"><span>طباعة {length} م</span><span class="muted small">{files.length} ملف</span></div>{/if}
 {#if missing.length}<p class="nx-warn">ينقص ملف لـ: {missing.join('، ')}</p>{/if}
 <div class="tile"><b>الإجمالي: {da(total)}</b>{#if step===3}<p>الباقي: {da(remaining)}</p>{/if}</div>
 {#if step===2}<button class="btn block" disabled={busy||!allFiles.length} on:click={next}>التالي — الدفع</button>
 {:else}<button class="btn ok block lg" disabled={busy||(type==='print'&&!client.credit_allowed&&remaining>0)} on:click={submit}>تأكيد الطلبية</button><button class="btn quiet block" disabled={busy||!!draft} on:click={()=>step=2}>رجوع</button>{/if}
 </aside>
 </div>
 {:else if result}
 <h3>تم تسجيل الطلبية MD{result.code}</h3>{#if result.bins?.red?.length}<p class="red">الصندوق الأحمر: {result.bins.red.join('، ')}</p>{/if}<p>رمز الاستلام: {result.pickup_code}</p>
 <button class="btn block" disabled={busy} on:click={printAgain}>طباعة الوصل (اختياري)</button>
 {/if}
 {#if error}<p class="red">{error}</p>{/if}
 {#if busy}<p class="muted">جاري المعالجة…</p>{/if}
</div>

<style>.manual-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:10px 0}.manual-grid label{min-width:0}@media(max-width:600px){.manual-grid{grid-template-columns:1fr}}.nx-manual{display:grid;gap:10px}
.nx-hero{display:flex;justify-content:space-between;align-items:center;gap:10px}.nx-hero h2{margin:0}.nx-cl{color:var(--accent2);font-size:13px}
.nx-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;padding:9px 0 16px}.nx-steps>button{display:flex;align-items:center;gap:7px;border:0;background:none;border-bottom:2px solid var(--line2);padding:7px;color:var(--muted);font-size:12px;text-align:right;cursor:default}.nx-steps>button:not(:disabled){cursor:pointer}.nx-steps>button>span{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:var(--card2);flex:none}.nx-steps>button.active,.nx-steps>button.done{border-color:var(--green);color:var(--accent2)}
.nx-mg{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,370px);gap:16px;align-items:start}.nx-main{display:grid;gap:10px;min-width:0}.nx-side{position:sticky;top:10px;display:grid;gap:9px;padding:14px;border:1px solid var(--line2);border-radius:14px;background:var(--card2)}@media(max-width:1100px){.nx-mg{grid-template-columns:minmax(0,1fr)}.nx-side{position:static}}
.nx-srow{display:flex;justify-content:space-between;gap:8px;align-items:baseline;font-size:13px}.nx-srow i{font-style:normal;color:var(--muted)}.nx-warn{margin:0;color:#E8B04B;font-size:12px}
.nx-clients{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:9px}.nx-client{display:grid;gap:3px;text-align:right;padding:11px;border:1px solid var(--line2);border-radius:12px;background:var(--card2)}.nx-client:hover{border-color:var(--green)}
.nx-sw{display:flex;align-items:center;gap:8px}
.nx-dz{position:relative;display:grid;gap:3px;justify-items:center;text-align:center;padding:14px;border:1.5px dashed var(--line2);border-radius:12px;background:var(--card2);transition:border-color .15s,background .15s}.nx-dz:hover,.nx-dz.over{border-color:var(--green)}.nx-dz.has{border-style:solid}.nx-dz input[type=file]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}.nx-dz input:disabled{cursor:not-allowed}
.nx-chips{display:flex;flex-wrap:wrap;gap:6px}.nx-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 6px 4px 10px;border:1px solid var(--line2);border-radius:999px;background:var(--card2);font-size:12px;max-width:100%}.nx-chip b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px}.nx-chip i{font-style:normal;color:var(--muted)}.nx-chip button{border:0;background:none;color:var(--muted);font-size:16px;line-height:1;cursor:pointer}.nx-chip button:hover{color:#E5675F}
.nx-types>button{min-height:65px;flex:1}.nx-catalog{display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:10px}.nx-product{display:grid;gap:6px;padding:10px;border:1px solid var(--line2);border-radius:12px;text-align:right;background:var(--card2)}.nx-product:disabled{opacity:.5}.nx-product img,.nx-product-fallback{width:100%;height:88px;object-fit:contain;background:#101913;border-radius:9px}.nx-product-fallback{display:grid;place-items:center;color:var(--accent2)}.nx-line{border-inline-start:3px solid var(--accent)!important;display:grid;gap:8px}@media(max-width:650px){.nx-steps>button{flex-direction:column;text-align:center;font-size:10px}}@media(prefers-reduced-motion:reduce){*{transition:none!important}}</style>
