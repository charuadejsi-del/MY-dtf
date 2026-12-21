<script>
  import {purgeCancelledR2} from '../lib/r2Cancelled.js';
 // Alerte « Liquid » : le client demande l'arrêt d'une impression en cours.
 // Visible par l'imprimeur/designer de la commande et par admin/gérant (web et programme Windows).
 import {onMount} from 'svelte';
 import {createStopReadGate} from '../lib/stopReadGate.js';
 import {sessionWork,sameSessionWork} from '../lib/sessionWork.js';
 import {sb,rpc,errMsg} from '../lib/sb.js';
 import {me,ordersTick,liveTick,toast} from '../lib/store.js';
 import {beginFusion} from '../lib/liquidFusion.js';
 import {da} from '../lib/fmt.js';
 let list=[],snooze={},cur=null,stage='alert',meters='',ppm=0,busy=false,err='';
 $: mgr=['admin','manager'].includes($me?.role);
 const roles=['admin','manager','printer','designer'];
 const gate=createStopReadGate({
  read:async()=>{const {data,error}=await sb.rpc('dtf_stop_requests_mine');if(error)throw error;return data||[];},
  isCurrent:owner=>sameSessionWork(owner)&&$me?.id===owner.id&&$me?.role===owner.role,
  apply:(rows,owner)=>{list=rows.filter(o=>['admin','manager'].includes(owner.role)||o.printer_id===owner.id||o.designer_id===owner.id);}
 });
 function load(){const owner=sessionWork(roles);if(!owner||$me?.id!==owner.id||$me?.role!==owner.role)return;return gate.request(owner);}
 // ordersTick already includes liveTick. Keep realtime/focus and the 30s safety read.
 $: $ordersTick,$me,load();
 // Instantané : la notification « ⛔ » reçue en temps réel déclenche la lecture ; sinon toutes les 30 s.
 onMount(()=>{const t=setInterval(load,30000);const now=()=>load();window.addEventListener('dtf-stop-request',now);window.addEventListener('focus',now);return()=>{gate.close();clearInterval(t);window.removeEventListener('dtf-stop-request',now);window.removeEventListener('focus',now);};});
 $: visible=list.filter(o=>!(snooze[o.id]>Date.now()));
 $: if(!cur&&visible.length){cur=visible[0];stage=cur.status==='printing'?'alert':'bill';meters=cur.status==='printing'?'':'0';ppm=0;err='';if(cur.status!=='printing')loadPpm(cur);try{navigator.vibrate?.([120,60,120])}catch(_){}}
 $: if(cur&&!list.some(o=>o.id===cur.id))cur=null;
 async function loadPpm(o){try{const p=await rpc('dtf_order_cancel_preview',{p_order:o.id});if(cur?.id===o.id)ppm=+p.price_per_meter||0;}catch(_){}}
 async function stopped(){
  stage='bill';err='';
  try{const p=await rpc('dtf_order_cancel_preview',{p_order:cur.id});meters=String(Math.round((+p.meters||0)*100)/100);ppm=+p.price_per_meter||0;}catch(e){meters='0';err=errMsg(e);}
 }
 $: m=Math.max(0,+String(meters).replace(',','.')||0);
 $: fee=Math.round(m*ppm);
 async function decide(by){
  if(busy)return;busy=true;err='';
  const job=beginFusion('confirm',null,'إيقاف طباعة MD'+cur.code);
  try{
   const r=await rpc('dtf_order_stop_print',{p_order:cur.id,p_by:by,p_meters:m});
   job.finish();purgeCancelledR2({force:true});toast(by==='client'&&+r.fee>0?'أُلغيت — مستحق على الزبون '+da(+r.fee):'أُلغيت الطلبية — لا شيء على الزبون');
   list=list.filter(o=>o.id!==cur.id);cur=null;liveTick.update(x=>x+1);
  }catch(e){job.fail();err=errMsg(e);}finally{busy=false;}
 }
 function later(){snooze={...snooze,[cur.id]:Date.now()+120000};cur=null;}
