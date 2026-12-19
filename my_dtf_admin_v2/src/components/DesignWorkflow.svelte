<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {rpc,errMsg} from '../lib/sb.js';
 import {toast,liveTick} from '../lib/store.js';
 import {uploadProduction,downloadProduction,abandonProduction} from '../lib/designWorkflow.js';
 export let order;export let data;export let role;export let canDesign=false;export let canStart=false;export let finalLen='';export let onDone=()=>{};
 const MAX_TOTAL=2*1024*1024*1024,OK_EXT=/\.(tiff?|png|pdf|psd|ai|jpe?g|webp)$/i;
 let queue=[],reason='',busy=false,progress=0,current='',err='',showReturn=false,ids={};
 const reasons=['الدقة ضعيفة للطباعة','المقاس غير صحيح','الخلفية غير شفافة','الملف تالف أو لا يُفتح'];
 const mb=n=>(n/1048576).toFixed(n<10485760?2:0)+' MB';
 const total=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':mb(n);
 $: files=data?.files||[];
 $: topVersion=Math.max(0,...files.filter(f=>f.kind==='prepared'&&f.state==='published').map(f=>f.version));
 // Dernière série publiée (plusieurs fichiers possibles par version).
 $: preparedSet=files.filter(f=>f.kind==='prepared'&&f.state==='published'&&f.version===topVersion);
 $: prepared=preparedSet[0];
 $: returned=files.filter(f=>f.kind==='return'&&f.state==='published').sort((a,b)=>b.version-a.version)[0];
 $: kind=canDesign?'prepared':'return';
 $: allDownloaded=preparedSet.length>0&&preparedSet.every(f=>f.downloaded&&(f.downloadedByMe||['admin','manager'].includes(role)));
 $: permitted=canDesign||(canStart&&(!prepared||allDownloaded));
 $: drafts=files.filter(f=>f.own&&f.kind===kind&&['uploading','verified'].includes(f.state));
 $: draftBytes=drafts.reduce((a,f)=>a+f.size,0);
 $: queueBytes=queue.reduce((a,f)=>a+f.size,0);
 $: allVerified=drafts.length>0&&drafts.every(f=>f.state==='verified');
 const multi=true;
 let dragOver=false;
 function drop(e){e.preventDefault();dragOver=false;if(busy)return;choose({currentTarget:{files:e.dataTransfer?.files||[],set value(_){}}})}
 $: expanded=canDesign||showReturn||drafts.length>0;
 $: length=Number(String(finalLen).replace(',','.'));
 $: toDownload=files.filter(f=>f.state==='published'&&f.canDownload&&!f.downloaded);
 function choose(e){
  const picked=[...(e.currentTarget.files||[])];e.currentTarget.value='';err='';
  const bad=picked.filter(f=>!f.size||!OK_EXT.test(f.name));
  const fresh=picked.filter(f=>f.size&&OK_EXT.test(f.name)&&!queue.some(q=>q.name===f.name&&q.size===f.size)&&!drafts.some(d=>d.state==='verified'&&d.name===f.name&&d.size===f.size));
  const next=[...queue,...fresh];
  if(bad.length)err='ملف غير مدعوم: '+bad.map(f=>f.name).join('، ');
  if(draftBytes+next.reduce((a,f)=>a+f.size,0)>MAX_TOTAL){err='مجموع الملفات يتجاوز 2 جيغا ('+total(draftBytes+next.reduce((a,f)=>a+f.size,0))+')';return}
  queue=next;
 }
 function unqueue(i){queue=queue.filter((_,j)=>j!==i)}
 async function refresh(){await onDone();liveTick.update(n=>n+1)}
 async function upload(){
  if(busy||!queue.length||!permitted)return;
  busy=true;err='';let done=0;const count=queue.length;
  try{
   for(const file of [...queue]){
    // Reprendre un brouillon interrompu du même fichier, sinon nouvel identifiant.
    const resume=drafts.find(d=>d.state==='uploading'&&d.name===file.name&&d.size===file.size);
    const k=file.name+'|'+file.size;const id=resume?.id||ids[k]||(ids[k]=crypto.randomUUID());
    current=file.name+(count>1?' ('+(done+1)+'/'+count+')':'');progress=0;
    await uploadProduction(order.id,kind,id,file,p=>progress=p);
    delete ids[k];queue=queue.filter(q=>q!==file);done++;
    await onDone();
   }
   toast(done>1?'اكتمل رفع '+done+' ملفات والتحقق منها':'اكتمل رفع الملف والتحقق منه');await refresh();
  }
  catch(e){err=errMsg(e)+' — أعد المحاولة بنفس الملفات أو ألغِ الملف غير المكتمل';await onDone()}
  finally{busy=false;current=''}
 }
 async function abandon(d){
  if(busy||!d||!await liquidConfirm('إلغاء الملف «'+d.name+'» وحذفه من السحابة؟',{danger:true}))return;busy=true;err='';
  try{await abandonProduction(order.id,d.id);await refresh()}catch(e){err=errMsg(e)}finally{busy=false}
 }
 async function publish(){
  if(busy||!allVerified||queue.length||(kind==='prepared'?!(length>0):reason.trim().length<3))return;
  if(drafts.length>1&&!await liquidConfirm('إرسال '+drafts.length+' ملفات ('+total(draftBytes)+')'+(kind==='prepared'?' إلى الطابع؟':' للمصمم؟')))return;
  busy=true;err='';
  try{await rpc('dtf_design_file_publish',{p_id:drafts[0].id,p_length:kind==='prepared'?length:null,p_reason:kind==='return'?reason.trim():null});toast(kind==='prepared'?'أرسلت الملفات النهائية إلى الطباعة':'أرسل الملف الأصلي وسبب الرفض إلى المصمم');queue=[];reason='';await refresh()}catch(e){err=errMsg(e)}finally{busy=false}
 }
 async function download(f){
  if(busy)return;busy=true;err='';
  try{const v=await downloadProduction(f);toast(v.removed?'تم حفظ الملف والتحقق منه':'تم حفظ الملف؛ أعد المحاولة لاحقاً لإكمال الحذف السحابي');await refresh()}catch(e){err=errMsg(e)}finally{busy=false}
 }
 async function downloadAll(){
  if(busy||!toDownload.length)return;busy=true;err='';let n=0;const list=[...toDownload];
  try{for(const f of list){current=f.name+' ('+(n+1)+'/'+list.length+')';await downloadProduction(f,{open:n===list.length-1});n++}toast('تم حفظ '+n+' ملفات على Windows');await refresh()}
  catch(e){err=errMsg(e)+(n?' — حُفظ '+n+' من '+list.length:'');await refresh()}finally{busy=false;current=''}
 }
