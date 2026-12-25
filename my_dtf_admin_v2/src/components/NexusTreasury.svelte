<script>
 import {treasuryTick} from '../lib/operationSync.js';
 import {moneyCents,confirmAction} from '../lib/smartInput.js';
 import {rpc,viewRpc,errMsg} from '../lib/sb.js';
 import {toast,ordersTick} from '../lib/store.js';
 import {da,dateKey} from '../lib/nexusPayroll.js';
 import Icon from './Icon.svelte';
 import {openSmartDrawer} from '../lib/smartDrawer.js';
 import {labels,kinds,cats,drawerFor} from '../lib/treasuryDesk.js';
 import {printReceipt} from '../lib/treasuryReceipt.js';
 const cents=moneyCents;
 const valid=(v,zero=false)=>Number.isSafeInteger(cents(v))&&cents(v)>=(zero?0:1);
 let data=null,error='',busy=false,loading=false,seq=0,request=null,pending={count:0,items:[]},allocation={},periodFrom=dateKey().slice(0,7)+'-01',periodTo=dateKey(),periodReport=null,periodBusy=false,periodError='',reverseReason={};
 let openR='',open1='',open2='',actual='',why='',keep='500',one='',two='',kind='expense',source='reception',destination='vault1',amount='',reason='',category='other',limit='',lastReceipt=null;
 let adjustCode='',adjustActual='',adjustReason='',adjustExpected=null;
 $: adjustedAccount=accounts.find(a=>a.code===adjustCode);
 $: adjustValid=admin&&adjustedAccount&&Number.isSafeInteger(adjustExpected)&&Number(adjustedAccount.balance)===adjustExpected&&valid(adjustActual,true)&&cents(adjustActual)!==adjustExpected&&adjustReason.trim().length>=3;
 function chooseAdjustment(a){adjustCode=a.code;adjustExpected=Number(a.balance);adjustActual=String(adjustExpected/100);adjustReason='';error='';}
 function cancelAdjustment(){adjustCode='';adjustActual='';adjustReason='';adjustExpected=null;}
 async function adjustBalance(){if(busy||!adjustValid)return;const args={p_account:adjustCode,p_expected:adjustExpected,p_actual:cents(adjustActual),p_reason:adjustReason.trim()};if(!await confirmAction('تأكيد تصحيح '+labels[adjustCode]+' من '+da(args.p_expected)+' إلى '+da(args.p_actual)+' حسب الجرد الفعلي؟ سيحفظ الفرق في سجل الخزينة دون حذف أي حركة.'))return;if(await run('dtf_treasury_adjust_balance',args,'move'))cancelAdjustment();}
 let countMode=false,notes=Object.fromEntries([2000,1000,500,200,100,50,20,10,5,2,1].map(x=>[x,0]));
 $: counted=Object.entries(notes).reduce((s,[v,n])=>s+Number(v)*(String(n??'').match(/^\d+$/)?Number(n):0),0);
 $: admin=data?.role==='admin';
 $: accounts=data?.accounts||[];
 $: drawer=accounts.find(a=>a.code==='reception')?.balance??0;
 $: session=data?.session;
 $: visibleAccounts=accounts;
 $: total=visibleAccounts.reduce((n,a)=>n+Number(a.balance),0);
 $: splitOk=[keep,one,two,actual].every(v=>valid(v,true))&&cents(keep)+cents(one)+cents(two)===cents(actual);
 $: moveSource=kind==='deposit'?null:source;
 $: moveDestination=kind==='deposit'||kind==='transfer'?destination:null;
 $: load($treasuryTick);
 async function load(tick){const id=++seq;loading=true;try{const [d,p]=await Promise.all([viewRpc('dtf_treasury_report'),viewRpc('dtf_treasury_pending')]);if(id===seq){data=d;pending=p;error='';}}catch(e){if(id===seq){error=errMsg(e);}}finally{if(id===seq)loading=false;}}
 async function run(fn,args,receiptKind,withId=true){if(busy)return;if(Object.values(args).some(v=>typeof v==='number'&&!Number.isFinite(v))){error='تحقق من الأرقام المدخلة';return false;}const key=JSON.stringify([fn,args]);if(withId&&(!request||request.key!==key))request={key,id:crypto.randomUUID()};busy=true;error='';try{const requestId=withId?request.id:null;const result=await rpc(fn,withId?{...args,p_request:requestId}:args);request=null;
 const opens=drawerFor(fn,args,result);if(opens)await openSmartDrawer(opens,requestId);
 if(receiptKind)lastReceipt={type:receiptKind,result};toast('تم تسجيل العملية');await load();return true;}catch(e){error=errMsg(e);return false;}finally{busy=false;}}
 async function init(){if(![openR,open1,open2].every(v=>valid(v,true))||!await confirmAction('تأكيد الأرصدة التي جردتها فعلياً؟ لا تُحتسب الأرصدة القديمة مرة أخرى.'))return;run('dtf_treasury_initialize',{p_reception:cents(openR),p_vault1:cents(open1),p_vault2:cents(open2)},null);}
 async function openDrawer(){if(!valid(actual,true)||!await confirmAction('تأكيد المبلغ الموجود فعلياً في الكونتوار؟'))return;if(await run('dtf_treasury_open',{p_actual:cents(actual),p_reason:why},'open')){actual='';why='';}}
 async function closeDrawer(){if(!session||!splitOk||(cents(actual)!==drawer&&!why.trim())||!await confirmAction('تأكيد إغلاق الكونتوار وتوزيع الأموال بين الخزنات؟'))return;if(await run('dtf_treasury_close',{p_session:session.id,p_actual:cents(actual),p_keep:cents(keep),p_vault1:cents(one),p_vault2:cents(two),p_reason:why},'close')){actual='';why='';one='';two='';}}
 async function move(){if(!valid(amount)||!reason.trim()||moveSource===moveDestination||!await confirmAction('تأكيد حركة مالية فعلية بقيمة '+da(cents(amount))+'؟'))return;if(await run('dtf_treasury_move',{p_kind:kind,p_source:moveSource,p_destination:moveDestination,p_amount:cents(amount),p_reason:reason,p_category:kind==='expense'?category:null},'move')){amount='';reason='';}}
 async function resolve(s,method){const key=s.kind+':'+s.source_id;const account=method==='cash'?allocation[key]:null;if(method==='cash'&&!account){error='اختر مصدر أو وجهة المال';return;}if(!await confirmAction('تأكيد تسوية '+da(s.amount)+'؟'))return;await run('dtf_treasury_resolve',{p_kind:s.kind,p_source_id:s.source_id,p_method:method,p_account:account},null);}
 async function loadPeriod(before=null){if(periodBusy)return;periodBusy=true;periodError='';try{const result=await rpc('dtf_treasury_period',{p_from:periodFrom,p_to:periodTo,p_before:before});periodReport=before&&periodReport?{...result,movements:[...periodReport.movements,...result.movements]}:result;}catch(e){periodError=errMsg(e);}finally{periodBusy=false;}}
 async function reverse(m){const why=reverseReason[m.id]?.trim();if(!why||!await confirmAction('تأكيد حركة تصحيح معاكسة للمبلغ؟ لا تحذف العملية الأصلية.'))return;if(await run('dtf_treasury_reverse',{p_entry:m.id,p_reason:why},'move')){reverseReason={...reverseReason,[m.id]:''};await loadPeriod();}}
 function exportPeriod(){if(!periodReport)return;const cell=v=>'"'+String(v??'').replaceAll('"','""').replace(/^[=+@-]/,"'&")+'"';const rows=[['الرقم','التاريخ','المسؤول','النوع','المصدر','الوجهة','المبلغ دج','السبب'],...periodReport.movements.map(m=>[m.seq,m.at,m.actor_name,kinds[m.kind]||m.kind,labels[m.source]||'',labels[m.destination]||'',m.amount/100,m.reason])];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(';')).join('\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='treasury-'+periodReport.from+'-'+periodReport.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 let filter='all';
 const mkind=m=>m.source&&m.destination?'move':m.destination?'in':'out';
 const gl={in:'↓',out:'↑',move:'⇄'};
 const vcol={reception:['#6FE3A0','#1E7A47','rgba(111,227,160,.20)','linear-gradient(160deg,rgba(47,164,99,.26),rgba(255,255,255,.02))'],vault1:['#F2D49B','#A47A2C','rgba(228,197,139,.20)','linear-gradient(160deg,rgba(228,197,139,.22),rgba(255,255,255,.02))'],vault2:['#8DB8FF','#2F5FB3','rgba(91,157,249,.20)','linear-gradient(160deg,rgba(91,157,249,.20),rgba(255,255,255,.02))']};
 const vc=code=>vcol[code]||vcol.vault2;
 const cv=v=>{const c=cents(v);return Number.isSafeInteger(c)?c:0;};
 const pct=(n,t)=>t>0?Math.max(0,Math.min(100,n/t*100)):0;
 const stepNote=(d,k)=>{notes[d]=Math.max(0,(Number(notes[d])||0)+k);notes=notes;};
 const bump=k=>{kind=k;source='reception';destination=k==='deposit'?'reception':'vault1';};
 $: movements=(data?.movements||[]).map(m=>({...m,c:mkind(m)}));
 $: shown=movements.filter(m=>filter==='all'||m.c===filter);
 $: counts={all:movements.length,in:movements.filter(m=>m.c==='in').length,out:movements.filter(m=>m.c==='out').length,move:movements.filter(m=>m.c==='move').length};
 $: actualC=valid(actual,true)?cents(actual):0;
 $: diffC=actualC-drawer;
 $: hasDiff=valid(actual,true)&&diffC!==0;
 $: splitTotal=Math.max(actualC,1);
 $: restC=actualC-(cv(keep)+cv(one)+cv(two));
 $: needWhy=hasDiff;
 $: warnClosed=!session&&[moveSource,moveDestination].includes('reception');
 $: moveOk=!busy&&valid(amount)&&reason.trim()&&moveSource!==moveDestination&&!warnClosed;
 $: drawerOk=session?(!busy&&splitOk&&(!hasDiff||why.trim())):(!busy&&valid(actual,true)&&(admin||!hasDiff)&&(!(admin&&hasDiff)||why.trim()));
</script>
<section dir="rtl" class="tr">
 <header class="gl tr-head">
  <span class="tr-logo"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg></span>
  <div class="tr-ttl"><h2>الخزينة <small>NEXUS TREASURY X</small></h2><p>مركز القيادة المالية · كل دينار مسجّل، ولا حركة تُحذف</p></div>
  {#if data?.configured}<span class="tr-pill" class:on={!!session}><i></i>{session?'الكونتوار مفتوح':'الكونتوار مغلق'}</span>{/if}
  <button class="gh tr-ref" disabled={loading||busy} on:click={()=>load()}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>تحديث</button>
 </header>
 {#if error}<div class="tr-note red" role="alert">{error}</div>{/if}
 {#if loading&&!data}<p class="tr-muted">جارٍ قراءة الحسابات...</p>{/if}

 {#if data&&!data.configured}
 <div class="gl tr-box">
  <div class="tr-note">الجرد الافتتاحي يبدأ سجلاً جديداً للخزنات الثلاث. راجع وأغلق السجل القديم أولاً؛ الأرصدة التاريخية لا تُنقل تلقائياً.</div>
  {#if admin}
  <div class="tr-3">{#each [['الكونتوار',openR],['الخزنة الأولى',open1],['الخزنة الثانية',open2]] as item,i}<div><label class="lb">{item[0]} (دج)</label><input class="fd" type="text" inputmode="decimal" dir="ltr" autocomplete="off" value={item[1]} on:input={e=>{if(i===0)openR=e.currentTarget.value;else if(i===1)open1=e.currentTarget.value;else open2=e.currentTarget.value}}/></div>{/each}</div>
  <button class="go big" disabled={busy||![openR,open1,open2].every(v=>valid(v,true))} on:click={init}>تأكيد الجرد الافتتاحي</button>
  {:else}<p>اطلب من المدير تهيئة الخزنات.</p>{/if}
 </div>
 {:else if data?.configured}

 <div class="tr-hero">
  <div class="gl tr-total">
   <i class="tr-orb"></i>
   <div class="tr-tl"><span>{admin?'إجمالي السيولة النقدية المسجّلة':'رصيد الكونتوار المسجّل'}</span><b class="n">{da(total)}</b><em>موزّعة على {visibleAccounts.length} خزنات</em></div>
   <div class="tr-dist"><div class="tr-bar">{#each visibleAccounts as a}<div style="width:{pct(Number(a.balance),Math.max(total,1))}%;background:linear-gradient(180deg,{vc(a.code)[0]},{vc(a.code)[1]})"></div>{/each}</div>
   <div class="tr-leg">{#each visibleAccounts as a}<span><i style="background:{vc(a.code)[0]}"></i>{a.label} <b class="n">{Math.round(pct(Number(a.balance),Math.max(total,1)))}%</b></span>{/each}</div></div>
  </div>
  <div class="tr-vaults">
   {#each visibleAccounts as a (a.code)}
   <div class="gl tr-v" class:sel={adjustCode===a.code} style="background:{vc(a.code)[3]}">
    <i class="tr-glow" style="background:radial-gradient(circle,{vc(a.code)[2]},transparent 70%)"></i>
    <div class="tr-vh">
     <span class="tr-ic" style="background:linear-gradient(160deg,{vc(a.code)[0]},{vc(a.code)[1]})">{#if a.code==='reception'}<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h12v4M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2zM16 14h.01"/></svg>{:else}<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2"/></svg>{/if}</span>
     <div class="tr-vn"><b dir="ltr">{labels[a.code]||a.label}</b><small>{a.label}</small></div>
     <span class="tr-tag" class:on={a.code==='reception'&&!!session}>{a.code==='reception'?(session?'مفتوح':'مغلق'):'مقفل'}</span>
    </div>
    <div class="tr-vb"><b class="n">{da(a.balance)}</b></div>
    <div class="tr-vs"><div class="tr-mini"><div style="width:{pct(Number(a.balance),Math.max(total,1))}%;min-width:4px;background:linear-gradient(90deg,{vc(a.code)[1]},{vc(a.code)[0]})"></div></div><small>{Math.round(pct(Number(a.balance),Math.max(total,1)))}% من الإجمالي</small></div>
    {#if admin}<div class="tr-vf"><button class="gh sm" class:act={adjustCode===a.code} style={adjustCode===a.code?'background:'+vc(a.code)[0]+';color:#08130C':''} disabled={busy||loading} on:click={()=>chooseAdjustment(a)}>تصحيح الرصيد</button></div>{/if}
   </div>
   {/each}
  </div>
 </div>

 {#if admin&&adjustedAccount}
 <div class="gl tr-adj">
  <div class="tr-adj1"><small>جرد وتصحيح الرصيد</small><h3 dir="ltr">{adjustedAccount.label}</h3><p>للجرد الحقيقي فقط، حتى عندما يكون الكونتوار مغلقاً. يسجَّل الفرق في سجل الخزينة وليس كمصروف شراء، ولا يحذف أي عملية قديمة.</p><p>الرصيد المسجّل: <b class="n">{da(adjustExpected)}</b></p></div>
  <div class="tr-adj2"><label class="lb">المبلغ الفعلي الموجود (دج)</label><input class="fd xl" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={adjustActual} disabled={busy}/>
   {#if valid(adjustActual,true)}<div class="tr-diff" class:pos={cents(adjustActual)-adjustExpected>0} class:neg={cents(adjustActual)-adjustExpected<0}><span>فرق الجرد</span><b class="n">{da(cents(adjustActual)-adjustExpected)}</b></div>{/if}</div>
  <div class="tr-adj3"><label class="lb">سبب التصحيح (إجباري)</label><input class="fd" maxlength="450" bind:value={adjustReason} disabled={busy}/>
   {#if Number(adjustedAccount.balance)!==adjustExpected}<p class="tr-note red">تغير الرصيد. أعد اختيار الخزنة قبل التصحيح.</p>{/if}
   <div class="tr-act"><button class="go big" disabled={busy||!adjustValid} on:click={adjustBalance}>تأكيد تصحيح الرصيد</button><button class="gh big" disabled={busy} on:click={cancelAdjustment}>إلغاء</button></div></div>
 </div>
 {/if}

 {#if lastReceipt}<div class="gl tr-box"><h3>تم حفظ العملية</h3><p class="tr-muted">الطباعة اختيارية ولا تُعيد تسجيل الحركة.</p><div class="tr-act"><button class="gh big" on:click={()=>printReceipt(lastReceipt.type,lastReceipt.result)}>طباعة الوصل / PDF</button><button class="go big" on:click={()=>lastReceipt=null}>إنهاء دون طباعة</button></div></div>{/if}

 <div class="tr-row">
  <div class="gl tr-box tr-grow">
   <div class="tr-ph"><span class="tr-pi g"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M7 20h10M12 16v4M7 9h4"/></svg></span><div><h3>{session?'إغلاق الكونتوار':'فتح الكونتوار'}</h3><p>{session?'جلسة '+session.day:'لا توجد جلسة مفتوحة'} · المتوقع <b class="n">{da(drawer)}</b></p></div></div>
   <div class="tr-2"><div><label class="lb">الجرد الفعلي (دج)</label><input class="fd xl" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={actual}/></div>
   <div class="tr-diff tall" class:pos={valid(actual,true)&&diffC===0} class:neg={hasDiff}><span>فرق الجرد</span><b class="n">{valid(actual,true)?da(diffC):'—'}</b></div></div>
   <button class="gh wide" on:click={()=>countMode=!countMode}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/></svg>{countMode?'إخفاء عدّ الأوراق':'عدّ الأوراق والقطع النقدية'}</button>
   {#if countMode}
   <div class="tr-count">
    <div class="tr-notes">{#each Object.keys(notes).map(Number).sort((a,b)=>b-a) as d}<div class="tr-nt" class:on={Number(notes[d])>0}><b class="n">{d} <small>دج</small></b><div><button class="stp" aria-label="إنقاص" on:click={()=>stepNote(d,-1)}>−</button><input class="tx-n n" type="text" inputmode="numeric" dir="ltr" autocomplete="off" bind:value={notes[d]}/><button class="stp p" aria-label="زيادة" on:click={()=>stepNote(d,1)}>+</button></div><small class="n">{Number(notes[d])>0&&String(notes[d]).match(/^\d+$/)?'= '+d*Number(notes[d]):' '}</small></div>{/each}</div>
    <div class="tr-cs"><span>المجموع المعدود <b class="n">{da(counted*100)}</b></span><button class="go" on:click={()=>actual=String(counted)}>اعتماد الجرد</button></div>
   </div>
   {/if}
   <div><label class="lb">{session&&hasDiff?'سبب فرق الجرد (إجباري)':'سبب الفرق إن وجد'}</label><input class="fd" bind:value={why} maxlength="500" placeholder="اكتب السبب إن وُجد فرق"/></div>
   {#if !admin&&!session&&hasDiff}<p class="tr-note">الفرق عن الرصيد المسجل يحتاج موافقة المدير.</p>{/if}
   {#if session}
   <div class="tr-split">
    <div class="tr-sh"><b>توزيع المال عند الإغلاق</b><div class="tr-act"><button class="gh sm" disabled={!valid(actual,true)||!valid(keep,true)||cents(actual)<cents(keep)} on:click={()=>{one=String((cents(actual)-cents(keep))/100);two='0'}}>الكل إلى الخزنة 01</button><button class="gh sm" disabled={!valid(actual,true)||!valid(keep,true)||cents(actual)<cents(keep)} on:click={()=>{two=String((cents(actual)-cents(keep))/100);one='0'}}>الكل إلى الخزنة 02</button></div></div>
    <div class="tr-bar thick"><div style="width:{pct(cv(keep),splitTotal)}%;background:linear-gradient(180deg,#6FE3A0,#1E7A47)"></div><div style="width:{pct(cv(one),splitTotal)}%;background:linear-gradient(180deg,#F2D49B,#A47A2C)"></div><div style="width:{pct(cv(two),splitTotal)}%;background:linear-gradient(180deg,#8DB8FF,#2F5FB3)"></div></div>
    <div class="tr-3"><div><label class="lb"><i style="background:#6FE3A0"></i>يبقى للغد (دج)</label><input class="fd" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={keep}/></div><div><label class="lb"><i style="background:#F2D49B"></i>إلى Coffre 01</label><input class="fd" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={one}/></div><div><label class="lb"><i style="background:#8DB8FF"></i>إلى Coffre 02</label><input class="fd" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={two}/></div></div>
    <div class="tr-sm" class:ok={splitOk}>{#if splitOk}✓ مجموع المتبقي والتحويلات يطابق الجرد الفعلي{:else if restC>0}بقي {da(restC)} بلا وجهة — وزّعها لتطابق الجرد{:else}زاد التوزيع {da(-restC)} عن الجرد الفعلي{/if}</div>
   </div>
   {#if pending.count>0}<p class="tr-note blue">هناك {pending.count} تسويات معلقة؛ ستبقى للمتابعة بعد الإغلاق.</p>{/if}
   {#if splitOk&&hasDiff&&!why.trim()}<p class="tr-note">اكتب سبب فرق الجرد لإتمام الإغلاق دون انتظار الموافقة.</p>{/if}
   <button class="go big xl" disabled={!drawerOk} on:click={closeDrawer}>تأكيد الإغلاق والتحويل</button>
   {:else}
   <p class="tr-muted">أدخل مبلغ الجرد الموجود فعلياً لفتح الكونتوار. إذا كان مختلفاً عن الرصيد المسجل، يلزم سبب وموافقة المدير.</p>
   <button class="go big xl" disabled={busy||!valid(actual,true)||(!admin&&cents(actual)!==drawer)||(admin&&cents(actual)!==drawer&&!why.trim())} on:click={openDrawer}>فتح الكونتوار</button>
   {/if}
  </div>

  <div class="gl tr-box tr-grow">
   <div class="tr-ph"><span class="tr-pi y"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg></span><div><h3>حركة مالية جديدة <small>SMART EXPENSES</small></h3><p>اختر نوع الحركة ثم الخزنة، والباقي يتبع</p></div></div>
   {#if admin}<div><label class="lb">نوع الحركة</label><div class="tr-kinds">{#each [['expense','مصروف','↑'],['withdrawal','سحب','⇡'],['deposit','إيداع','↓'],['transfer','تحويل','⇄']] as k}<button class="tr-k" class:on={kind===k[0]} on:click={()=>bump(k[0])}><span>{k[2]}</span>{k[1]}</button>{/each}</div></div>{/if}
   {#if kind!=='deposit'}<div><label class="lb">مصدر المال</label><div class="tr-chips">{#each visibleAccounts as a}<button class="chip" class:on={source===a.code} on:click={()=>source=a.code}><span dir="ltr">{labels[a.code]||a.label}</span> <small class="n">{da(a.balance)}</small></button>{/each}</div></div>{/if}
   {#if admin&&(kind==='deposit'||kind==='transfer')}<div><label class="lb">وجهة المال</label><div class="tr-chips">{#each accounts as a}<button class="chip" class:on={destination===a.code} on:click={()=>destination=a.code}><span dir="ltr">{labels[a.code]||a.label}</span> <small class="n">{da(a.balance)}</small></button>{/each}</div></div>{/if}
   {#if kind==='expense'}<div><label class="lb">فئة المصروف</label><div class="tr-chips">{#each Object.entries(cats) as [k,v]}<button class="chip sm" class:on={category===k} on:click={()=>category=k}>{v}</button>{/each}</div></div>{/if}
   <div><label class="lb">ماذا اشتريت أو سبب الحركة؟ (إجباري)</label><input class="fd" bind:value={reason} maxlength="500" placeholder="مثال: شراء أكياس تغليف"/></div>
   <div><label class="lb">المبلغ (دج)</label><input class="fd amt" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={amount} placeholder="0"/></div>
   {#if valid(amount)}<div class="tr-sum"><span>الملخص</span><b>{kinds[kind]}</b><em dir="ltr">{moveSource?labels[moveSource]:'—'} → {moveDestination?labels[moveDestination]:'—'}</em><b class="n">{da(cents(amount))}</b></div>{/if}
   {#if warnClosed}<p class="tr-note"><b>!</b> افتح الكونتوار أولاً لتسجيل حركة نقدية من أو إلى صندوق الاستقبال. لتصحيح الجرد دون فتحه، يستعمل المدير زر «تصحيح الرصيد» أعلاه.</p>{/if}
   <button class="go big xl" disabled={!moveOk} on:click={move}>حفظ الحركة</button>
  </div>
 </div>

 <div class="tr-row top">
  <div class="gl tr-box tr-grow2">
   <div class="tr-jh"><div><h3>السجل المالي <small>JOURNAL FINANCIER</small></h3><p>آخر 200 حركة · لا يُحذف شيء، التصحيح يكون بحركة معاكسة</p></div>
   <div class="tr-chips">{#each [['all','الكل'],['in','دخول'],['out','خروج'],['move','تحويلات']] as f}<button class="chip sm" class:on={filter===f[0]} on:click={()=>filter=f[0]}>{f[1]} <small class="n">{counts[f[0]]}</small></button>{/each}</div></div>
   <div class="tr-list">{#each shown as m (m.id)}
    <div class="tr-m {m.c}"><span class="tr-mi">{gl[m.c]}</span>
     <div class="tr-mb"><div><b>{kinds[m.kind]||m.kind}</b><em dir="ltr">{labels[m.source]||'—'} → {labels[m.destination]||'—'}</em></div><p>{m.reason}</p><small class="n">{new Date(m.at).toLocaleString('fr-DZ',{timeZone:'Africa/Algiers'})}</small></div>
     <div class="tr-ma"><b class="n">{m.c==='out'?'−':m.c==='in'?'+':''}{da(m.amount)}</b><button class="gh sm" on:click={()=>printReceipt('move',m)}>وصل</button></div></div>
   {:else}<p class="tr-muted">لا توجد حركات بعد.</p>{/each}</div>
  </div>

  <div class="tr-side">
   {#if pending.count>0}<div class="gl tr-box"><h3>التسويات المعلقة ({pending.count})</h3><p class="tr-note small">يمكن الإغلاق الآن وتسوية هذه العمليات لاحقاً. راجع فرق الجرد السابق قبل تسجيل أي حركة نقدية لتجنب احتسابها مرتين.</p>{#if admin}{#each pending.items as s (s.kind+':'+s.source_id)}<div class="tr-pd"><div><b>{s.kind==='courier'?'استلام من موزع':s.kind==='supplier_purchase'?'شراء من مورد':'تسديد مورد'} #{s.source_id}</b><p>{da(s.amount)} · {s.note||''}</p></div><select class="fd" aria-label="مصدر أو وجهة النقد" bind:value={allocation[s.kind+':'+s.source_id]}><option value="">اختر الخزنة</option>{#each accounts as a}<option value={a.code}>{a.label}</option>{/each}</select><div class="tr-act"><button class="go sm" disabled={busy} on:click={()=>resolve(s,'cash')}>نقدي</button><button class="gh sm" disabled={busy} on:click={()=>resolve(s,'transfer')}>تحويل</button><button class="gh sm" disabled={busy} on:click={()=>resolve(s,'other')}>أخرى</button></div></div>{/each}{:else}<p class="tr-muted">ستبقى هذه العمليات ظاهرة للمدير للمتابعة بعد الإغلاق.</p>{/if}</div>{/if}

   {#if admin}
   <div class="gl tr-box"><h3>تقارير الخزينة حسب الفترة</h3>
    <div class="tr-2e"><div><label class="lb">من</label><input class="fd sm" type="date" bind:value={periodFrom} max={dateKey()}/></div><div><label class="lb">إلى</label><input class="fd sm" type="date" bind:value={periodTo} max={dateKey()}/></div></div>
    <button class="go big" disabled={periodBusy||!periodFrom||!periodTo||periodFrom>periodTo} on:click={()=>loadPeriod()}>عرض التقرير</button>
    {#if periodError}<p class="tr-note red">{periodError}</p>{/if}
    {#if periodReport}
    <div class="tr-2e">{#each [['دخول النقد',periodReport.income,'g'],['خروج النقد',periodReport.outflow,'r'],['التحويلات الداخلية',periodReport.transfers,'y'],['المصاريف المباشرة الصافية',periodReport.directExpense,'b']] as t}<div class="tr-k4 {t[2]}"><small>{t[0]}</small><b class="n">{da(t[1])}</b></div>{/each}</div>
    <p class="tr-muted">الفترة {periodReport.from} — {periodReport.to}. التحويلات الداخلية ليست أرباحاً أو مصاريف. التصدير يشمل الحركات المحملة.</p>
    <button class="gh big" on:click={exportPeriod}>تصدير CSV</button>
    {#each periodReport.movements as m (m.id)}<div class="tr-pm"><div><b>#{m.seq} · {kinds[m.kind]||m.kind}</b><p>{m.reason} · {m.actor_name}</p><small class="n">{m.at}</small>{#if m.source}<p class="tr-muted">{labels[m.source]}: {da(m.source_before)} ← {da(m.source_before-m.amount)}</p>{/if}{#if m.destination}<p class="tr-muted">{labels[m.destination]}: {da(m.destination_before)} ← {da(m.destination_before+m.amount)}</p>{/if}{#if !m.source_ref&&['expense','withdrawal','deposit','transfer'].includes(m.kind)}<input class="fd sm" bind:value={reverseReason[m.id]} placeholder="سبب التصحيح" maxlength="450"/><button class="gh sm" disabled={busy||!reverseReason[m.id]?.trim()} on:click={()=>reverse(m)}>تصحيح بحركة عكسية</button>{/if}</div><div><b class="n">{da(m.amount)}</b><button class="gh sm" on:click={()=>printReceipt('move',m)}>وصل</button></div></div>{/each}
    {#if periodReport.nextBefore}<button class="gh big" disabled={periodBusy} on:click={()=>loadPeriod(periodReport.nextBefore)}>تحميل المزيد</button>{/if}
    {/if}
   </div>
   <div class="gl tr-box"><h3>سقف مصروفات عامل الكونتوار</h3><p class="tr-muted">السقف الحالي: <span class="tr-tg">{data.expenseLimit==null?'غير محدد':da(data.expenseLimit)}</span></p><div class="tr-lim"><input class="fd" type="text" inputmode="decimal" dir="ltr" autocomplete="off" bind:value={limit} placeholder="دج · فارغ لإلغاء السقف"/><button class="gh" disabled={busy||(String(limit??'')!==''&&!valid(limit))} on:click={()=>run('dtf_treasury_expense_limit',{p_limit:String(limit??'')===''?null:cents(limit)},null,false)}>حفظ السقف</button></div></div>
   {/if}

   <div class="gl tr-box"><h3>جلسات الكونتوار <small>آخر 30 جلسة</small></h3>
    {#each data.sessions as s (s.id)}<div class="tr-s"><i class:open={!s.closed_at} class:bad={s.closed_at&&s.closing_actual!==s.closing_expected}></i><div><b class="n">{s.day}</b><p>{s.closed_at?'مغلقة · الباقي '+da(s.retained):'مفتوحة'}</p>{#if s.closed_at}{#if s.closing_actual!==s.closing_expected}<p class="tr-bad">فرق الجرد: {da(s.closing_actual-s.closing_expected)}</p>{/if}{#if s.closing_reason}<p>السبب: {s.closing_reason}</p>{/if}{#if s.closing_pending_count>0}<p>تسويات معلقة عند الإغلاق: {s.closing_pending_count}</p>{/if}{/if}</div><button class="gh sm" on:click={()=>printReceipt(s.closed_at?'close':'open',s)}>التقرير</button></div>{/each}
   </div>
  </div>
 </div>
 {/if}
</section>
<style>
.tr{display:grid;gap:18px;font-family:var(--font)}
.gl{background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.02));backdrop-filter:blur(22px) saturate(160%);-webkit-backdrop-filter:blur(22px) saturate(160%);border:1px solid rgba(255,255,255,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 20px 50px -24px rgba(0,0,0,.8)}
.n{direction:ltr;unicode-bidi:isolate;display:inline-block}
.lb{font-size:13px;color:rgba(238,244,240,.62);margin-bottom:6px;display:flex;align-items:center;gap:6px}.lb i{width:9px;height:9px;border-radius:50%;display:inline-block}
.fd{height:48px;border-radius:15px;border:0;padding:0 14px;background:rgba(0,0,0,.28);box-shadow:inset 0 1px 2px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.06);color:#EEF4F0;font:inherit;font-size:16px;font-weight:600;outline:none;width:100%;box-sizing:border-box;text-align:start}
.fd:focus{box-shadow:inset 0 1px 2px rgba(0,0,0,.45),inset 0 0 0 1.5px rgba(111,227,160,.7)}.fd.xl{height:62px;font-size:28px}.fd.sm{height:44px;font-size:14px}.fd.amt{height:70px;font-size:34px;font-weight:700}
.go,.gh{border:0;font:inherit;font-weight:700;cursor:pointer;border-radius:14px;height:44px;padding:0 18px;font-size:14px;transition:transform .12s,opacity .15s}
.go{color:#04140B;background:linear-gradient(180deg,#6FE3A0,#2FA463);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 12px 28px -10px rgba(47,164,99,.8)}
.gh{font-weight:600;color:#EEF4F0;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.go:active,.gh:active{transform:scale(.98)}.go:disabled,.gh:disabled{opacity:.5;cursor:not-allowed;box-shadow:none}
.go.big,.gh.big{height:50px;border-radius:18px;font-size:15px}.go.xl{height:60px;border-radius:22px;font-size:17px;width:100%;margin-top:auto}.sm{height:34px;padding:0 14px;border-radius:999px;font-size:13px}.wide{height:46px;width:100%;border-radius:16px;display:flex;align-items:center;justify-content:center;gap:10px}
.tr-head{border-radius:30px;padding:20px 24px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.tr-logo{width:56px;height:56px;border-radius:20px;display:grid;place-items:center;color:#04140B;background:linear-gradient(160deg,#F2D49B,#A47A2C);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 10px 26px -8px rgba(228,197,139,.6)}
.tr-ttl{flex:1 1 240px}.tr-ttl h2{margin:0;font-size:27px;font-weight:700}.tr-ttl h2 small{font-size:13px;color:#F2D49B;letter-spacing:1.6px;direction:ltr;display:inline-block;margin-inline-start:6px}.tr-ttl p{margin:2px 0 0;font-size:13px;color:rgba(238,244,240,.6)}
.tr-pill{height:42px;padding:0 16px;border-radius:999px;display:flex;align-items:center;gap:9px;font-size:14px;font-weight:600;color:#FFD58A;background:rgba(251,191,36,.10);box-shadow:inset 0 0 0 1px rgba(251,191,36,.3)}.tr-pill i{width:9px;height:9px;border-radius:50%;background:currentColor;box-shadow:0 0 10px currentColor}.tr-pill.on{color:#7EE2A8;background:rgba(52,211,153,.12);box-shadow:inset 0 0 0 1px rgba(52,211,153,.35)}
.tr-ref{display:flex;align-items:center;gap:8px;height:42px;border-radius:999px}
.tr-note{display:flex;gap:10px;margin:0;padding:12px 16px;border-radius:18px;font-size:13px;line-height:1.7;color:#FFD58A;background:rgba(251,191,36,.10);box-shadow:inset 0 0 0 1px rgba(251,191,36,.28)}.tr-note.red{color:#FFB4B4;background:rgba(240,90,90,.10);box-shadow:inset 0 0 0 1px rgba(240,90,90,.3)}.tr-note.blue{color:#BFD9FF;background:rgba(91,157,249,.10);box-shadow:inset 0 0 0 1px rgba(91,157,249,.25)}.tr-note.small{font-size:12px}
.tr-muted{margin:0;font-size:13px;color:rgba(238,244,240,.6);line-height:1.7}
.tr-hero{display:flex;flex-wrap:wrap;gap:18px;align-items:stretch}
.tr-total{flex:1 1 380px;border-radius:34px;padding:28px 30px;display:flex;flex-direction:column;gap:18px;justify-content:space-between;position:relative;overflow:hidden;background:linear-gradient(150deg,rgba(47,164,99,.42),rgba(20,60,40,.30) 55%,rgba(8,20,14,.4));border-color:rgba(111,227,160,.35)}
.tr-orb{position:absolute;left:-60px;top:-70px;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,rgba(180,242,204,.30),transparent 70%)}
.tr-tl{position:relative;display:grid;gap:4px}.tr-tl span{font-size:14px;color:#B4F2CC;font-weight:600}.tr-tl b{font-size:clamp(38px,6vw,64px);font-weight:700;line-height:1.05;letter-spacing:-1px}.tr-tl em{font-style:normal;font-size:13px;color:rgba(238,244,240,.65)}
.tr-dist{position:relative;display:grid;gap:12px}.tr-bar{display:flex;height:16px;border-radius:999px;overflow:hidden;background:rgba(0,0,0,.35);gap:3px;padding:2px;box-sizing:border-box}.tr-bar>div{border-radius:999px;min-width:0}.tr-bar.thick{height:22px;padding:3px}
.tr-leg{display:flex;flex-wrap:wrap;gap:8px 18px}.tr-leg span{display:flex;align-items:center;gap:7px;font-size:13px;color:rgba(238,244,240,.8)}.tr-leg i{width:10px;height:10px;border-radius:50%}
.tr-vaults{flex:2 1 720px;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px}
.tr-v{border-radius:30px;padding:20px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}.tr-v.sel{box-shadow:inset 0 0 0 2px #F2D49B,0 20px 50px -24px rgba(0,0,0,.8)}
.tr-glow{position:absolute;left:-40px;bottom:-50px;width:170px;height:170px;border-radius:50%;pointer-events:none}
.tr-vh{display:flex;align-items:center;gap:12px;position:relative}.tr-ic{width:46px;height:46px;border-radius:17px;display:grid;place-items:center;color:#08130C;box-shadow:inset 0 1px 0 rgba(255,255,255,.5);flex:none}
.tr-vn{flex:1;min-width:0;display:grid}.tr-vn b{font-size:15px;text-align:right}.tr-vn small{font-size:12px;color:rgba(238,244,240,.6)}
.tr-tag{padding:4px 10px;border-radius:999px;font-size:11px;font-weight:600;color:rgba(238,244,240,.75);background:rgba(255,255,255,.08)}.tr-tag.on{color:#7EE2A8;background:rgba(52,211,153,.16)}
.tr-vb{position:relative}.tr-vb b{font-size:30px;font-weight:700;line-height:1.1}
.tr-vs{position:relative;display:grid;gap:6px}.tr-vs small{font-size:12px;color:rgba(238,244,240,.6)}.tr-mini{height:6px;border-radius:999px;background:rgba(0,0,0,.35);overflow:hidden}.tr-mini>div{height:100%;border-radius:999px}
.tr-vf{position:relative;display:flex;justify-content:flex-end;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}
.tr-adj{border-radius:30px;padding:22px 26px;display:flex;flex-wrap:wrap;gap:20px;border-color:rgba(228,197,139,.4);background:linear-gradient(160deg,rgba(228,197,139,.14),rgba(255,255,255,.02))}
.tr-adj1{flex:1 1 280px;display:grid;gap:6px;align-content:center}.tr-adj1 small{font-size:12px;font-weight:600;color:#F2D49B}.tr-adj1 h3{margin:0;font-size:22px;text-align:right}.tr-adj1 p{margin:0;font-size:13px;color:rgba(238,244,240,.68);line-height:1.7}
.tr-adj2{flex:1 1 220px;display:grid;gap:10px;align-content:start}.tr-adj3{flex:1.3 1 300px;display:grid;gap:10px;align-content:start}
.tr-diff{padding:12px 16px;border-radius:18px;display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(0,0,0,.25);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}.tr-diff span{font-size:13px;color:rgba(238,244,240,.75)}.tr-diff b{font-size:22px}.tr-diff.tall{height:62px;padding:0 18px;align-self:end;box-sizing:border-box}
.tr-diff.pos{background:rgba(52,211,153,.10);box-shadow:inset 0 0 0 1px rgba(52,211,153,.3)}.tr-diff.pos b{color:#7EE2A8}.tr-diff.neg{background:rgba(240,90,90,.10);box-shadow:inset 0 0 0 1px rgba(240,90,90,.3)}.tr-diff.neg b{color:#FF9C9C}
.tr-act{display:flex;gap:10px;flex-wrap:wrap}.tr-act .go,.tr-act .gh{flex:1}
.tr-row{display:flex;flex-wrap:wrap;gap:18px;align-items:stretch}.tr-row.top{align-items:flex-start}
.tr-box{border-radius:32px;padding:26px 28px;display:flex;flex-direction:column;gap:16px}.tr-box h3{margin:0;font-size:20px;font-weight:700}.tr-box h3 small{font-size:12px;font-weight:600;letter-spacing:1.2px;color:#F2D49B;direction:ltr;display:inline-block;margin-inline-start:6px}
.tr-grow{flex:1 1 520px}.tr-grow2{flex:2 1 640px}.tr-side{flex:1 1 380px;display:flex;flex-direction:column;gap:18px;min-width:0}
.tr-ph{display:flex;align-items:center;gap:14px}.tr-ph>div{flex:1}.tr-ph p{margin:2px 0 0;font-size:13px;color:rgba(238,244,240,.6)}
.tr-pi{width:46px;height:46px;border-radius:17px;display:grid;place-items:center;flex:none}.tr-pi.g{background:rgba(111,227,160,.14);color:#7EE2A8;box-shadow:inset 0 0 0 1px rgba(111,227,160,.3)}.tr-pi.y{background:rgba(228,197,139,.14);color:#F2D49B;box-shadow:inset 0 0 0 1px rgba(228,197,139,.3)}
.tr-2{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:12px}.tr-3{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}.tr-2e{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.tr-count{padding:16px;border-radius:24px;background:rgba(0,0,0,.24);display:grid;gap:14px}
.tr-notes{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px}
.tr-nt{padding:10px;border-radius:18px;display:grid;justify-items:center;gap:8px;background:rgba(255,255,255,.04);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)}.tr-nt.on{background:rgba(111,227,160,.10);box-shadow:inset 0 0 0 1px rgba(111,227,160,.35)}.tr-nt b{font-size:19px}.tr-nt b small{font-size:11px;color:rgba(238,244,240,.55);font-weight:500}.tr-nt>div{display:flex;align-items:center;gap:6px}.tr-nt>small{font-size:11px;color:rgba(238,244,240,.55);height:14px}
.stp{width:30px;height:30px;border-radius:50%;border:0;font:inherit;font-size:17px;cursor:pointer;color:#EEF4F0;background:rgba(255,255,255,.09);padding:0}.stp.p{color:#04140B;background:linear-gradient(180deg,#6FE3A0,#2FA463)}
.tx-n{width:34px;height:30px;border:0;background:transparent;color:#EEF4F0;font:inherit;font-size:16px;font-weight:700;text-align:center;outline:none;padding:0}
.tr-cs{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.tr-cs span{font-size:13px;color:rgba(238,244,240,.7)}.tr-cs b{font-size:24px;color:#fff;margin-inline-start:6px}
.tr-split{padding:18px;border-radius:26px;background:rgba(0,0,0,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06);display:grid;gap:14px}.tr-sh{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.tr-sh b{font-size:16px}
.tr-sm{padding:11px 16px;border-radius:16px;font-size:13px;font-weight:600;color:#FFD58A;background:rgba(251,191,36,.10)}.tr-sm.ok{color:#7EE2A8;background:rgba(52,211,153,.10)}
.tr-kinds{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.tr-k{height:64px;border-radius:20px;border:0;font:inherit;font-size:13px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#EEF4F0;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.10)}.tr-k span{font-size:20px;line-height:1}.tr-k.on{color:#04140B;background:linear-gradient(180deg,#F2D49B,#C9A15A);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.5)}
.tr-chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:0;font:inherit;font-size:14px;font-weight:600;height:40px;padding:0 16px;border-radius:999px;cursor:pointer;color:#EEF4F0;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.10);display:flex;align-items:center;gap:6px}.chip.sm{height:36px;font-size:13px}.chip small{opacity:.75;font-weight:500}.chip.on{color:#04140B;background:linear-gradient(180deg,#F2D49B,#6FE3A0);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.5)}
.tr-sum{display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:18px;background:rgba(0,0,0,.24);font-size:14px;flex-wrap:wrap}.tr-sum span{color:rgba(238,244,240,.6)}.tr-sum em{font-style:normal;font-weight:600;color:#F2D49B}.tr-sum b:last-child{margin-inline-start:auto;font-size:18px}
.tr-jh{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between}.tr-jh p{margin:2px 0 0;font-size:13px;color:rgba(238,244,240,.6)}
.tr-m{display:flex;align-items:center;gap:16px;padding:16px 6px;border-top:1px solid rgba(255,255,255,.07)}.tr-mi{width:46px;height:46px;flex:none;border-radius:17px;display:grid;place-items:center;font-size:21px;font-weight:700}
.tr-m.in .tr-mi{color:#7EE2A8;background:rgba(52,211,153,.14);box-shadow:inset 0 0 0 1px rgba(52,211,153,.35)}.tr-m.out .tr-mi{color:#FF9C9C;background:rgba(240,90,90,.13);box-shadow:inset 0 0 0 1px rgba(240,90,90,.35)}.tr-m.move .tr-mi{color:#F2D49B;background:rgba(228,197,139,.14);box-shadow:inset 0 0 0 1px rgba(228,197,139,.38)}
.tr-mb{flex:1;min-width:0;display:grid;gap:5px}.tr-mb>div{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.tr-mb b{font-size:16px}.tr-mb em{font-style:normal;padding:3px 10px;border-radius:999px;font-size:12px;color:rgba(238,244,240,.8);background:rgba(255,255,255,.07)}.tr-mb p{margin:0;font-size:13px;color:rgba(238,244,240,.6);line-height:1.6}.tr-mb small{font-size:12px;color:rgba(238,244,240,.45)}
.tr-ma{display:grid;justify-items:end;gap:8px}.tr-ma b{font-size:21px}.tr-m.in .tr-ma b{color:#7EE2A8}.tr-m.out .tr-ma b{color:#FF9C9C}.tr-m.move .tr-ma b{color:#F2D49B}
.tr-k4{padding:14px 16px;border-radius:22px;display:grid;gap:4px;background:rgba(255,255,255,.05)}.tr-k4 small{font-size:12px;color:rgba(238,244,240,.65)}.tr-k4 b{font-size:21px}.tr-k4.g{background:rgba(52,211,153,.08)}.tr-k4.g b{color:#7EE2A8}.tr-k4.r{background:rgba(240,90,90,.07)}.tr-k4.r b{color:#FF9C9C}.tr-k4.y{background:rgba(228,197,139,.08)}.tr-k4.y b{color:#F2D49B}.tr-k4.b{background:rgba(91,157,249,.08)}.tr-k4.b b{color:#BFD9FF}
.tr-pm,.tr-pd{display:flex;justify-content:space-between;gap:10px;padding:12px 0;border-top:1px solid rgba(255,255,255,.07)}.tr-pm>div:first-child{display:grid;gap:5px;flex:1;min-width:0}.tr-pm p,.tr-pd p{margin:0;font-size:13px;color:rgba(238,244,240,.6)}.tr-pm>div:last-child{display:grid;gap:6px;justify-items:end;align-content:start}.tr-pd{flex-direction:column}
.tr-tg{padding:3px 12px;border-radius:999px;font-size:12px;font-weight:600;color:#FFD58A;background:rgba(251,191,36,.10);box-shadow:inset 0 0 0 1px rgba(251,191,36,.28)}.tr-lim{display:flex;gap:10px}.tr-lim .gh{height:48px;flex:none}
.tr-s{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid rgba(255,255,255,.07)}.tr-s>div{flex:1}.tr-s b{font-size:15px}.tr-s p{margin:0;font-size:12px;color:rgba(238,244,240,.6)}.tr-s i{width:10px;height:10px;border-radius:50%;flex:none;background:rgba(238,244,240,.4)}.tr-s i.open{background:#6FE3A0;box-shadow:0 0 10px #6FE3A0}.tr-s i.bad{background:#FF9C9C;box-shadow:0 0 10px #FF9C9C}.tr-bad{color:#FF9C9C!important}
@media(max-width:700px){.tr-2{grid-template-columns:1fr}.tr-box{padding:20px 18px}.tr-total{padding:22px 20px}.tr-kinds{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