</script>
{#if cur}
 <div class="sa-back" role="presentation">
  <div class="sa" role="alertdialog" aria-modal="true" aria-label="طلب إيقاف الطباعة" dir="rtl">
   <span class="sa-drop" aria-hidden="true"></span>
   <h3>{cur.status==='printing'?'⛔ الزبون يطلب إيقاف الطباعة':'⛔ الزبون يطلب إلغاء الطلبية'}</h3>
   {#if cur.status!=='printing'}<p class="sa-hint">{cur.status==='in_design'?'الطلبية في التصميم — لم تُطبع بعد':'الطلبية تنتظر الطباعة — لا تبدأ طباعتها'}</p>{/if}
   <p class="sa-code">MD{cur.code}</p>
   <p class="sa-reason">{cur.stop_request_reason||'—'}</p>
   {#if stage==='alert'}
    <p class="sa-hint">أوقف الآلة الآن، ثم أكّد هنا.</p>
    <div class="sa-row">
     <button class="sa-btn red" on:click={stopped}>✋ أوقفت الطباعة</button>
     <button class="sa-btn ghost" on:click={later}>لاحقاً</button>
    </div>
   {:else}
    <label class="sa-m">{cur.status==='printing'?'الأمتار المطبوعة (من قراءة الآلة — يمكنك تعديلها)':'الأمتار المطبوعة (لم تبدأ الطباعة)'}
     <input inputmode="decimal" bind:value={meters} disabled={busy}>
    </label>
    <div class="sa-col">
     <button class="sa-btn red" disabled={busy} on:click={()=>decide('client')}>المشكل من الزبون — مستحق {da(fee)}</button>
     <button class="sa-btn green" disabled={busy} on:click={()=>decide('workshop')}>المشكل من الورشة — 0 دج على الزبون</button>
    </div>
    <p class="sa-hint">تُلغى الطلبية نهائياً ويصل الزبون إشعار بالمبلغ.</p>
    {#if cur.status==='printing'}<button class="sa-btn ghost" style="margin-top:8px" disabled={busy} on:click={()=>stage='alert'}>رجوع</button>{:else}<button class="sa-btn ghost" style="margin-top:8px" disabled={busy} on:click={later}>لاحقاً</button>{/if}
   {/if}
   {#if err}<p class="sa-err">{err}</p>{/if}
  </div>
 </div>
{/if}
<style>
 .sa-back{position:fixed;inset:0;z-index:130;display:grid;place-items:center;padding:16px;background:#0a0204c0;animation:sa-fade .2s ease both}
 @supports(backdrop-filter:blur(6px)){.sa-back{backdrop-filter:blur(6px)}}
 .sa{width:min(440px,100%);padding:22px 18px 16px;border-radius:28px;border:1px solid #F05A5A88;background:linear-gradient(150deg,#3a1d22f5,#0e0708f5);box-shadow:0 18px 50px #000b,0 0 32px #F05A5A33,inset 0 1px 0 #ffffff20;color:#fdeeee;text-align:center;animation:sa-pop .45s cubic-bezier(.18,.82,.25,1.12) both}
 .sa h3{margin:6px 0 4px;font-size:18px}
 .sa-code{margin:0;font-weight:800;font-size:22px;letter-spacing:.5px;direction:ltr}
 .sa-reason{margin:8px 0;padding:10px;border-radius:14px;background:#00000040;font-size:14px;line-height:1.6}
 .sa-hint{font-size:12.5px;color:#e5b7bb;margin:8px 0 0}
 .sa-drop{display:block;width:46px;height:46px;margin:0 auto;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:radial-gradient(circle at 35% 30%,#ffb7bd,#d8495a 55%,#6e2632);box-shadow:0 0 22px #F05A5A80;animation:sa-pulse 1.1s ease-in-out infinite}
 .sa-row{display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-top:12px}
 .sa-col{display:grid;gap:8px;margin-top:10px}
 .sa-btn{min-height:48px;border-radius:999px;font-weight:700;color:#fff;border:1px solid #ffffff30;cursor:pointer;animation:sa-blob .5s cubic-bezier(.2,.75,.22,1.1) both}
 .sa-btn:disabled{opacity:.55;cursor:default}
 .sa-btn.red{background:radial-gradient(ellipse at 50% 0%,#ffb0b840,transparent 70%),linear-gradient(145deg,#a3343f,#5b1f27);border-color:#F05A5A99}
 .sa-btn.green{background:radial-gradient(ellipse at 45% 0%,#A8E2BF44,transparent 70%),linear-gradient(145deg,#276540,#163f29);border-color:#5CC98A99}
 .sa-btn.ghost{background:#ffffff14;color:#f3d6d8}
 .sa-m{display:grid;gap:6px;text-align:right;font-size:13px;margin-top:10px}
 .sa-m input{min-height:44px;border-radius:14px;border:1px solid #F05A5A66;background:#00000050;color:#fff;font-size:18px;text-align:center;direction:ltr}
 .sa-err{color:#ffb4b4;font-size:13px;margin:8px 0 0}
 @keyframes sa-fade{from{opacity:0}to{opacity:1}}
 @keyframes sa-pop{0%{opacity:0;transform:translateY(14px) scale(.88)}100%{opacity:1;transform:none}}
 @keyframes sa-pulse{0%,100%{transform:scale(1);box-shadow:0 0 14px #F05A5A70}50%{transform:scale(1.08);box-shadow:0 0 30px #F05A5Aa0}}
 @keyframes sa-blob{0%{border-radius:50% 50% 40% 40%;transform:scaleX(1.1)}100%{border-radius:999px;transform:none}}
 @media(prefers-reduced-motion:reduce){.sa-back,.sa,.sa-drop,.sa-btn{animation:none!important}}
</style>
