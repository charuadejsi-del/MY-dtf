<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {materials,services,summary} from '../lib/purchaseCatalog.js';
 import {closeModal,me,liveTick,toast} from '../lib/store.js';
 import {da} from '../lib/fmt.js';
 export let initialSupplier='';
 export let initialKind='';
 export let initialService='dtf';
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const primary=id=>['dtf-film','uv-a','sub-paper','tpu-film'].includes(id);
 const meta=id=>materials.find(m=>m.id===id);
 const fmt=n=>Number(n||0).toLocaleString('fr-FR',{maximumFractionDigits:3});
 const methods=[['cash','نقداً','◈'],['transfer','تحويل / إيداع','⇄'],['cheque','شيك','▤'],['credit','بالدين','◷'],['partial','دفع جزئي','◐']];
 let service=initialService,supplier=initialSupplier,lines=[],step=1,invoiceRef='',invoiceDate=today,method='credit',partial='',account='',reference='',due='',note='';
 let discount=0,fees=0;
 let suppliers=[],accounts=[],catalog={},ready=false,loading=true,error='',treasuryError='',treasuryReady=false,busy=false,request=null,result=null,receipt=null;
 $: available=materials.filter(m=>m.service===service);
 $: candidates=suppliers.filter(s=>s.active&&available.some(m=>(catalog[s.id]||[]).includes(m.id)));
 $: allowed=available.filter(m=>(catalog[supplier]||[]).includes(m.id));
 $: validLines=lines.length>0&&lines.every(l=>allowed.some(m=>m.id===l.material)&&Number.isInteger(+l.qty)&&+l.qty>=1&&+l.qty<=200&&+l.pack>0&&+l.pack<=10000&&+l.price>=.01&&+l.price<=10000000&&Math.abs(+l.price*100-Math.round(+l.price*100))<1e-6&&Math.abs(+l.pack*(primary(l.material)?100:1000)-Math.round(+l.pack*(primary(l.material)?100:1000)))<1e-6);
 $: subtotal=lines.reduce((n,l)=>n+(Number.isFinite(+l.qty*+l.price)?Math.round(+l.qty*+l.price*100):0),0)/100;
 $: total=Math.round((subtotal-(+discount||0)+(+fees||0))*100)/100;
 $: adjustmentValid=Number.isFinite(+discount)&&Number.isFinite(+fees)&&+discount>=0&&+discount<=subtotal&&+fees>=0&&+fees<=1000000000&&total>0&&Math.abs(+discount*100-Math.round(+discount*100))<1e-6&&Math.abs(+fees*100-Math.round(+fees*100))<1e-6;
 $: paidMode=['cash','transfer','partial'].includes(method);
 $: paid=method==='credit'||method==='cheque'?0:method==='partial'?Math.round(+partial*100)/100:total;
 $: balance= Math.round((total-paid)*100)/100;
 $: infoValid=ready&&candidates.some(s=>s.id===supplier)&&!!invoiceDate&&invoiceDate<=today;
 $: valid=infoValid&&validLines&&adjustmentValid&&Number.isFinite(paid)&&paid>=0&&paid<=total&&(method!=='partial'||paid>0&&paid<total)&&(!paidMode||($me?.role==='admin'&&treasuryReady&&accounts.some(a=>a.code===account)))&&(!['cheque','transfer'].includes(method)||!!reference.trim())&&(method!=='cheque'||!!due);
 async function load(){
  loading=true;error='';treasuryError='';
  const [b,c,t]=await Promise.allSettled([rpc('dtf_suppliers_board'),rpc('dtf_material_catalog'),rpc('dtf_treasury_report')]);
  if(b.status==='fulfilled')suppliers=b.value.suppliers||[];else error=errMsg(b.reason);
  if(c.status==='fulfilled'){catalog=c.value.suppliers||{};ready=true;}else{ready=false;error=errMsg(c.reason);}
  if(t.status==='fulfilled'){accounts=t.value.accounts||[];treasuryReady=!!t.value.configured;if(!treasuryReady)treasuryError='الخزينة غير مهيأة';}else{treasuryReady=false;treasuryError=errMsg(t.reason);}
  if(supplier&&!suppliers.some(s=>s.id===supplier&&s.active))supplier='';
  if(initialKind&&supplier&&!lines.length){const m=materials.find(m=>m.service===service&&m.kind===initialKind&&(catalog[supplier]||[]).includes(m.id));if(m)add(m.id)}
  loading=false;
 }
 function changeService(id){if(service===id)return;if(lines.length&&!confirm('تغيير الخدمة سيحذف المواد المحددة. متابعة؟'))return;service=id;lines=[];if(!materials.some(m=>m.service===id&&(catalog[supplier]||[]).includes(m.id)))supplier='';}
 function changeSupplier(event){const id=event.currentTarget.value;if(lines.length&&id!==supplier&&!confirm('تغيير المورد سيحذف المواد المحددة. متابعة؟')){event.currentTarget.value=supplier;return;}supplier=id;lines=[];}
 function add(id){lines=[...lines,{key:crypto.randomUUID(),material:id,qty:1,pack:'',price:''}];}
 function toggle(id){if(lines.some(l=>l.material===id))lines=lines.filter(l=>l.material!==id);else add(id);}
 function remove(key){lines=lines.filter(l=>l.key!==key);}
 function update(key,field,value){lines=lines.map(l=>l.key===key?{...l,[field]:value}:l);}
 function next(){if(step===1&&infoValid)step=2;else if(step===2&&validLines)step=3;}
 async function save(){
  if(busy||!valid||result)return;
  const args={p_supplier:supplier,p_service:service,p_lines:lines.map(l=>({material:l.material,qty:+l.qty,pack:+l.pack,price:+l.price})),p_invoice_ref:invoiceRef.trim()||null,p_invoice_date:invoiceDate,p_method:method,p_paid:paid,p_account:paidMode?account:null,p_reference:['cheque','transfer'].includes(method)?reference.trim():null,p_due:method==='cheque'?due:null,p_note:note.trim()||null,p_discount:+discount||0,p_fees:+fees||0};
  const key=JSON.stringify(args);
  if(request&&request.key!==key){error='هناك عملية حفظ سابقة غير مؤكدة. أعد المحاولة بنفس البيانات قبل تغيير الفاتورة.';return;}
  if(!request)request={key,id:crypto.randomUUID()};
  busy=true;error='';
  try{result=await rpc('dtf_material_invoice_save_v2',{...args,p_request:request.id});receipt={...args,supplierName:suppliers.find(s=>s.id===supplier)?.name,accountName:accounts.find(a=>a.code===account)?.label};toast('تم حفظ الفاتورة والمخزون والحساب');liveTick.update(n=>n+1);}
  catch(e){error=errMsg(e)+' — أعد المحاولة بنفس البيانات لتجنب التكرار';}
  finally{busy=false}
 }
 function printReceipt(){
  if(!result||!receipt)return;
  const w=window.open('','_blank');if(!w){error='اسمح بفتح نافذة الطباعة';return}
  const d=w.document;d.title=result.invoice_no;d.body.dir='rtl';d.body.style.cssText='font-family:Arial,sans-serif;padding:25px;color:#111';
  const append=(tag,value)=>{const el=d.createElement(tag);el.textContent=value;d.body.appendChild(el);return el};
  append('h1','MY DTF — وصل مشتريات داخلي');append('h2',result.invoice_no+' · '+receipt.p_invoice_date);append('p','المورد: '+receipt.supplierName+' · '+(receipt.p_invoice_ref||''));
  const table=d.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;text-align:right';d.body.appendChild(table);
  const row=(cells,head=false)=>{const tr=table.insertRow();cells.forEach(v=>{const td=d.createElement(head?'th':'td');td.style.cssText='border:1px solid #ccc;padding:9px';td.textContent=v;tr.appendChild(td)})};
  row(['المادة','عدد الوحدات','محتوى الوحدة','سعر الوحدة','المجموع'],true);receipt.p_lines.forEach(l=>row([meta(l.material)?.name,l.qty,l.pack+' '+meta(l.material)?.measure,da(l.price),da(l.qty*l.price)]));
  append('p','المجموع: '+da(result.subtotal)+' · الخصم: '+da(result.discount)+' · المصاريف: '+da(result.fees));append('h3','الإجمالي: '+da(result.total));append('p','المدفوع: '+da(result.paid)+' · الباقي عند الشراء: '+da(result.remaining));append('p','طريقة الدفع: '+methods.find(m=>m[0]===receipt.p_method)?.[1]+' · '+(receipt.accountName||'')+' '+(receipt.p_reference||''));
  append('p','وثيقة داخلية لتسجيل المشتريات، ليست فاتورة ضريبية صادرة عن المورد.');w.focus();w.print();
 }
 load();
