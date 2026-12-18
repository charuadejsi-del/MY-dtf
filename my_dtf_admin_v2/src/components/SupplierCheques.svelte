<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {rpc,errMsg} from '../lib/sb.js';
 import {me,liveTick,toast} from '../lib/store.js';
 import {da} from '../lib/fmt.js';
 let rows=[],accounts=[],open=false,loading=false,busy=false,error='',selected=null,state='cleared',account='',note='',request=null;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const labels={pending:'قيد الانتظار',cleared:'تم الصرف',bounced:'شيك مرفوض',cancelled:'ملغى'};
 $: pending=rows.filter(r=>r.state==='pending');
 $: overdue=pending.filter(r=>r.due&&r.due<today);
 async function load(){if(loading)return;loading=true;error='';try{rows=await rpc('dtf_material_cheques');if($me?.role==='admin'){const t=await rpc('dtf_treasury_report');accounts=t.accounts||[]}}catch(e){error=errMsg(e)}finally{loading=false}}
 function begin(r){selected=r;state='cleared';account='';note='';request=null}
 async function resolve(){
  if(busy||!selected||!note.trim()||(state==='cleared'&&!account))return;
  if(!request&&!await liquidConfirm('تأكيد الحالة النهائية للشيك؟ لا يمكن تكرار العملية.'))return;
  const args={p_purchase:selected.purchase_id,p_state:state,p_account:state==='cleared'&&account!=='external'?account:null,p_note:note.trim()};
  const key=JSON.stringify(args);if(!request)request={key,id:crypto.randomUUID()};if(request.key!==key)return;
  busy=true;error='';
  try{await rpc('dtf_material_cheque_resolve',{...args,p_request:request.id});toast('تم تسجيل حالة الشيك');selected=null;request=null;await load();liveTick.update(n=>n+1)}catch(e){error=errMsg(e)+' — أعد المحاولة بنفس البيانات'}finally{busy=false}
 }
 $: $liveTick,open&&load();
</script>
<div class="card" style="margin-bottom:12px"><div class="row between wrap"><h3>الشيكات ومواعيد الاستحقاق</h3><button class="btn quiet sm" on:click={()=>open=!open}>{open?'إخفاء':'فتح سجل الشيكات'}</button></div>
{#if open}<div class="grid g2"><div class="tile"><span>شيكات معلقة · {pending.length}</span><b>{da(pending.reduce((n,r)=>n+Number(r.amount),0))}</b></div><div class="tile"><span>متأخرة</span><b class:red={overdue.length>0}>{overdue.length}</b></div></div>
<p class="small muted">الشيك المعلق يبقى دَيناً محجوزاً ولا يُخصم من الخزينة حتى تأكيد الصرف. الشيك المرفوض أو الملغى يعيد الدين إلى الدفع العادي.</p>
{#if error}<div class="notice bad small">{error}<button class="btn quiet sm" on:click={load}>تحديث</button></div>{/if}
{#each rows as r(r.purchase_id)}<div class="tile" style="margin-top:8px"><div class="row between wrap"><b>{r.supplier_name} · {r.reference}</b><b>{da(r.amount)}</b></div><div class="row between wrap small"><span class:red={r.state==='pending'&&r.due<today}>الاستحقاق: {r.due||'—'}</span><span>{labels[r.state]}</span></div>{#if r.state==='pending'&&$me?.role==='admin'}<button class="btn quiet sm" disabled={busy||!!request} on:click={()=>begin(r)}>تسوية الشيك</button>{/if}</div>{:else}<p class="muted small">{loading?'جارٍ التحميل…':'لا توجد شيكات مسجلة'}</p>{/each}
{#if selected}<div class="notice" style="margin-top:12px"><h4>شيك {selected.reference} · {da(selected.amount)}</h4><fieldset disabled={busy||!!request} style="border:0;padding:0"><label>الحالة</label><select bind:value={state}><option value="cleared">تم الصرف فعلياً</option><option value="bounced">مرفوض</option><option value="cancelled">ملغى</option></select>{#if state==='cleared'}<label>مصدر الدفع المؤكد</label><select bind:value={account}><option value="">اختر المصدر</option><option value="external">حساب بنكي خارجي (لا يخصم من الصناديق)</option>{#each accounts as a}<option value={a.code}>{a.label} (تمويل نقدي فعلي)</option>{/each}</select>{/if}<label>مرجع التأكيد / السبب</label><input bind:value={note} maxlength="300"/></fieldset><div class="row"><button class="btn" disabled={busy||!note.trim()||(state==='cleared'&&!account)} on:click={resolve}>{busy?'جارٍ التسجيل…':request?'إعادة إرسال نفس العملية':'تأكيد'}</button><button class="btn quiet" disabled={busy||!!request} on:click={()=>selected=null}>إلغاء</button></div></div>{/if}
{/if}</div>