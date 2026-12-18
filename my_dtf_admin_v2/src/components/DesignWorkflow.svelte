<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {rpc,errMsg} from '../lib/sb.js';
 import {toast,liveTick} from '../lib/store.js';
 import {uploadProduction,downloadProduction,abandonProduction} from '../lib/designWorkflow.js';
 export let order;export let data;export let role;export let canDesign=false;export let canStart=false;export let finalLen='';export let onDone=()=>{};
 let file=null,reason='',busy=false,progress=0,err='',requestId=null,showReturn=false;
 const reasons=['الدقة ضعيفة للطباعة','المقاس غير صحيح','الخلفية غير شفافة','الملف تالف أو لا يُفتح'];
 $: files=data?.files||[];
 $: prepared=files.filter(f=>f.kind==='prepared'&&f.state==='published').sort((a,b)=>b.version-a.version)[0];
 $: returned=files.filter(f=>f.kind==='return'&&f.state==='published').sort((a,b)=>b.version-a.version)[0];
 $: draft=files.find(f=>f.own&&['uploading','verified'].includes(f.state));
 $: kind=canDesign?'prepared':'return';
 $: permitted=canDesign||(canStart&&(!prepared||(prepared.downloaded&&(prepared.downloadedByMe||['admin','manager'].includes(role)))));
 $: expanded=canDesign||showReturn||!!currentDraft;
 $: currentDraft=draft?.kind===kind?draft:null;
 $: length=Number(String(finalLen).replace(',','.'));
 function choose(e){file=e.currentTarget.files?.[0]||null;if(!currentDraft)requestId=null;err='';}
 async function refresh(){await onDone();liveTick.update(n=>n+1)}
 async function upload(){
  if(busy||!file||!permitted)return;
  if(currentDraft&&(currentDraft.size!==file.size||currentDraft.name!==file.name)){err='اختر نفس الملف أو ألغِ المسودة السابقة';return}
  const id=currentDraft?.id||requestId||crypto.randomUUID();requestId=id;busy=true;progress=0;err='';
  try{await uploadProduction(order.id,kind,id,file,p=>progress=p);file=null;requestId=null;toast('اكتمل رفع الملف والتحقق منه');await refresh()}
  catch(e){err=errMsg(e)+' — أعد المحاولة بنفس الملف أو ألغِ المسودة';await onDone()}
  finally{busy=false}
 }
 async function abandon(){
  if(busy||!currentDraft||!await liquidConfirm('إلغاء هذا الملف غير المرسل وحذفه من السحابة؟',{danger:true}))return;busy=true;err='';
  try{await abandonProduction(order.id,currentDraft.id);file=null;requestId=null;await refresh()}catch(e){err=errMsg(e)}finally{busy=false}
 }
 async function publish(){
  if(busy||currentDraft?.state!=='verified'||(kind==='prepared'?!(length>0):reason.trim().length<3))return;
  busy=true;err='';
  try{await rpc('dtf_design_file_publish',{p_id:currentDraft.id,p_length:kind==='prepared'?length:null,p_reason:kind==='return'?reason.trim():null});toast(kind==='prepared'?'أرسل الملف النهائي إلى الطباعة':'أرسل الملف الأصلي وسبب الرفض إلى المصمم');file=null;reason='';await refresh()}catch(e){err=errMsg(e)}finally{busy=false}
 }
 async function download(f){
  if(busy)return;busy=true;err='';
  try{const v=await downloadProduction(f);toast(v.removed?'تم حفظ الملف والتحقق منه':'تم حفظ الملف؛ أعد المحاولة لاحقاً لإكمال الحذف السحابي');await refresh()}catch(e){err=errMsg(e)}finally{busy=false}
 }
