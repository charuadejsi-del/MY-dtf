<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {materials,services,summary} from '../lib/purchaseCatalog.js';
 import {closeModal,me} from '../lib/store.js';
 import {da} from '../lib/fmt.js';
 export let initialSupplier='';
 export let initialKind='';
 let service='dtf',material=materials.find(x=>x.service==='dtf'&&x.kind===initialKind)?.id||'dtf-film',supplier=initialSupplier,qty='',pack='',price='',method='credit',partial='',account='',reference='',due='',note='';
 let suppliers=[],accounts=[],catalog={},ready=false,loading=true,error='',catalogError='',treasuryError='';
 $: item=materials.find(x=>x.id===material)||materials[0];
 $: candidates=suppliers.filter(x=>x.active&&(!ready||(catalog[x.id]||[]).includes(material)));
 $: calc=summary(qty,pack,price,method,partial);
 async function load(){loading=true;error='';try{const b=await rpc('dtf_suppliers_board');suppliers=b.suppliers||[];}catch(e){error=errMsg(e);}
 try{const r=await rpc('dtf_material_catalog');catalog=r.suppliers||{};ready=true;}catch(e){ready=false;catalogError='كتالوج المواد غير مفعّل على قاعدة البيانات بعد';}
 try{const t=await rpc('dtf_treasury_report');accounts=t.accounts||[];if(!t.configured)treasuryError='الخزينة غير مهيّأة';}catch(e){treasuryError=errMsg(e);}finally{loading=false}}
 function switchService(){material=materials.find(x=>x.service===service)?.id;switchMaterial();}
 function switchMaterial(){supplier=initialSupplier&&(!ready||(catalog[initialSupplier]||[]).includes(material))?initialSupplier:'';pack='';price='';}
 $: if(ready&&supplier&&!candidates.some(x=>x.id===supplier))supplier='';
 load();
</script>
<h2>إضافة مشتريات للمخزون</h2>
<p class="small muted">اختيار الخدمة والمادة والمورد ثم تحديد مصدر الدفع.</p>
<div class="notice small">واجهة المشتريات الجديدة قيد الربط والتحقق. حفظ المشتريات الجديدة غير مفعّل؛ العمليات الحالية تبقى متاحة في قسم المخزون والموردين.</div>
{#if error}<div class="notice bad small">{error} <button class="btn quiet sm" on:click={load}>إعادة المحاولة</button></div>{/if}
<label>الخدمة</label><select bind:value={service} on:change={switchService}>{#each services as [id,name]}<option value={id}>{name}</option>{/each}</select>
<label>المادة</label><select bind:value={material} on:change={switchMaterial}>{#each materials.filter(x=>x.service===service) as p}<option value={p.id}>{p.name}</option>{/each}</select>
<label>المورد</label><select bind:value={supplier} disabled={loading}><option value="">اختر المورد</option>{#each candidates as x}<option value={x.id}>{x.name}</option>{/each}</select>
{#if !ready}<p class="tiny muted">{catalogError} — قائمة الموردين غير مفلترة مؤقتاً.</p>{:else if !candidates.length}<p class="small red">لا يوجد مورد لهذه المادة؛ أضفها في بطاقة المورد.</p>{/if}
<div class="grid g2"><div><label>الكمية ({item.unit})</label><input type="number" min="1" step="1" bind:value={qty} dir="ltr"/></div><div><label>محتوى الوحدة ({item.measure})</label><input type="number" min="0.001" step="0.001" bind:value={pack} dir="ltr"/></div></div>
<label>سعر الوحدة (دج)</label><input type="number" min="0.01" step="0.01" bind:value={price} dir="ltr"/>
<label>طريقة الدفع</label><select bind:value={method}><option value="cash">نقداً</option><option value="credit">بالدين</option><option value="cheque">شيك</option><option value="transfer">تحويل / إيداع</option><option value="partial">دفع جزئي</option></select>
{#if method==='partial'}<label>المبلغ المدفوع الآن</label><input type="number" min="0" step="0.01" bind:value={partial} dir="ltr"/>{/if}
{#if ['cash','transfer','partial'].includes(method)}<label>مصدر الأموال</label><select bind:value={account}><option value="">اختر الصندوق أو الخزنة</option>{#each accounts as a}<option value={a.code}>{a.label}</option>{/each}</select>{#if treasuryError}<p class="small muted">{treasuryError}</p>{/if}{/if}
{#if method==='cheque'||method==='transfer'}<label>{method==='cheque'?'رقم الشيك':'مرجع التحويل'}</label><input bind:value={reference}/>{/if}
{#if method==='cheque'}<label>تاريخ الاستحقاق</label><input type="date" bind:value={due}/>{/if}
<label>ملاحظة / رقم الفاتورة</label><input bind:value={note}/>
<div class="notice small" style="margin-top:12px">الكمية: <b>{calc.quantity} {item.measure}</b> · الإجمالي: <b>{da(calc.total)}</b><br/>المدفوع: <b class="green">{da(calc.paid)}</b> · الباقي: <b class="gold">{da(calc.due)}</b></div>
<div class="row" style="margin-top:12px"><button class="btn grow" disabled>حفظ — بانتظار تفعيل الربط</button><button class="btn quiet" on:click={closeModal}>إغلاق</button></div>
