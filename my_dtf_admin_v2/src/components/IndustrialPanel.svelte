<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {onDestroy} from 'svelte';import {every} from '../lib/quiet.js';
 import {sb,rpc,q,errMsg} from '../lib/sb.js';
 import {me,staff,board,loadBoard,liveTick,toast,machineLive} from '../lib/store.js';
 export let x; export let manage=false;
 let assigned=null, init='', busy=false, error='', preview='', previewKey='', request=0, tick=0, schedule=[], title='', date='', showSchedule=false;
 const timer=setInterval(()=>tick++,5000);let ptick=0;const stopPreview=every(30000,()=>ptick++);onDestroy(()=>{clearInterval(timer);stopPreview();request++});
 $: lv=(tick,machineLive(x));
 $: run=lv.activeJob?lv.live_run_key:null;
 $: if(x?.id && init!==x.id+':'+(x.assigned_operator_id||'')){init=x.id+':'+(x.assigned_operator_id||'');assigned=x.assigned_operator_id||null;}
 $: choices=$staff.filter(p=>p.role==='printer'&&p.active);
 $: if(run!==previewKey){preview='';previewKey=run;request++;if(run)readPreview(x.id,run);}
 $: ptick, run && readPreview(x.id,run);   // aperçu JPEG : lourd, relu toutes les 30 s seulement
 async function readPreview(id,key){
   const n=++request;
   try{const row=await q(sb.from('dtf_industrial_previews').select('jpeg_base64').eq('machine_id',id).eq('run_key',key).maybeSingle());if(n===request)preview=row?.jpeg_base64||'';}
   catch(e){if(n===request)preview='';}
 }
 async function assign(){
   if(!await liquidConfirm('تأكيد تغيير المسؤول عن الآلة؟'))return;busy=true;error='';
   try{await rpc('dtf_industrial_assign',{p_machine:x.id,p_operator:assigned||null});await loadBoard();liveTick.update(n=>n+1);toast('تم حفظ التعيين');}catch(e){error=errMsg(e);}finally{busy=false;}
 }
 async function attach(ev){
   const file=ev.currentTarget.files?.[0], key=run,id=x.id;ev.currentTarget.value='';
   if(!file||!key||!await liquidConfirm('هل هذه صورة التصميم المطابق للملف الجاري؟'))return;
   if(file.size>30*1024*1024){error='اختر صورة أصغر من 30 MB';return;}
   busy=true;error='';let img;
   try{
    img=await createImageBitmap(file);const scale=Math.min(1,720/Math.max(img.width,img.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    let data='';for(const quality of [0.8,0.65,0.45,0.3]){data=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(data.length<=350000)break;}
    if(data.length>350000)throw Error('الصورة كبيرة جداً');
    await rpc('dtf_industrial_attach_preview',{p_machine:id,p_run:key,p_jpeg:data});await readPreview(id,key);toast('تم إرفاق المعاينة');
   }catch(e){error=errMsg(e);}finally{img?.close();busy=false;}
 }
 async function loadSchedule(){try{schedule=await q(sb.from('dtf_industrial_maintenance').select('*').eq('machine_id',x.id).order('due_date').limit(100));}catch(e){error=errMsg(e);}}
 async function addSchedule(){busy=true;error='';try{await rpc('dtf_industrial_schedule',{p_machine:x.id,p_title:title,p_date:date});title='';await loadSchedule();}catch(e){error=errMsg(e);}finally{busy=false;}}
 async function done(task){if(!await liquidConfirm('تأكيد إنجاز هذه الصيانة؟'))return;busy=true;try{await rpc('dtf_industrial_maintenance_done',{p_id:task.id,p_note:''});await loadSchedule();}catch(e){error=errMsg(e);}finally{busy=false;}}
</script>
<div class="card" style="margin-top:12px">
 <div class="section-title">NEXUS X · Industrial Control</div>
 {#if manage}
 <label>العامل المسؤول: {x.operator_name||'غير معيّن'}</label>
 <div class="row wrap"><select bind:value={assigned}><option value={null}>بدون عامل</option>{#each choices as p}<option value={p.id}>{p.full_name}</option>{/each}</select>
 <button class="btn" disabled={busy||assigned===(x.assigned_operator_id||null)||x.live_error} on:click={assign}>حفظ التعيين</button></div>
 {/if}
 {#if lv.activeJob}
 <p class="small">الملف الجاري: <b>{lv.job_name||'—'}</b></p>
 {#if preview}<img src={'data:image/jpeg;base64,'+preview} alt="معاينة مرفقة من الإدارة" style="width:100%;max-height:240px;object-fit:contain" /><p class="muted tiny">معاينة مرفقة من الإدارة، وليست صورة مستخرجة آلياً من PRN.</p>{:else}<p class="muted small">لا توجد معاينة مرفقة للطبعة.</p>{/if}
 {#if ['admin','manager'].includes($me?.role) && run}<label>إرفاق صورة التصميم المطابق<input type="file" accept="image/*" disabled={busy} on:change={attach}/></label>{/if}
 {/if}
 <button class="btn quiet block" on:click={()=>{showSchedule=!showSchedule;if(showSchedule)loadSchedule()}}>{showSchedule?'إخفاء جدول الصيانة':'جدول الصيانة والتنظيف'}</button>
 {#if showSchedule}
 {#if ['admin','manager'].includes($me?.role)}<label>مهمة الصيانة</label><input bind:value={title} maxlength="120"/><label>التاريخ</label><input type="date" bind:value={date}/><button class="btn block" disabled={busy||!title.trim()||!date} on:click={addSchedule}>جدولة</button>{/if}
 {#each schedule as t (t.id)}<div class="row wrap" style="padding:8px 0"><b class="grow">{t.title}</b><span class="small">{t.due_date}</span>{#if t.done_at}<span class="chip c-green">مكتملة</span>{:else}<button class="btn quiet sm" disabled={busy} on:click={()=>done(t)}>تمت الصيانة</button>{/if}</div>{:else}<p class="muted small">لا توجد مهام مجدولة.</p>{/each}
 {/if}
 {#if error}<div class="notice bad small">{error}</div>{/if}
</div>
