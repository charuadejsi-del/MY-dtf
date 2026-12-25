<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import {flip} from 'svelte/animate';import {quintOut} from 'svelte/easing';
  import ParcelPicker from './ParcelPicker.svelte';import BagSlips from './BagSlips.svelte';import {hideParcelMembers,groupWaiting} from '../lib/parcel.js';
 import {printCarrierLabel,isYalidine,openYalidineChrome} from '../lib/yalidinePrint.js';import {thermalPrinter,saveThermalPrinter,sendThermal} from '../lib/thermal.js';
 import {onMount} from 'svelte';import {every} from '../lib/quiet.js';import {rpc,errMsg,invokeDhd} from '../lib/sb.js';import {workshopTick,settings,me,toast} from '../lib/store.js';import {printerSlipHtml,printerSlipPreview} from '../lib/print.js';import {getSlipPrinter,listPrinters} from '../lib/slips.js';
 export let orderId=null;export let onChange=()=>{};
 let courierSel={};let bagged=new Set();
 let ship=null,shipOrders=[],shipCredit=false,shipReady=false; // fenêtre d'envoi Yalidine (colis commun, crédit)
 let busyId=null,rows=[],busy=false,error='',search='',printers=[],selected={},confirming=null,pendingLog=null,seq=0;
 const names={press:'إلى محطة الضغط',counter:'استلام من الكونتوار',box:'استلام من الصندوق',livreur:'بون الموزّع',carrier:'بوردرو شركة التوصيل',waiting:'بانتظار تجهيز الشحنة'};
 // Une carte par colis : membres d'un colis déjà créé masqués, commandes en attente du même client et de la même adresse rangées ensemble.
 $: visible=(orderId?rows:groupWaiting(hideParcelMembers(rows)).filter(o=>!((o.kind==='counter'||o.kind==='box')&&bagged.has(o.order_id)))).filter(o=>!search||((o.wait_codes||o.parcel_codes||[o.code]).map(c=>'MD'+c).join(' ')+' '+(o.carrier||'')+' '+(o.client_name||'')).toLowerCase().includes(search.toLowerCase()));
 const many=o=>(o.wait_codes||[]).length;
 $: todo=orderId?[]:visible.filter(o=>!o.slip_count);
 $: doneRows=orderId?[]:visible.filter(o=>o.slip_count>0);
 $: ordered=orderId?visible:[...todo,...doneRows];
 async function load(id){const n=++seq;try{const r=id?[await rpc('dtf_printer_slip_card',{p_order:id})]:await rpc('dtf_printer_slips');if(n===seq){rows=r;error='';}}catch(e){if(n===seq){rows=[];error=errMsg(e);}}}
 $: $workshopTick,orderId,load(orderId);
 onMount(()=>{listPrinters().then(p=>printers=p).catch(()=>{});return every(45000,()=>load(orderId));});
 function device(o){return selected[o.machine_id]||thermalPrinter()||localStorage.getItem('mydtf.printerSlip100.'+(o.machine_id||'none'))||getSlipPrinter(o.machine_id);}
 function select(o,v){selected={...selected,[o.machine_id]:v};saveThermalPrinter(v);}
 async function preview(o){if(busy)return;busy=true;error='';try{const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});if(c.kind==='carrier'){const r=await invokeDhd({action:'label',order_id:c.order_id});if(isYalidine(c.carrier))await openYalidineChrome(r);else await printCarrierLabel(r,device(c),true);}else await printerSlipPreview(await printerSlipHtml(c,$settings));}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function original(o){if(busy)return;busy=true;try{const r=await invokeDhd({action:'label',order_id:o.order_id});if(isYalidine(o.carrier)&&r.url&&window.mydtfSlips?.chromeOriginal){await window.mydtfSlips.chromeOriginal(r.url);}else if(r.pdf){const u=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf),x=>x.charCodeAt(0))],{type:'application/pdf'}));const a=document.createElement('a');a.href=u;a.download='MD'+o.code+'-original.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);}else if(r.url){const u=new URL(r.url);if(u.protocol!=='https:')throw Error('رابط غير صالح');window.open(u.href,'_blank','noopener');}else throw Error('البوردرو غير متاح');}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function record(o,result){pendingLog={p_order:o.order_id,p_request:crypto.randomUUID(),p_kind:o.kind,p_result:result};await retryLog();}
 async function markPrinted(o){if(busy||pendingLog)return;busy=true;busyId=o.order_id;error='';try{await rpc('dtf_printer_slip_log',{p_order:o.order_id,p_request:crypto.randomUUID(),p_kind:o.kind,p_result:'confirmed'});toast('نُقل البون إلى المطبوعة');await load(orderId);}catch(e){error=errMsg(e);}finally{busy=false;busyId=null;}}
 async function markAll(){const list=todo.filter(o=>o.kind!=='waiting');if(busy||pendingLog||!list.length)return;if(!await liquidConfirm('اعتبار كل البونات الظاهرة ('+list.length+') مطبوعة؟',{label:'كلها طُبعت'}))return;busy=true;error='';let n=0;try{for(const o of list){await rpc('dtf_printer_slip_log',{p_order:o.order_id,p_request:crypto.randomUUID(),p_kind:o.kind,p_result:'confirmed'});n++;}toast('نُقلت '+n+' بونات إلى المطبوعة');}catch(e){error=errMsg(e);}finally{busy=false;await load(orderId);}}
 async function retryLog(){if(!pendingLog)return;try{await rpc('dtf_printer_slip_log',pendingLog);pendingLog=null;confirming=null;toast('تم تسجيل عملية البون');await load(orderId);}catch(e){error=errMsg(e);}}
 async function print(o){if(busy||pendingLog)return;if(o.slip_count&&!await liquidConfirm('بون MD'+o.code+' طُبع من قبل. هل تريد إعادة طباعته؟',{label:'إعادة الطباعة'}))return;busy=true;busyId=o.order_id;error='';try{
 const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});if(c.kind!==o.kind)throw Error('تغيرت حالة الطلبية؛ حدّث القائمة');
 if(c.kind==='carrier'){
  const r=await invokeDhd({action:'label',order_id:c.order_id});
  if(isYalidine(c.carrier)){await openYalidineChrome(r);await record(c,'submitted');}
  else{await printCarrierLabel(r,device(c));await record(c,'submitted');}
 }else{
  const html=await printerSlipHtml(c,$settings);
  if(window.mydtfSlips?.printLabel){if(!device(c)||device(c)==='*')throw Error('اختر طابعة 100 × 150 مم');const ok=await sendThermal(html,device(c));if(ok!==true)throw Error('تعذر إرسال البون: '+ok);await record(c,'submitted');}
  else{await printerSlipPreview(html);await record(c,'submitted');}
 }
 }catch(e){error=errMsg(e);}finally{busy=false;busyId=null;}}
 async function chooseDelivery(o,carrier){
 if(busy||o.creation_pending)return;
 const courier=courierSel[o.order_id];
 if(carrier==='livreur'&&!courier){error='اختر الموزع أولاً';return;}
 if(carrier==='yalidine'&&ship?.order_id!==o.order_id){ship=o;shipCredit=false;shipReady=false;error='';return;}
 if(carrier!=='yalidine'&&!await liquidConfirm('إسناد الطلبية MD'+o.code+' للموزع المختار؟'))return;
 busy=true;error='';
 try{if(carrier==='yalidine'){await invokeDhd({action:'printer_create',order_id:o.order_id,orders:shipOrders,credit:shipCredit});ship=null;}else await rpc('dtf_courier_assign',{p_order:o.order_id,p_courier:courier});
 await load(orderId);onChange();toast('تم تحديد التوصيل — البون جاهز');const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});if(c.kind==='carrier'||c.kind==='livreur'){busy=false;await print(c);}
 }catch(e){await load(orderId);error=errMsg(e);}finally{busy=false;}
 }
 async function ownDriver(o){
 if(busy||o.creation_pending)return;
 const ids=ship?.order_id===o.order_id&&shipOrders.length?shipOrders:[o.order_id];
 if(!await liquidConfirm(ids.length>1?'إسناد '+ids.length+' طلبيات لسائق الورشة ببون واحد؟':'إسناد MD'+o.code+' لسائق الورشة؟',{label:'أسندها لسائقي'}))return;
 busy=true;error='';
 try{await rpc('dtf_printer_own_driver',{p_orders:ids});ship=null;await load(orderId);onChange();toast('أُسندت لسائق الورشة — البون جاهز');const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});busy=false;await print(c);}
 catch(e){await load(orderId);error=errMsg(e);}finally{busy=false;}
 }
 async function courierGroup(o){
 const courier=courierSel[o.order_id];
 if(busy||o.creation_pending)return;
 if(!courier){error='اختر الموزّع أولاً';return;}
 const ids=shipOrders.length?shipOrders:[o.order_id];
 if(ids.length<2)return chooseDelivery(o,'livreur');
 if(!await liquidConfirm('إسناد '+ids.length+' طلبيات للموزّع المختار ببون واحد؟',{label:'أسندها'}))return;
 busy=true;error='';
 try{await rpc('dtf_printer_courier_group',{p_orders:ids,p_courier:courier});ship=null;await load(orderId);onChange();toast('أُسندت للموزّع — البون جاهز');const c=await rpc('dtf_printer_slip_card',{p_order:o.order_id});busy=false;await print(c);}
 catch(e){await load(orderId);error=errMsg(e);}finally{busy=false;}
 }
 async function resetShipment(o){if(!await liquidConfirm('هل تحققت في حساب شركة التوصيل من عدم وجود أي شحنة لهذه الطلبية؟ لا تفتح محاولة أخرى إذا كانت الشحنة موجودة.'))return;busy=true;try{await rpc('dtf_ship_create_reset',{p_order:o.order_id});await load(orderId);}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function destination(o,v){try{await rpc('dtf_printer_pickup_destination',{p_order:o.order_id,p_destination:v});await load(orderId);onChange();}catch(e){error=errMsg(e);}}
</script>
<section class="ps" class:solo={!!orderId} dir="rtl">
 {#if !orderId}<div class="row between"><h3>بونات الطلبيات المكتملة طباعة</h3><button class="btn quiet sm" on:click={()=>load(orderId)}>تحديث</button></div><input bind:value={search} placeholder="رقم الطلبية أو شركة التوصيل">{/if}
 {#if !orderId}<BagSlips bind:bagged onChange={()=>load(orderId)}/>{/if}
 {#if error}<p class="msg bad" role="alert">{error}{#if orderId} <button type="button" class="lnk" on:click={()=>load(orderId)}>أعد المحاولة</button>{/if}</p>{/if}
 {#if pendingLog}<button type="button" class="soft wide" on:click={retryLog}>إعادة تسجيل العملية (دون إعادة الطباعة)</button>{/if}
 {#if confirming&&!pendingLog}<div class="msg ask" role="status"><b>هل خرج بون <span dir="ltr">MD{confirming.code}</span> من الطابعة؟</b><div class="two"><button type="button" class="big sm" on:click={()=>record(confirming,'confirmed')}>نعم، طُبع</button><button type="button" class="soft" on:click={()=>confirming=null}>لا</button></div></div>{/if}
 {#if !orderId}<h4 class="sec"><span>بونات اليوم — لم تُطبع بعد</span><em>{todo.length}</em>{#if todo.some(x=>x.kind!=='waiting')}<button type="button" class="allbtn" disabled={busy||!!pendingLog} on:click={markAll}>✓ كلها طُبعت</button>{/if}</h4>{#if !todo.length&&!error}<p class="clear">كل البونات مطبوعة ✓</p>{/if}{/if}
 {#each ordered as o (o.order_id)}
 <div class="wrap" animate:flip={{duration:520,easing:quintOut}}>
 {#if !orderId&&doneRows.length&&o.order_id===doneRows[0].order_id}<h4 class="sec done"><span>بونات مطبوعة</span><em>{doneRows.length}</em></h4>{/if}
 <article class="slip" class:done={!orderId&&o.slip_count>0} class:busy={busyId===o.order_id}>
  <div class="top">
   <div class="paper" class:car={o.kind==='carrier'} aria-hidden="true"><b dir="ltr">{o.kind==='carrier'?(o.carrier||'').toUpperCase():'debieb Graphic'}</b>{#if o.kind==='carrier'}<i></i><i class="m"></i><span class="bars"></span>{:else}<strong dir="ltr">MD{o.code}</strong><span class="qr"></span>{/if}<i></i><i class="m"></i></div>
   <div class="body">
    <div><b class="nm">{o.kind==='carrier'?'بوردرو '+(o.carrier||''):o.kind==='counter'||o.kind==='box'?'وصل الزبون':names[o.kind]}{#if o.kind!=='waiting'}<i class="st" class:ok={o.slip_count>0}>{o.slip_count>0?'✓ طُبع':'لم يُطبع'}</i>{/if}</b>
     {#if !orderId}<b class="cd" dir="ltr">{many(o)>1?o.wait_codes.map(c=>'MD'+c).join(' + '):o.parcel_codes?.length>1?o.parcel_codes.map(c=>'MD'+c).join(' + '):'MD'+o.code}</b>{/if}
     <small>{o.kind==='waiting'?(many(o)>1?`${o.client_name||'زبون واحد'}: ${many(o)} طلبيات لنفس العنوان، تخرج ببون واحد`:'اختر التوصيل أولاً، ثم يُطبع البون'):[o.parcel_codes?.length>1?`${o.kind==='carrier'?'بوردرو':'بون'} واحد لـ ${o.parcel_codes.length} طلبيات`:'',o.kind==='counter'||o.kind==='box'?names[o.kind]:'',o.slip_count?(o.slip_count===1?'✓ طُبع مرة واحدة':o.slip_count===2?'طُبع مرتين':`طُبع ${o.slip_count} مرات`):'لم يُطبع بعد'].filter(Boolean).join('، ')}</small>
     {#if !orderId&&o.ship_credit}<small class="red">سماح بالدين: الزبون يدفع التوصيل فقط</small>{/if}</div>
    {#if o.kind!=='waiting'}
     {#if window.mydtfSlips?.printLabel&&!isYalidine(o.carrier)}<select aria-label="الطابعة" value={selected[o.machine_id]||device(o)} on:change={e=>select(o,e.currentTarget.value)}><option value="">طابعة 100 × 150</option>{#each printers as p}<option value={p.name}>{p.name}</option>{/each}</select>{/if}
     <button type="button" class="big" disabled={busy||!!pendingLog||!!confirming} on:click={()=>print(o)}>{busy?'لحظة…':o.kind==='carrier'?(o.slip_count?'أعد طباعة البوردرو':'اطبع البوردرو'):(o.slip_count?'أعد الطباعة':'اطبع الوصل')}</button>
     <div class="two">{#if !o.slip_count&&!orderId}<button type="button" class="soft ok" disabled={busy||!!pendingLog} on:click={()=>markPrinted(o)}>تم طبعه ✓</button>{/if}<button type="button" class="soft" disabled={busy} on:click={()=>preview(o)}>معاينة</button>{#if o.kind==='carrier'}<button type="button" class="soft" disabled={busy} on:click={()=>original(o)}>PDF الأصلي</button>{/if}</div>
    {/if}
   </div>
  </div>
  {#if o.delivery_mode==='pickup'&&['admin','manager'].includes($me?.role)&&!['delivered','shipped'].includes(o.status)}
   <div class="dest" role="group" aria-label="مكان الاستلام">{#each [['counter','الكونتوار'],['box','صندوق الاستلام']] as [v,t]}<button type="button" class:on={o.pickup_destination===v} aria-pressed={o.pickup_destination===v} on:click={()=>o.pickup_destination!==v&&destination(o,v)}>{t}</button>{/each}</div>{/if}
  {#if o.kind==='waiting'}
   {#if o.creation_pending}<p class="msg">إنشاء الشحنة قيد التحقق. لا تُعد الإرسال حتى تتأكد من شركة التوصيل.</p>{#if ['admin','manager'].includes($me?.role)}<button type="button" class="soft wide" disabled={busy} on:click={()=>resetShipment(o)}>إعادة فتح المحاولة بعد التحقق</button>{/if}
   {:else}
    {#if ship?.order_id===o.order_id}<div class="pick"><ParcelPicker orderId={o.order_id} bind:orders={shipOrders} bind:credit={shipCredit} bind:loaded={shipReady}/><div class="two"><button type="button" class="big sm" disabled={busy||!shipReady} on:click={()=>chooseDelivery(o,'yalidine')}>{busy?'جارٍ الإنشاء…':shipOrders.length>1?'Yalidine: بوردرو واحد لـ '+shipOrders.length+' طلبيات':'Yalidine: أنشئ البوردرو'}</button>{#if o.delivery_mode==='home'&&(o.couriers||[]).length}<select aria-label="الموزّع" bind:value={courierSel[o.order_id]}><option value={undefined}>اختر الموزّع</option>{#each o.couriers as c}<option value={c.id}>{c.name}</option>{/each}</select><button type="button" class="soft ok" disabled={busy||!shipReady||!courierSel[o.order_id]} on:click={()=>courierGroup(o)}>{shipOrders.length>1?'الموزّع: بون واحد لـ '+shipOrders.length:'أسندها للموزّع'}</button>{/if}{#if o.delivery_mode==='home'}<button type="button" class="soft ok" disabled={busy||!shipReady} on:click={()=>ownDriver(o)}>{shipOrders.length>1?'سائقي: بون واحد لـ '+shipOrders.length:'سائقي (بدون حساب)'}</button>{/if}<button type="button" class="soft" disabled={busy} on:click={()=>ship=null}>إلغاء</button></div></div>
    {:else}<button type="button" class="big" disabled={busy||!!confirming||!!pendingLog} on:click={()=>{ship=o;shipCredit=false;shipReady=false;error='';}}>{many(o)>1?'جهّز التوصيل: بون واحد لـ '+many(o)+' طلبيات':'جهّز التوصيل واطبع البون'}</button>{/if}
   {/if}
  {/if}
 </article>
 </div>
 {:else}{#if !error&&orderId}<p class="muted">لا توجد بونات متاحة بعد.</p>{/if}{/each}
</section>
<style>
 .ps{display:flex;flex-direction:column;gap:14px}.wrap{display:flex;flex-direction:column;gap:14px}
 .sec{display:flex;align-items:center;gap:10px;margin:8px 4px 0;font-size:16px;font-weight:700;color:#E4F2EA}
 .sec em{font-style:normal;min-width:30px;padding:3px 11px;border-radius:16px;background:linear-gradient(180deg,#7FE0A733,#4DBB7C22);border:1px solid #7FE0A744;color:#8FEAB3;font-size:13px;text-align:center}
 .sec.done{margin-top:22px;color:#9DB0A5}.sec.done em{background:#ffffff10;border-color:#ffffff22;color:#C3D1C9}
 .allbtn{margin-inline-start:auto;min-height:38px;padding:4px 16px;border-radius:19px;border:1px solid #7FE0A755;background:#7FE0A71A;color:#9DE6BC;font-size:13px;font-weight:700;transition:background .25s,border-color .25s,box-shadow .25s}.allbtn:hover{background:#7FE0A733;box-shadow:0 0 0 4px #7FE0A711}
 .clear{margin:0;padding:22px;border:1px dashed #7FE0A755;border-radius:26px;background:radial-gradient(120% 140% at 50% 0,#7FE0A722,transparent 70%);color:#9DE6BC;text-align:center;font-weight:700;font-size:15px}
 .slip{position:relative;display:flex;flex-direction:column;gap:12px;min-width:0;padding:16px 18px;border:1px solid #ffffff17;border-radius:26px;overflow:hidden;background:radial-gradient(140% 120% at 100% 0,#1F3A2B 0,#142219 48%,#0F1912 100%);box-shadow:inset 0 1px 0 #ffffff1c,inset 0 -18px 30px -24px #7FE0A722,0 16px 32px -20px #000;transition:border-color .3s,opacity .4s,box-shadow .3s;animation:rise .5s cubic-bezier(.2,.8,.2,1) both}
 .slip:hover{border-color:#7FE0A766;box-shadow:inset 0 1px 0 #ffffff22,inset 0 -18px 30px -24px #7FE0A744,0 18px 38px -18px #000}
 .slip::before{content:"";position:absolute;inset:0 0 auto 0;height:1px;background:linear-gradient(90deg,transparent,#9DE6BC88,transparent);pointer-events:none}
 .slip.busy::after{content:"";position:absolute;inset:auto 0 0 0;height:4px;background:linear-gradient(90deg,transparent,#7FE0A7,#4DBB7C,transparent);background-size:50% 100%;background-repeat:no-repeat;animation:sweep 1.1s linear infinite}
 .slip.done{background:linear-gradient(160deg,#142019,#0E1712);box-shadow:inset 0 1px 0 #ffffff0d;opacity:.8;padding:12px 16px}.slip.done:hover{opacity:1}
 @keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
 @keyframes sweep{from{background-position:120% 0}to{background-position:-20% 0}}
 .top{display:flex;align-items:center;gap:18px}.body{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
 .nm{display:flex;align-items:center;gap:10px;font-size:17px}.cd{display:inline-block;margin-top:4px;padding:3px 12px;border-radius:14px;background:#7FE0A71C;border:1px solid #7FE0A733;text-align:right;color:#9DE6BC;font-size:15px}
 .st{font-style:normal;padding:2px 10px;border-radius:12px;background:#FFB84D22;border:1px solid #FFB84D55;color:#FFD08A;font-size:12px;font-weight:700}.st.ok{background:#7FE0A71F;border-color:#7FE0A755;color:#9DE6BC}
 small{display:block;margin-top:4px;font-size:14px;color:#A6B7AD}small.red{color:var(--red)}
 .paper{flex:none;width:92px;height:138px;padding:9px;border-radius:8px;background:#fff;color:#111;box-shadow:0 10px 24px -6px #000c;display:flex;flex-direction:column;align-items:center;gap:6px;overflow:hidden}.paper b{font-size:11px;line-height:1.1;max-width:100%;overflow:hidden}.paper strong{font-size:19px;line-height:1}.paper i{flex:none;width:100%;height:5px;background:#c4c4c4}.paper i.m{width:68%}.car{align-items:flex-start}.car b{font-size:12px}
 .bars{flex:1;width:100%;background:repeating-linear-gradient(90deg,#111 0 3px,#fff 3px 5px,#111 5px 6px,#fff 6px 8px,#111 8px 12px,#fff 12px 13px)}.qr{flex:1;width:56px;background:repeating-conic-gradient(#111 0 25%,#fff 0 50%) 0 0/12px 12px}
 .big{width:100%;min-height:52px;padding:6px 16px;border-radius:26px;background:linear-gradient(180deg,#86E8AE 0,#4DBB7C 100%);color:#04140B;font-size:16px;font-weight:800;text-align:center;box-shadow:inset 0 1px 0 #ffffff77,0 10px 24px -10px #5CC98ACC;transition:filter .25s,box-shadow .25s}.big:hover{filter:brightness(1.08);box-shadow:inset 0 1px 0 #ffffff88,0 12px 28px -8px #5CC98A}
 .soft{min-height:44px;padding:4px 16px;border:1px solid #ffffff22;border-radius:22px;background:linear-gradient(180deg,#ffffff12,#ffffff08);font-size:14px;font-weight:600;text-align:center;transition:border-color .25s,background .25s}.soft:hover{border-color:#7FE0A788;background:#7FE0A714}.soft.ok{border-color:#7FE0A755;color:#9DE6BC}
 button:disabled{opacity:.5;cursor:not-allowed}.wide{width:100%}
 .slip.done .paper,.slip.done select{display:none}.slip.done .top{gap:0}.slip.done .nm{font-size:15px}.slip.done .body{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:10px}.slip.done .big{width:auto;min-height:40px;padding:4px 18px;font-size:14px;background:#ffffff12;color:#DDEBE2;box-shadow:none;border:1px solid #ffffff24}.slip.done .big:hover{background:#7FE0A722;border-color:#7FE0A788}.slip.done .soft{min-height:40px}
 .two{display:flex;gap:8px}.two>button{flex:1;min-width:0}
 .msg{padding:12px 16px;border-radius:18px;background:#0F2B27;font-size:14px}.msg.bad{background:#3A1614;color:#FFC9C2}.ask{display:flex;flex-direction:column;gap:9px;background:#3A2D0C;color:#FFE9B0}.lnk{background:none;text-decoration:underline;color:inherit}
 .dest{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:28px;background:#0B1610;border:1px solid #24372B}.dest button{min-height:44px;border-radius:24px;background:transparent;font-weight:600;color:#C3D1C9;text-align:center;transition:background .3s,color .3s}.dest button.on{background:linear-gradient(180deg,#2A8856,#1F6B42);color:#fff}
 .cour{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.cour select{min-height:44px}.pick{border:1px solid #2C4437;border-radius:18px;padding:12px}
.cd{white-space:normal!important;overflow-wrap:anywhere}.pick{min-width:0}.pick .two{flex-wrap:wrap}.pick select{min-width:0;max-width:100%}@media(max-width:480px){.paper{display:none}.top{gap:0}}
</style>