</script>
<div class="purchase-wizard" dir="rtl">
 <div class="pw-head"><div class="pw-symbol">＋</div><div><h2>إضافة مشتريات المخزون</h2><p class="small muted">فاتورة واحدة · عدة مواد · دفع واحد</p></div></div>
 <div class="pw-steps">{#each ['معلومات الشراء','إضافة المواد','الدفع والحفظ'] as label,i}<button class:current={step===i+1} class:complete={step>i+1} disabled={!!result||!!request||busy||i+1>=step} on:click={()=>step=i+1}><span>{step>i+1?'✓':i+1}</span><b>{label}</b></button>{/each}</div>
 {#if error}<div class="notice bad small" role="alert">{error}{#if !ready&&!request}<button class="btn quiet sm" on:click={load}>إعادة المحاولة</button>{/if}</div>{/if}
 {#if result}
  <div class="pw-section success"><h3>✓ تم حفظ الفاتورة بنجاح</h3><p class="num">{result.invoice_no}</p><div class="pw-total">{da(result.total)}</div><div class="row between"><span>المدفوع {da(result.paid)}</span><span>الباقي عند الشراء {da(result.remaining)}</span></div><p class="small muted">تم تسجيل المواد وحركة المورد والدفع.</p></div>
  <div class="row wrap"><button class="btn grow" on:click={printReceipt}>طباعة الوصل</button><button class="btn quiet grow" on:click={closeModal}>إغلاق</button></div>
 {:else if step===1}
  <section class="pw-section"><h3>معلومات الشراء</h3><label>نوع المخزون / الخدمة</label>
   <div class="pw-services">{#each services as [id,name]}<button class:chosen={service===id} on:click={()=>changeService(id)}>{name}</button>{/each}</div>
   <label>المورد</label><select value={supplier} on:change={changeSupplier} disabled={loading||!ready}><option value="">اختر المورد</option>{#each candidates as s}<option value={s.id}>{s.name}</option>{/each}</select>
   {#if ready&&!candidates.length}<p class="small red">لا يوجد مورد لهذه الخدمة. حدّد المواد أولاً في كتالوج المورد.</p>{/if}
   <div class="pw-fields"><div><label>تاريخ الفاتورة</label><input type="date" bind:value={invoiceDate} max={today}/></div><div><label>رقم فاتورة المورد (اختياري)</label><input bind:value={invoiceRef} maxlength="100" placeholder="FA-..." dir="ltr"/></div></div>
  </section><button class="btn pw-next" disabled={!infoValid||loading} on:click={next}>متابعة إلى المواد ←</button>
 {:else if step===2}
  <section class="pw-section"><div class="row between wrap"><h3>المواد المشتراة</h3><span class="small muted">{suppliers.find(s=>s.id===supplier)?.name} · {services.find(s=>s[0]===service)?.[1]}</span></div>
   <p class="small muted">اختر كل المواد التي اشتريتها</p>
   <div class="pw-materials">{#each allowed as m}<button class:chosen={lines.some(l=>l.material===m.id)} on:click={()=>toggle(m.id)}><span>{lines.some(l=>l.material===m.id)?'✓':'＋'}</span>{m.name}</button>{/each}</div>
   {#each lines as l,i (l.key)}{@const item=meta(l.material)}
    <div class="pw-line"><div class="row between"><b>{i+1}. {item.name}</b><button class="btn quiet sm red" on:click={()=>remove(l.key)}>حذف ×</button></div>
     <div class="pw-fields line-fields"><div><label>عدد ({item.unit})</label><div class="pw-qty"><button on:click={()=>update(l.key,'qty',Math.max(1,(+l.qty||1)-1))}>−</button><input type="number" min="1" max="200" step="1" value={l.qty} on:input={e=>update(l.key,'qty',e.currentTarget.value)} dir="ltr"/><button on:click={()=>update(l.key,'qty',Math.min(200,(+l.qty||0)+1))}>＋</button></div></div><div><label>محتوى الوحدة ({item.measure})</label><input type="number" min={primary(l.material)?0.01:0.001} step={primary(l.material)?0.01:0.001} value={l.pack} on:input={e=>update(l.key,'pack',e.currentTarget.value)} dir="ltr"/></div><div><label>سعر الوحدة (دج)</label><input type="number" min=".01" step=".01" value={l.price} on:input={e=>update(l.key,'price',e.currentTarget.value)} dir="ltr"/></div></div>
     <div class="row between small"><span>الكمية الإجمالية: {fmt(+l.qty*+l.pack)} {item.measure}</span><b class="green">{da((+l.qty||0)*(+l.price||0))}</b></div><button class="btn quiet sm" on:click={()=>add(l.material)}>＋ إضافة وحدة بنفس المادة بسعر / حجم آخر</button>
    </div>
   {:else}<div class="empty">اختر مادة لبدء الفاتورة</div>{/each}
  </section><div class="pw-summary"><span>{lines.length} مواد / أسطر</span><div><span class="small muted">إجمالي الفاتورة</span><div class="pw-total">{da(total)}</div></div></div>
  <div class="row"><button class="btn quiet" on:click={()=>step=1}>رجوع</button><button class="btn grow" disabled={!validLines} on:click={next}>متابعة إلى الدفع ←</button></div>
 {:else}
  <section class="pw-section"><h3>مراجعة فاتورة الشراء</h3><p class="small muted">{suppliers.find(s=>s.id===supplier)?.name} · {invoiceDate} · {invoiceRef||'بدون مرجع المورد'}</p>
   {#each lines as l (l.key)}<div class="pw-review row between"><div><b>{meta(l.material)?.name}</b><div class="tiny muted">{l.qty} × {l.pack} {meta(l.material)?.measure} · {da(l.price)} للوحدة</div></div><b>{da(l.qty*l.price)}</b></div>{/each}
   <div class="row between small"><span>المجموع قبل الخصم</span><b>{da(subtotal)}</b></div><fieldset disabled={busy||!!request}><div class="pw-fields"><div><label>الخصم (دج)</label><input type="number" min="0" max={subtotal} step=".01" bind:value={discount} dir="ltr"/></div><div><label>مصاريف الشراء الإضافية (دج)</label><input type="number" min="0" step=".01" bind:value={fees} dir="ltr"/></div></div></fieldset><p class="tiny muted">توزّع المصاريف والخصم على المواد بحسب قيمة كل سطر لتحديد تكلفة الشراء الفعلية.</p><div class="pw-summary"><span>الإجمالي النهائي</span><b class="pw-total">{da(total)}</b></div>
  </section>
  <section class="pw-section"><h3>طريقة الدفع</h3><fieldset disabled={busy||!!request}><div class="pw-payments">{#each methods as [id,label,ico]}<button type="button" class:chosen={method===id} on:click={()=>method=id}><span>{ico}</span>{label}</button>{/each}</div>
   {#if method==='partial'}<label>المبلغ المدفوع الآن</label><input type="number" min=".01" step=".01" bind:value={partial} dir="ltr"/>{/if}
   {#if paidMode}<label>من أي صندوق أو خزنة؟</label><select bind:value={account}><option value="">اختر مصدر الأموال</option>{#each accounts as a}<option value={a.code}>{a.label}</option>{/each}</select>{#if $me?.role!=='admin'}<p class="small red">الدفع من الخزينة خاص بالمدير.</p>{/if}{#if treasuryError}<p class="small red">{treasuryError}</p>{/if}{#if method==='transfer'}<p class="tiny muted">إيداع ممول من الصندوق المحدد؛ ليس حساباً بنكياً مستقلاً.</p>{/if}{/if}
   {#if ['cheque','transfer'].includes(method)}<label>{method==='cheque'?'رقم الشيك':'مرجع التحويل'}</label><input bind:value={reference} maxlength="100"/>{/if}
   {#if method==='cheque'}<label>تاريخ الاستحقاق</label><input type="date" bind:value={due}/><p class="tiny muted">الشيك يبقى دَيناً حتى التسوية.</p>{/if}
   <label>ملاحظات</label><input bind:value={note} maxlength="300"/>
  </fieldset><div class="pw-summary"><div>المدفوع <b class="green">{da(paid)}</b></div><div>الباقي <b>{da(balance)}</b></div></div></section>
  <div class="row"><button class="btn quiet" disabled={busy||!!request} on:click={()=>step=2}>رجوع</button><button class="btn grow" disabled={!valid||busy} on:click={save}>{busy?'جارٍ الحفظ…':request?'إعادة إرسال نفس الفاتورة':'✓ حفظ الفاتورة'}</button></div>
 {/if}
 {#if !result}<button class="btn quiet sm" disabled={busy} on:click={()=>{if(!request||confirm('قد تكون الفاتورة حُفظت. تحقق من سجل المورد قبل إنشاء فاتورة جديدة.'))closeModal()}}>إغلاق</button>{/if}
</div>
<style>
 .purchase-wizard{display:flex;flex-direction:column;gap:12px;min-width:0}.pw-head{display:flex;align-items:center;gap:12px}.pw-head h2,.pw-section h3{margin:0}.pw-head p{margin:4px 0}.pw-symbol{display:grid;place-items:center;width:44px;height:44px;border-radius:13px;background:var(--accent-soft);color:var(--accent2);font-size:28px}.pw-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;padding:9px;border:1px solid var(--line);border-radius:14px}.pw-steps button{background:none;border:none;display:grid;justify-items:center;gap:5px;color:inherit;font:inherit;font-size:11px}.pw-steps span{border-radius:50%;background:var(--card2);border:1px solid var(--line);width:25px;height:25px;display:grid;place-items:center}.pw-steps .current span,.pw-steps .complete span{background:var(--accent-soft);color:var(--accent2);border-color:var(--accent)}.pw-section{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--card);min-width:0}.pw-section label{display:block;margin-top:9px;font-size:12px}.pw-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.pw-fields input{width:100%;min-width:0}.pw-services,.pw-materials,.pw-payments{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:8px 0}.pw-services{grid-template-columns:repeat(2,minmax(0,1fr))}.pw-services button,.pw-materials button,.pw-payments button,.pw-qty button{background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:11px 6px;color:inherit;font:inherit;font-size:12px}.pw-materials button,.pw-payments button{display:flex;align-items:center;justify-content:center;gap:7px}.pw-materials button span,.pw-payments button span{font-size:17px;color:var(--accent2)}button.chosen{border-color:var(--accent);background:var(--accent-soft);color:var(--accent2)}.pw-line{border:1px solid var(--line);border-radius:12px;padding:10px;margin-top:9px;background:var(--card2)}.line-fields{grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:8px}.line-fields>div:last-child{grid-column:1/-1}.pw-qty{display:flex;align-items:center;gap:3px}.pw-qty input{flex:1;text-align:center;padding-inline:3px}.pw-qty button{padding:7px;flex:none}.pw-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px;border-radius:12px;background:var(--accent-soft);margin-top:9px}.pw-total{font-size:21px;font-weight:800;color:var(--accent2);font-variant-numeric:tabular-nums}.pw-next{width:100%}.pw-review{padding:8px 0;border-bottom:1px solid var(--line)}fieldset{border:0;padding:0;margin:0;min-width:0}.success{text-align:center}.pw-payments button{min-height:45px}
</style>
