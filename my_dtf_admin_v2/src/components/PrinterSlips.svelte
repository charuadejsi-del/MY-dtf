<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import ParcelPicker from './ParcelPicker.svelte';import {hideParcelMembers} from '../lib/parcel.js';
 import {printCarrierLabel,isYalidine,openYalidineChrome} from '../lib/yalidinePrint.js';import {thermalPrinter,saveThermalPrinter,sendThermal} from '../lib/thermal.js';
 import {onMount} from 'svelte';import {every} from '../lib/quiet.js';import {rpc,errMsg,invokeDhd} from '../lib/sb.js';import {workshopTick,settings,me,toast} from '../lib/store.js';import {printerSlipHtml,printerSlipPreview} from '../lib/print.js';import {getSlipPrinter,listPrinters} from '../lib/slips.js';
 export let orderId=null;
 let courierSel={};
 let ship=null,shipOrders=[],shipCredit=false,shipReady=false; // fenêtre d'envoi Yalidine (colis commun, crédit)
 let rows=[],busy=false,error='',search='',printers=[],selected={},confirming=null,pendingLog=null,seq=0;
 const names={press:'إلى محطة الضغط',counter:'استلام من الكونتوار',box:'استلام من الصندوق',livreur:'بون الموزّع',carrier:'بوردرو شركة التوصيل',waiting:'بانتظار تجهيز الشحنة'};
 $: visible=(orderId?rows:hideParcelMembers(rows)).filter(o=>!search||('MD'+o.code+' '+(o.carrier||'')).toLowerCase().includes(search.toLowerCase()));
 async function load(id){const n=++seq;try{const r=id?[await rpc('dtf_printer_slip_card',{p_order:id})]:await rpc('dtf_printer_slips');if(n===seq){rows=r;error='';}}catch(e){if(n===seq){rows=[];error=errMsg(e);}}}
 $: $workshopTick,orderId,load(orderId);
 onMount(()=>{listPrinters().then(p=>printers=p).catch(()=>{});return every(45000,()=>load(orderId));});
 function device(o){return selected[o.machine_id]||thermalPrinter()||localStorage.getItem('mydtf.printerSlip100.'+(o.machine_id||'none'))||getSlipPrinter(o.machine_id);}
 function select(o,v){selected={...selected,[o.machine_id]:v};saveThermalPrinter(v);}
 async function preview(o){if(busy)return;busy=true;error='';try{const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});if(c.kind==='carrier'){const r=await invokeDhd({action:'label',order_id:c.order_id});if(isYalidine(c.carrier))await openYalidineChrome(r);else await printCarrierLabel(r,device(c),true);}else await printerSlipPreview(await printerSlipHtml(c,$settings));}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function original(o){if(busy)return;busy=true;try{const r=await invokeDhd({action:'label',order_id:o.order_id});if(isYalidine(o.carrier)&&r.url&&window.mydtfSlips?.chromeOriginal){await window.mydtfSlips.chromeOriginal(r.url);}else if(r.pdf){const u=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf),x=>x.charCodeAt(0))],{type:'application/pdf'}));const a=document.createElement('a');a.href=u;a.download='MD'+o.code+'-original.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);}else if(r.url){const u=new URL(r.url);if(u.protocol!=='https:')throw Error('رابط غير صالح');window.open(u.href,'_blank','noopener');}else throw Error('البوردرو غير متاح');}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function record(o,result){pendingLog={p_order:o.order_id,p_request:crypto.randomUUID(),p_kind:o.kind,p_result:result};await retryLog();}
 async function retryLog(){if(!pendingLog)return;try{await rpc('dtf_printer_slip_log',pendingLog);pendingLog=null;confirming=null;toast('تم تسجيل عملية البون');await load(orderId);}catch(e){error=errMsg(e);}}
 async function print(o){if(busy||pendingLog)return;busy=true;error='';try{
 const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});if(c.kind!==o.kind)throw Error('تغيرت حالة الطلبية؛ حدّث القائمة');
 if(c.kind==='carrier'){
  const r=await invokeDhd({action:'label',order_id:c.order_id});
  if(isYalidine(c.carrier)){await openYalidineChrome(r);confirming=c;toast('تم فتح البوردرو — أكّد بعد الطباعة');}
  else{const sent=await printCarrierLabel(r,device(c));if(sent)await record(c,'submitted');else confirming=c;}
 }else{let logo='';try{const b=await(await fetch('/logo-bon.png')).blob();logo=await new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(b);});}catch(_){}
  const html=await printerSlipHtml(c,$settings,logo);
  if(window.mydtfSlips?.printLabel){if(!device(c)||device(c)==='*')throw Error('اختر طابعة 100 × 150 مم');const ok=await sendThermal(html,device(c));if(ok!==true)throw Error('تعذر إرسال البون: '+ok);await record(c,'submitted');}
  else{await printerSlipPreview(html);confirming=c;}
 }
 }catch(e){error=errMsg(e);}finally{busy=false;}}
 async function chooseDelivery(o,carrier){
 if(busy||o.creation_pending)return;
 const courier=courierSel[o.order_id];
 if(carrier==='livreur'&&!courier){error='اختر الموزع أولاً';return;}
 if(carrier==='yalidine'&&ship?.order_id!==o.order_id){ship=o;shipCredit=false;shipReady=false;error='';return;}
 if(carrier!=='yalidine'&&!await liquidConfirm('إسناد الطلبية MD'+o.code+' للموزع المختار؟'))return;
 busy=true;error='';
 try{if(carrier==='yalidine'){await invokeDhd({action:'printer_create',order_id:o.order_id,orders:shipOrders,credit:shipCredit});ship=null;}else await rpc('dtf_courier_assign',{p_order:o.order_id,p_courier:courier});
 await load(orderId);toast('تم تحديد التوصيل — البون جاهز');const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});if(c.kind==='carrier'||c.kind==='livreur'){busy=false;await print(c);}
 }catch(e){await load(orderId);error=errMsg(e);}finally{busy=false;}
 }
 async function resetShipment(o){if(!await liquidConfirm('هل تحققت في حساب شركة التوصيل من عدم وجود أي شحنة لهذه الطلبية؟ لا تفتح محاولة أخرى إذا كانت الشحنة موجودة.'))return;busy=true;try{await rpc('dtf_ship_create_reset',{p_order:o.order_id});await load(orderId);}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function destination(o,v){try{await rpc('dtf_printer_pickup_destination',{p_order:o.order_id,p_destination:v});await load(orderId);}catch(e){error=errMsg(e);}}
</script>
<section class="card" dir="rtl">
 <div class="row between"><h3>بونات الطلبيات المكتملة طباعة</h3><button class="btn quiet sm" on:click={()=>load(orderId)}>تحديث</button></div>
 {#if !orderId}<input bind:value={search} placeholder="رقم الطلبية أو شركة التوصيل">{/if}
 {#if error}<p class="red">{error}</p>{/if}
 {#if pendingLog}<button class="btn quiet" on:click={retryLog}>إعادة تسجيل العملية (دون إعادة الطباعة)</button>{/if}
 {#if confirming&&!pendingLog}<div class="notice">MD{confirming.code} — هل تم طباعة البون فعلاً؟ <button class="btn ok" on:click={()=>record(confirming,'confirmed')}>نعم، تمت الطباعة</button><button class="btn quiet" on:click={()=>confirming=null}>إلغاء</button></div>{/if}
 {#each visible as o (o.order_id)}
 <div class="sliprow"><div><b>{o.parcel_codes?.length>1?o.parcel_codes.map(c=>'MD'+c).join(' + '):'MD'+o.code} · {names[o.kind]}</b>{#if o.parcel_codes?.length>1}<p class="gold">طرد واحد فيه {o.parcel_codes.length} طلبيات — بوردرو واحد</p>{/if}{#if o.ship_credit}<p class="red">سماح بالدين: الزبون يدفع التوصيل فقط</p>{/if}<p class="muted">{o.carrier||''} {o.slip_count? ' · عمليات مسجلة: '+o.slip_count:''}</p></div>
 {#if o.delivery_mode==='pickup'&&['admin','manager'].includes($me?.role)&&!['delivered','shipped'].includes(o.status)}
 <select value={o.pickup_destination} on:change={e=>destination(o,e.currentTarget.value)}><option value="counter">الكونتوار</option><option value="box">الصندوق</option></select>{/if}
 {#if o.kind==='waiting'}
 {#if o.creation_pending}<div><p class="muted">إنشاء الشحنة قيد التحقق. لا تُعد الإرسال حتى تتأكد من شركة التوصيل.</p>{#if ['admin','manager'].includes($me?.role)}<button class="btn quiet" disabled={busy} on:click={()=>resetShipment(o)}>إعادة فتح المحاولة بعد التحقق</button>{/if}</div>
 {:else}
 <div class="delivery-choice"><button class="btn ok" disabled={busy||!!confirming||!!pendingLog} on:click={()=>chooseDelivery(o,'yalidine')}>Yalidine — إنشاء وطباعة البوردرو</button>
 {#if o.delivery_mode==='home'}<select bind:value={courierSel[o.order_id]}><option value={undefined}>اختر الموزّع</option>{#each o.couriers||[] as c}<option value={c.id}>{c.name}</option>{/each}</select>
 <button class="btn ok" disabled={busy||!!confirming||!!pendingLog||!courierSel[o.order_id]} on:click={()=>chooseDelivery(o,'livreur')}>إسناد وطباعة بون الموزع</button>{/if}
 </div>{#if ship?.order_id===o.order_id}<div class="ship-panel"><ParcelPicker orderId={o.order_id} bind:orders={shipOrders} bind:credit={shipCredit} bind:loaded={shipReady}/><div class="delivery-choice"><button class="btn ok" disabled={busy||!shipReady} on:click={()=>chooseDelivery(o,'yalidine')}>{busy?'جارٍ الإنشاء…':shipOrders.length>1?'إنشاء طرد واحد لـ '+shipOrders.length+' طلبيات':'إنشاء الطرد'}</button><button class="btn quiet" disabled={busy} on:click={()=>ship=null}>إلغاء</button></div></div>{/if}{/if}
 {:else}
 {#if window.mydtfSlips?.printLabel&&!isYalidine(o.carrier)}<select value={selected[o.machine_id]||device(o)} on:change={e=>select(o,e.currentTarget.value)}><option value="">طابعة 100 × 150</option>{#each printers as p}<option value={p.name}>{p.name}</option>{/each}</select>{/if}
 <button class="btn ok" disabled={busy||!!pendingLog||!!confirming} on:click={()=>print(o)}>{o.slip_count?'إعادة الطباعة':o.kind==='carrier'?(isYalidine(o.carrier)?'طباعة البوردرو في Chrome':'طباعة البوردرو 10 × 15'):'طباعة البون'}</button>
 <button class="btn quiet" disabled={busy} on:click={()=>preview(o)}>معاينة</button>{#if o.kind==='carrier'}<button class="btn quiet" disabled={busy} on:click={()=>original(o)}>PDF الأصلي</button>{/if}
 {/if}</div>
 {:else}<p class="muted">لا توجد بونات متاحة بعد.</p>{/each}
</section>
<style>.sliprow{border-top:1px solid #ffffff19;padding:12px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.sliprow>div{flex:1}.sliprow select{max-width:230px}.sliprow p{margin:3px 0}.sliprow>.ship-panel{flex:1 1 100%;border:1px solid #ffffff2b;border-radius:12px;padding:12px}.delivery-choice{display:flex;gap:8px;flex-wrap:wrap;align-items:center}</style>