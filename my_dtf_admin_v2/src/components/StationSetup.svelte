<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {onMount,createEventDispatcher} from 'svelte';
 import {stationStatus,pairStation,stationRoster,paired} from '../lib/nexusStation.js';
 import {rpc,errMsg} from '../lib/sb.js';
 import {board,loadBoard,toast} from '../lib/store.js';
 export let admin=false;
 // inline : affiché dans la page des machines, même si la barre est masquée sur ce PC.
 export let inline=false;
 const HIDE='station_setup_hidden';
 let hidden=false;try{hidden=localStorage.getItem(HIDE)==='1';}catch{/* stockage indisponible : la barre reste visible */}
 function setHidden(v){hidden=v;expanded=false;try{v?localStorage.setItem(HIDE,'1'):localStorage.removeItem(HIDE);}catch{/* idem */}if(v)toast('أُخفي الإعداد في هذا الحاسوب — تجده في صفحة الآلات ← الإعدادات');}
 const dispatch=createEventDispatcher();
 let status=null,roster=null,busy=false,error='',expanded=false,pick='',name='',checked=false;
 $: key=status?.printer?.key||'';
 $: linked=($board||[]).find(m=>m.active&&m.printexp_id===key);
 async function refresh(){try{status=await stationStatus();if(admin)await loadBoard();if(paired()){try{roster=await stationRoster();error='';}catch(e){roster=null;error=errMsg(e);}}checked=true;}catch(e){error=errMsg(e);checked=true;}}
 async function enable(){busy=true;try{await window.mydtfCollector.enable();await refresh();}catch(e){error=errMsg(e)}finally{busy=false}}
 async function activate(){if(!admin||busy||!status?.configured||!key)return;
  if(!linked&&!pick)return;
  if((roster||!linked)&&!await liquidConfirm('تأكيد ربط الحاسوب بالآلة '+(linked?.name||($board||[]).find(m=>m.id===pick)?.name||'')+'؟'))return;
  busy=true;error='';const first=!roster;
  try{if(!linked){const target=($board||[]).find(m=>m.id===pick);if(!target||target.printexp_id)throw Error('هذه الآلة لها قارئ آخر — تحقق من ربط PrintExp');await rpc('dtf_set_printexp_id',{p_machine:pick,p_key:key});await loadBoard();}
   await pairStation(name.trim()||status.collector||'PC');await refresh();if(!roster)throw Error('تم حفظ الاعتماد لكن تعذر التحقق؛ أعد الفحص');toast('تم اعتماد المحطة');expanded=false;if(first&&!inline)dispatch('ready');
  }catch(e){error=errMsg(e)}finally{busy=false}
 }
 onMount(()=>{refresh();});
</script>
{#if admin&&(inline||!hidden)}
 <section class="card setup" class:slim={!expanded} style="margin-bottom:12px">
  <div class="row between wrap"><div><b class="gold">NEXUS SMART MULTI-STATION X</b><p class="muted small">{roster?'✓ محطة معتمدة · '+roster.machine+' · '+(roster.workers?.filter(w=>w.has_pin).length||0)+' عمال جاهزون':checked?'هذا الحاسوب غير معتمد كمحطة طباعة':'جارٍ فحص الحاسوب…'}</p></div><div class="row wrap acts">{#if roster&&!inline}<button class="btn sm" disabled={busy} on:click={()=>dispatch('ready')}>اختيار عامل الطباعة / Switch</button>{/if}<button class="btn quiet sm" on:click={()=>{expanded=!expanded;if(expanded)refresh();}}>{expanded?'إغلاق':'إعداد'}</button>{#if inline}{#if hidden}<button class="btn quiet sm" on:click={()=>setHidden(false)}>إظهار في كل الصفحات</button>{/if}{:else}<button class="btn quiet sm" on:click={()=>setHidden(true)}>إخفاء في هذا الحاسوب</button>{/if}</div></div>
  {#if expanded}
   <p class="muted small">يُعتمد كل حاسوب مرة واحدة فقط. بعد ذلك تظهر جميع حسابات الطباعة تلقائياً.</p>
   <div class="tile"><b>{status?.configured?'قارئ مفعّل':'القراءة غير مفعّلة'}</b><span dir="ltr">{key||'—'}</span><span>{linked?.name||'لا توجد آلة مرتبطة بهذا المعرّف'}</span>{#if status?.stale}<span class="muted small">لا توجد قراءة حديثة؛ افتح برنامج الآلة وتأكد من الاتصال.</span>{/if}</div>
   {#if !status?.configured}<button class="btn sm" disabled={busy} on:click={enable}>تفعيل قارئ PrintExp</button>
   {:else if !linked}<label>الآلة غير المرتبطة بقارئ</label><select bind:value={pick}><option value="">اختر الآلة</option>{#each ($board||[]).filter(m=>m.active&&!m.printexp_id) as m}<option value={m.id}>{m.name}</option>{/each}</select><p class="muted small">إن كانت الآلة مرتبطة بمعرّف سابق، افتح لوحة PrintExp في صفحة الآلات للتحقق من الإعدادات. لا نغيّر الربط القائم تلقائياً.</p>{/if}
   {#if status?.configured&&(linked||pick)}{#if expanded}<input bind:value={name} placeholder={status?.collector||'اسم الحاسوب (اختياري)'}/>{/if}<button class="btn block" disabled={busy} on:click={activate}>{busy?'جارٍ التفعيل…':roster?'إعادة الاعتماد':'تفعيل SMART SWITCH واختيار العامل'}</button>{/if}
   <button class="btn quiet sm" disabled={busy} on:click={refresh}>إعادة الفحص</button>
  {/if}
  {#if error}<p class="notice red small">{error}</p>{/if}
 </section>
{:else if !admin}
 <div class="setup-center"><div class="card setup-login"><img src="/logo.png" width="76" height="76" alt=""/><h1>NEXUS</h1><b class="gold">SMART MULTI-STATION X</b><p class="notice warn">هذا الحاسوب غير معتمد بعد.</p><p>يُفعّل المدير المحطة مرة واحدة من حساب الإدارة. ثم تظهر كل حسابات الطباعة للدخول برمز PIN فقط.</p><div class="tile"><span>{status?.configured?'قارئ مفعّل':'القراءة غير مفعّلة'}</span><b dir="ltr">{key||'—'}</b></div><button class="btn block" on:click={()=>dispatch('admin')}>دخول الإدارة / تفعيل المحطة</button><button class="btn quiet block" on:click={refresh}>إعادة الفحص</button>{#if error}<p class="red small">{error}</p>{/if}<p class="muted tiny">يمكن أيضاً تسجيل الدخول بالطريقة السابقة للحسابات الأخرى.</p></div></div>
{/if}
<style>.setup.slim{padding:8px 14px}.setup.slim p{margin:0}.setup .acts{gap:6px}.setup.slim .btn{margin-top:0}.setup-center{min-height:100vh;display:grid;place-items:center;padding:20px}.setup-login{width:min(460px,100%);text-align:center;padding:28px}.setup-login img{border-radius:20px}.setup-login .btn,.setup .btn{margin-top:8px}.setup .tile,.setup-login .tile{display:flex;flex-direction:column;gap:5px;margin:8px 0}.setup input,.setup select{margin:8px 0}</style>