</script>
{#if canDesign||canStart||data?.active}
<div class="card" style="margin-top:12px"><h3>{canDesign?'2 · الملف النهائي للمصمم':'ملفات الإنتاج'} · MD{order.code}</h3>
 {#if canDesign}<p class="small muted">جهّز الملف في Photoshop ثم ارفع النسخة النهائية وتحقق من اكتمال الرفع. اضغط إرسال إلى الطابع فقط بعد ذلك. رقم MD لا يتغير.</p>{/if}
 {#if err}<div class="notice bad small" role="alert">{err}</div>{/if}
 {#if returned&&canDesign}<div class="notice warn small">تصحيح V{returned.version} · {returned.reason}<br/>نزّل الملف الأصلي المعاد قبل رفع النسخة المصححة.</div>{/if}
 {#each files.filter(f=>f.state==='published') as f(f.id)}
  <div class="tile" style="margin:8px 0"><div class="row between wrap"><b>{f.kind==='prepared'?'ملف الطباعة':'ملف التصحيح'} · V{f.version}</b><span>{(f.size/1048576).toFixed(2)} MB</span></div><div class="small muted">{f.name}</div>{#if f.reason}<p class="small">{f.reason}</p>{/if}{#if f.downloaded}<p class="small green">محفوظ على {f.host||'Windows'}</p>{/if}{#if f.canDownload}<button class="btn quiet sm" disabled={busy} on:click={()=>download(f)}>{f.downloaded?'فتح الملف المحفوظ':'تنزيل الملف إلى Windows'}</button>{/if}</div>
 {/each}
 {#if canStart}<button class="btn quiet block" disabled={busy||!permitted} on:click={()=>showReturn=!showReturn}>{expanded?'الملف غير صالح — إرفاق الملف':'الملف غير صالح؟ إرجاع مع الملف'}</button>{/if}
 {#if permitted&&expanded}
  <div class="notice" style="margin-top:10px"><h4>{kind==='prepared'?((prepared||returned||order.return_reason)?'رفع النسخة المصححة':'رفع ملف التصميم النهائي'):'إرجاع الملف غير الصالح'}</h4>
   {#if kind==='return'}<p class="small muted">اختر نفس الملف الذي استلمته للطباعة، دون تعديله. {prepared?'يُتحقق من حجمه وبصمته قبل الإرسال.':'ملف قديم: يتم التحقق من اكتمال الرفع، لكن لا توجد بصمة سابقة للمقارنة.'}</p><label>سبب عدم صلاحية الملف</label><div class="row wrap">{#each reasons as r}<button class="btn quiet sm" disabled={busy} on:click={()=>reason=r}>{r}</button>{/each}</div><textarea bind:value={reason} maxlength="500" disabled={busy} placeholder="اكتب سبب التصحيح"></textarea>{/if}
   {#if currentDraft}<p class="small">{currentDraft.name} · {currentDraft.state==='verified'?'تم التحقق من الرفع':'رفع غير مكتمل'} · V{currentDraft.version}</p>{/if}
   {#if currentDraft?.state!=='verified'}<input type="file" accept=".tif,.tiff,.png,.pdf,.psd,.ai,.jpg,.jpeg,.webp" disabled={busy} on:change={choose}/><button class="btn quiet" disabled={!file||busy} on:click={upload}>{busy?'جاري الرفع '+progress+'%':'رفع الملف والتحقق'}</button>{#if busy}<div class="bar"><i style="width:{progress}%"></i></div>{/if}{/if}
   {#if currentDraft?.state==='verified'}{#if kind==='return'}<p class="small green">تم التحقق من رفع الملف. أرسله مع السبب.</p>{:else}<p class="small muted">الطول الإجمالي المطلوب للطلبية (كل النسخ): {length>0?length+' سم':'أدخل الطول الحقيقي'}</p>{/if}
    <button class="btn" disabled={busy||(kind==='prepared'?!(length>0):reason.trim().length<3)} on:click={publish}>{kind==='prepared'?'إرسال الملف النهائي إلى الطابع':'إرسال للمصمم مع الملف'}</button>{/if}
   {#if currentDraft}<button class="btn quiet sm" disabled={busy} on:click={abandon}>إلغاء المسودة</button>{/if}
  </div>
 {:else if canStart&&!permitted}<p class="small muted">نزّل ملف الطباعة الأخير من Windows قبل بدء الطباعة أو إرجاع الملف.</p>{/if}
</div>
{/if}
