<script>
 import {onMount,createEventDispatcher} from 'svelte';
 import {stationRoster,stationLogin} from '../lib/nexusStation.js';
 import {errMsg} from '../lib/sb.js';
 import PinPad from './PinPad.svelte';
 const dispatch=createEventDispatcher();
 let data=null,worker=null,error='',busy=false,pad,alive=true,loading=false,progress='',failures=0,nextAt=0;
 async function load(force=false){if(loading)return;loading=true;try{const next=await stationRoster({force});failures=0;nextAt=Date.now()+60000;if(alive){data=next;if(!worker)error='';}}catch(e){failures=Math.min(4,failures+1);nextAt=Date.now()+Math.min(120000,15000*2**failures);if(alive)error=errMsg(e)}finally{loading=false}}
 async function login(e){if(busy||!worker)return;busy=true;error='';try{const result=await stationLogin(worker.id,e.detail,s=>progress=s);dispatch('login',result);}catch(e){error=errMsg(e);pad?.reset(error)}finally{busy=false}}
 onMount(()=>{load();const t=setInterval(()=>{if(!document.hidden&&!worker&&!busy&&Date.now()>=nextAt)load()},15000);return()=>{alive=false;clearInterval(t)}});
</script>
<div class="center-switch">
 <div class="card switch-card">
  <div class="switch-head"><img src="/logo.png" alt="" width="70" height="70"/><h1>NEXUS</h1><div class="gold">SMART MULTI-STATION X</div><p class="muted">{data?.machine||'محطة الطباعة'}</p></div>
  {#if worker}
   {#key worker.id}<PinPad bind:this={pad} title={worker.name} subtitle="أدخل رمزك الشخصي من 4 إلى 6 أرقام" initial={worker.name?.[0]} disabled={busy} on:submit={login}/>{/key}
   {#if busy}<p class="muted small">{progress||'جارٍ التحقق…'}</p>{/if}
   <button class="btn quiet block" disabled={busy} on:click={()=>{worker=null;error='';}}>اختيار عامل آخر</button>
  {:else}
   <h3>اختر حسابك</h3><p class="muted small">جميع عمال الطباعة · لا حاجة للبريد الإلكتروني</p>
   <div class="worker-grid">{#each data?.workers||[] as w (w.id)}<button class="worker" disabled={!w.has_pin||busy} on:click={()=>{worker=w;error='';}}><span class="worker-avatar">{w.name?.[0]||'?'}</span><b>{w.name}</b><span class="small muted">{w.has_pin?'Opérateur · PIN':'يحتاج تهيئة PIN من المدير'}</span><span class="tiny muted">{w.machine_count||0} آلات مسندة</span>{#if data?.operator_id===w.id}<span class="green small">مسؤول عن هذه الآلة</span>{/if}</button>{:else}<p class="muted">{loading?'جارٍ تحميل العمال…':'لا توجد حسابات متاحة'}</p>{/each}</div>
   <button class="btn quiet block" disabled={loading} on:click={()=>load(true)}>تحديث قائمة العمال</button>
   <button class="btn quiet block" on:click={()=>dispatch('admin')}>دخول الإدارة / إعداد الحساب</button>
  {/if}
  {#if error}<p class="notice red small" role="alert">{error}</p>{/if}
 </div>
</div>
<style>
.center-switch{min-height:100vh;display:grid;place-items:center;padding:20px}.switch-card{width:min(680px,100%);padding:24px}.switch-head{text-align:center;margin-bottom:20px}.switch-head img{border-radius:18px}.worker-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:16px 0}.worker{border:1px solid var(--line);background:var(--card2);border-radius:16px;display:flex;align-items:center;flex-direction:column;gap:8px;padding:18px 8px;color:inherit;overflow-wrap:anywhere}.worker:disabled{opacity:.55}.worker-avatar{display:grid;place-items:center;width:54px;height:54px;border:1px solid var(--line);border-radius:50%;color:var(--gold);font-size:23px;font-weight:700}.switch-card .btn{margin-top:8px}
</style>