</script>
{#if canDesign||canStart||data?.active}
<div class="card" style="margin-top:12px"><h3>{canDesign?'2 · الملف النهائي للمصمم':'ملفات الإنتاج'} · MD{order.code}</h3>
 {#if canDesign}<p class="small muted">جهّز الملف في Photoshop ثم ارفع النسخة النهائية وتحقق من اكتمال الرفع. اضغط إرسال إلى الطابع فقط بعد ذلك. رقم MD لا يتغير.</p>{/if}
 {#if err}<div class="notice bad small" role="alert">{err}</div>{/if}
 {#if returned&&canDesign}<div class="notice warn small">تصحيح V{returned.version} · {returned.reason}<br/>نزّل الملف الأصلي المعاد قبل رفع النسخة المصححة.</div>{/if}
 {#if toDownload.length>1}<button class="btn block" disabled={busy} on:click={downloadAll}>تنزيل كل الملفات ({toDownload.length}) إلى Windows</button>{#if busy&&current}<p class="small muted">{current}</p>{/if}{/if}
 {#each files.filter(f=>f.state==='published') as f(f.id)}
  <div class="tile" style="margin:8px 0"><div class="row between wrap"><b>{f.kind==='prepared'?'ملف الطباعة':'ملف التصحيح'} · V{f.version}</b><span>{mb(f.size)}</span></div><div class="small muted">{f.name}</div>{#if f.reason}<p class="small">{f.reason}</p>{/if}{#if f.downloaded}<p class="small green">محفوظ على {f.host||'Windows'}</p>{/if}{#if f.canDownload}<button class="btn quiet sm" disabled={busy} on:click={()=>download(f)}>{f.downloaded?'فتح الملف المحفوظ':'تنزيل الملف إلى Windows'}</button>{/if}</div>
 {/each}
 {#if canStart}<button class="btn quiet block" disabled={busy||!permitted} on:click={()=>showReturn=!showReturn}>{expanded?'الملف غير صالح — إرفاق الملف':'الملف غير صالح؟ إرجاع مع الملف'}</button>{/if}
 {#if permitted&&expanded}
  <div class="notice" style="margin-top:10px"><h4>{kind==='prepared'?((prepared||returned||order.return_reason)?'رفع النسخة المصححة':'رفع ملفات التصميم النهائية'):'إرجاع الملف غير الصالح'}</h4>
   {#if kind==='return'}<p class="small muted">اختر نفس الملفات التي استلمتها للطباعة، دون تعديلها (يمكن عدة ملفات). {prepared?'يُتحقق من حجمه وبصمته قبل الإرسال.':'ملف قديم: يتم التحقق من اكتمال الرفع، لكن لا توجد بصمة سابقة للمقارنة.'}</p><label>سبب عدم صلاحية الملف</label><div class="row wrap">{#each reasons as r}<button class="btn quiet sm" disabled={busy} on:click={()=>reason=r}>{r}</button>{/each}</div><textarea bind:value={reason} maxlength="500" disabled={busy} placeholder="اكتب سبب التصحيح"></textarea>{:else}<p class="small muted">كل ملف يبقى منفصلاً عند الطابع.</p>{/if}
   {#each drafts as d(d.id)}<div class="row between wrap small" style="margin:4px 0"><span>{d.state==='verified'?'✓':'…'} {d.name} · {mb(d.size)} · {d.state==='verified'?'تم التحقق':'رفع غير مكتمل'}</span><button class="btn quiet sm" disabled={busy} on:click={()=>abandon(d)}>إلغاء</button></div>{/each}
   {#each queue as q,i(q.name+q.size)}<div class="row between wrap small" style="margin:4px 0"><span>⇡ {q.name} · {mb(q.size)}</span>{#if !busy}<button class="btn quiet sm" on:click={()=>unqueue(i)}>إزالة</button>{/if}</div>{/each}
   {#if drafts.length+queue.length>1}<p class="small muted">المجموع: {drafts.length+queue.length} ملفات · {total(draftBytes+queueBytes)} / 2 GB</p>{/if}
   <label class="dropzone" class:over={dragOver} on:dragover|preventDefault={()=>dragOver=true} on:dragleave={()=>dragOver=false} on:drop={drop}><input type="file" multiple accept=".tif,.tiff,.png,.pdf,.psd,.ai,.jpg,.jpeg,.webp" disabled={busy} on:change={choose}/><b>{queue.length||drafts.length?'إضافة ملفات أخرى':'اختر الملفات'}</b><span class="small muted">يمكن اختيار عدة ملفات معاً (Ctrl أو Shift) أو سحبها هنا · المجموع حتى 2 جيغا</span></label>
   {#if queue.length}<button class="btn quiet" disabled={busy} on:click={upload}>{busy?'جاري الرفع '+progress+'%':(queue.length>1?'رفع '+queue.length+' ملفات والتحقق':'رفع الملف والتحقق')}</button>{/if}
   {#if busy&&current}<p class="small muted">{current}</p><div class="bar"><i style="width:{progress}%"></i></div>{/if}
   {#if allVerified&&!queue.length}{#if kind==='return'}<p class="small green">تم التحقق من رفع الملف. أرسله مع السبب.</p>{:else}<p class="small muted">الطول الإجمالي المطلوب للطلبية (كل النسخ وكل الملفات): {length>0?length+' سم':'أدخل الطول الحقيقي'}</p>{/if}
    <button class="btn" disabled={busy||(kind==='prepared'?!(length>0):reason.trim().length<3)} on:click={publish}>{kind==='prepared'?(drafts.length>1?'إرسال '+drafts.length+' ملفات إلى الطابع':'إرسال الملف النهائي إلى الطابع'):(drafts.length>1?'إرسال '+drafts.length+' ملفات للمصمم':'إرسال للمصمم مع الملف')}</button>{/if}
  </div>
 {:else if canStart&&!permitted}<p class="small muted">نزّل كل ملفات الطباعة الأخيرة من Windows قبل بدء الطباعة أو إرجاع الملف.</p>{/if}
</div>
{/if}

<style>.dropzone{display:flex;flex-direction:column;gap:4px;align-items:center;justify-content:center;text-align:center;border:2px dashed var(--line);border-radius:14px;padding:16px;margin:8px 0;cursor:pointer}.dropzone.over{border-color:var(--gold)}.dropzone input{max-width:100%}</style>
