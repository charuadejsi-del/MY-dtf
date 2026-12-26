<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {da,num,m as mt} from '../lib/fmt.js';
 import {toast,settings,services} from '../lib/store.js';
 import {costParts,simulate,validCost,fromUnit,summarize} from '../lib/machineCost.js';
 export let service='';
 export let machineId='';
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let from=today.slice(0,7)+'-01',to=today,data=null,err='',busy=false,edit=null,sell='',meters=100,all=false;
 let film=0,powderDa=0,inkDa=0,other=0,ipct={black:15,yellow:15,magenta:15,cyan:15};
 const DEF={black:15,yellow:15,magenta:15,cyan:15};
 const INK=[['white','الأبيض','#F3F4F6','#C9CDD3'],['black','الأسود','#4B5563','#1F2937'],['yellow','الأصفر','#FDE047','#CA8A04'],['magenta','الماجنتا','#F472B6','#BE185D'],['cyan','السماوي','#38BDF8','#0369A1']];
 const nn=v=>Number.isFinite(+v)&&+v>=0?+v:0;
 $: c=edit?{film:nn(film),powderG:1000,powderPriceKg:nn(powderDa),inkMl:1000,inkPriceL:nn(inkDa),other:nn(other)}:null;
 $: others=ipct.black+ipct.yellow+ipct.magenta+ipct.cyan;
 $: white=Math.max(0,100-others);
 $: total=nn(film)+nn(powderDa)+nn(inkDa)+nn(other);
 let kind='dtf',svc='tpu';
 const SVC={tpu:'uvtpu',auto:'autouclant25j'},SVN={tpu:'UV DTF TPU',auto:'أوتوكولانت'};
 $: uv=kind==='uv';
 $: costCards=[['film','الفيلم','#34D399',nn(film)],['powder',uv?'الراتنج':'البودرة',uv?'#A78BFA':'#FBBF24',nn(powderDa)],['ink','الحبر','#5B9DF9',nn(inkDa)]].concat(nn(other)>0?[['other','أخرى','#c58bff',nn(other)]]:[]);
 $: bottles=INK.map(b=>{const k=b[0],v=k==='white'?white:ipct[k];return {k,name:b[1],hex:b[2],hex2:b[3],ipct:v,da:Math.round(nn(inkDa)*v/100)};}).concat(uv?[{k:'resin',name:'الراتنج',hex:'#C4B5FD',hex2:'#6D28D9',ipct:0,da:Math.round(nn(powderDa))}]:[]);
 function setP(k,d){const nv=Math.max(0,ipct[k]+d);if(others-ipct[k]+nv>100)return;ipct={...ipct,[k]:nv};try{localStorage.setItem('dtf_ink_split_'+edit.id,JSON.stringify(ipct));}catch(e){}}
 function bump(k,d){if(k==='film')film=Math.max(0,nn(film)+d);else if(k==='powder')powderDa=Math.max(0,nn(powderDa)+d);else if(k==='ink')inkDa=Math.max(0,nn(inkDa)+d);else other=Math.max(0,nn(other)+d);}
 function setCost(k,v){const x=nn(v);if(k==='film')film=x;else if(k==='powder')powderDa=x;else if(k==='ink')inkDa=x;else other=x;}
 $: machines=(data?.machines||[]).filter(x=>(!service||x.service_id===service)&&(!machineId||x.id===machineId));
 $: sum=summarize(machines);
 $: sim=c?simulate(c,sell,meters):null;
 $: ok=c&&validCost(c);
 $: sameCount=edit?(uv?machines.filter(x=>x.kind==='uv').length:machines.filter(x=>x.service_id===edit.service_id).length):0;
 const bars=[['film','الفيلم','#3ddc97'],['powder','البودرة','#f6c453'],['ink','الحبر','#6aa8ff'],['other','أخرى','#c58bff']];
 async function load(){if(busy)return;busy=true;err='';try{data=await rpc('dtf_machine_profit_report',{p_from:from,p_to:to});}catch(e){err=errMsg(e)}finally{busy=false}}
 const priceOf=sid=>sid==='dtf'?+($settings?.price_per_meter||0):+($services.find(v=>v.id===sid)?.price_per_meter||0);
 const avgOf=x=>+x.order_meters>0&&+x.revenue>0?Math.round(+x.revenue/+x.order_meters):'';
 function fill(unit){const u=fromUnit(unit);film=nn(u.film);powderDa=Math.round(nn(u.powderG)*nn(u.powderPriceKg))/1000;inkDa=Math.round(nn(u.inkMl)*nn(u.inkPriceL))/1000;other=nn(u.other);}
 function pickTab(t){svc=t;const sid=SVC[t];fill((edit.unit_costs&&edit.unit_costs[sid])||edit.unit_cost);const p=priceOf(sid);sell=p>0?p:avgOf(edit);}
 function setKind(k){kind=k;if(!edit)return;if(k==='uv')pickTab(svc);else{fill(edit.unit_cost);const p=priceOf(edit.service_id);sell=p>0?p:avgOf(edit);}}
 function open(x){edit=x;kind=x.kind==='uv'?'uv':'dtf';ipct={...DEF};try{const t=JSON.parse(localStorage.getItem('dtf_ink_split_'+x.id)||'null');if(t&&['black','yellow','magenta','cyan'].every(k=>Number.isFinite(+t[k])&&+t[k]>=0)&&+t.black+ +t.yellow+ +t.magenta+ +t.cyan<=100)ipct={black:+t.black,yellow:+t.yellow,magenta:+t.magenta,cyan:+t.cyan};}catch(e){}all=false;meters=100;if(kind==='uv')pickTab(x.service_id===SVC.auto?'auto':'tpu');else{fill(x.unit_cost);const p=priceOf(x.service_id);sell=p>0?p:avgOf(x);}}
 async function save(){if(busy||!ok)return;busy=true;err='';try{const uvT=kind==='uv'?machines.filter(x=>x.kind==='uv'&&(all||x.id===edit.id)):null;const ids=(uvT||(all?machines.filter(x=>x.service_id===edit.service_id):[edit])).filter(x=>x.kind!==kind);for(const x of ids)await rpc('dtf_machine_kind_set',{p_machine:x.id,p_kind:kind});const base={p_film:+c.film,p_powder_g:+c.powderG,p_powder_price:+c.powderPriceKg,p_ink_ml:+c.inkMl,p_ink_price:+c.inkPriceL,p_other:+c.other||0};let n=0;if(uvT){for(const x of uvT)n+=await rpc('dtf_machine_unit_cost_set',{...base,p_machine:x.id,p_all_same_service:false,p_service:SVC[svc]});}else n=await rpc('dtf_machine_unit_cost_set',{...base,p_machine:edit.id,p_all_same_service:all});toast(n>1?`حُفظت تكلفة المتر لـ ${n} آلات`:'حُفظت تكلفة المتر');edit=null;c=null;}catch(e){err=errMsg(e)}finally{busy=false}await load()}
 load();
</script>
<style>
 .mp{--g:#3ddc97;display:grid;gap:12px}
 .glass{padding:16px;border-radius:20px;background:linear-gradient(160deg,rgba(61,220,151,.10),rgba(16,25,20,.85));border:1px solid rgba(61,220,151,.22);backdrop-filter:blur(14px)}
 .big{font-size:30px;font-weight:800;line-height:1.1}
 .pos{color:#3ddc97}.neg{color:#ff6b6b}.warn{color:#f6c453}
 .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
 .kpis div{padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.04)}
 .kpis small{display:block;color:#8fb3a1}
 .bar{display:flex;height:14px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.06)}
 .bar i{display:block;height:100%}
 .mbar{height:8px;border-radius:99px;background:rgba(255,255,255,.07);overflow:hidden;margin:8px 0}
 .mbar i{display:block;height:100%;background:linear-gradient(90deg,#1fa971,#3ddc97)}
 .legend{display:flex;flex-wrap:wrap;gap:10px;font-size:13px;color:#8fb3a1;margin-top:8px}
 .legend b{color:#e8f5ee}
 .legend s{display:inline-block;width:10px;height:10px;border-radius:50%;margin-inline-end:5px;text-decoration:none}
 .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
 .amber{border-color:rgba(246,196,83,.45);background:linear-gradient(160deg,rgba(246,196,83,.12),rgba(16,25,20,.85))}
 label.l{display:block;margin:8px 0 4px;color:#8fb3a1;font-size:13px}
 input[type=number]{font-size:18px;font-weight:700}
 .cm{display:grid;gap:16px;font-family:inherit}
 .cm button{font:inherit;cursor:pointer}
 .cm-gl{background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.02));backdrop-filter:blur(22px) saturate(160%);-webkit-backdrop-filter:blur(22px) saturate(160%);border:1px solid rgba(255,255,255,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 20px 50px -24px rgba(0,0,0,.8)}
 .cm-head{border-radius:30px;padding:18px 22px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
 .cm-ic{width:54px;height:54px;border-radius:20px;display:grid;place-items:center;color:#04140B;background:linear-gradient(160deg,#3BD17D,#1E7A47);box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 10px 26px -8px rgba(47,164,99,.7)}
 .cm-ttl{flex:1 1 220px}.cm-ttl h2{margin:0;font-size:24px}.cm-ttl span{font-size:13px;color:rgba(238,244,240,.6)}
 .cm-chip{height:42px;padding:0 16px;border-radius:999px;display:flex;align-items:center;font-size:14px;font-weight:600;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
 .cm-chip.warn{font-size:13px;font-weight:400;color:#FFD58A;background:rgba(251,191,36,.10);box-shadow:inset 0 0 0 1px rgba(251,191,36,.28)}
 .cm-close{width:42px;height:42px;border-radius:50%;border:0;color:var(--text);background:rgba(255,255,255,.07)}
 .cm-row{display:flex;flex-wrap:wrap;gap:16px}
 .cm-cost,.cm-total{flex:1 1 240px;border-radius:28px;padding:18px 20px;display:flex;flex-direction:column;gap:12px}
 .cm-lbl{display:flex;align-items:center;gap:10px}.cm-lbl i{width:12px;height:12px;border-radius:50%}.cm-lbl span{flex:1;font-size:16px;font-weight:600}.cm-lbl small{font-size:12px;color:rgba(238,244,240,.55)}
 .cm-step{display:flex;align-items:center;gap:10px;padding:10px;border-radius:22px;background:rgba(0,0,0,.25)}
 .cm .m,.cm .p{flex:none;width:46px;height:46px;border-radius:50%;border:0;font-size:24px;line-height:1;display:grid;place-items:center}
 .cm .m{color:#EEF4F0;background:rgba(255,255,255,.08)}
 .cm .p{color:#04140B;background:linear-gradient(180deg,#6FE3A0,#2FA463)}
 .cm .m:disabled,.cm .p:disabled{opacity:.25;cursor:default}
 .cm-step label{flex:1;display:flex;align-items:baseline;justify-content:center;gap:6px;margin:0;min-width:0}
 .cm-step input{width:100%;min-width:0;text-align:center;font-size:36px;font-weight:700;line-height:1;border:0;background:none;box-shadow:none;padding:0;height:auto;color:inherit}
 .cm-step label small{font-size:12px;color:rgba(238,244,240,.6);white-space:nowrap}
 .cm-total{justify-content:center;gap:6px;background:linear-gradient(160deg,rgba(47,164,99,.30),rgba(47,164,99,.06));border-color:rgba(111,227,160,.35)}
 .cm-total>span{font-size:14px;color:#B4F2CC}.cm-total>b{font-size:50px;font-weight:700;line-height:1.05}.cm-total>b small{font-size:18px;font-weight:500;color:rgba(238,244,240,.7)}
 .cm-seg{display:flex;height:12px;border-radius:999px;overflow:hidden;background:rgba(0,0,0,.3);margin-top:8px}
 .cm-ink{border-radius:30px;padding:20px 22px;display:grid;gap:16px}
 .cm-inkhead{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.cm-inkhead>div{flex:1 1 300px}
 .cm-inkhead h3{margin:0;font-size:18px}.cm-inkhead span{font-size:13px;color:rgba(238,244,240,.6)}
 .cm-inkhead em{font-style:normal;padding:7px 16px;border-radius:999px;font-size:13px;color:#B4F2CC;background:rgba(47,164,99,.16);box-shadow:inset 0 0 0 1px rgba(111,227,160,.3)}
 .cm-bottles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px}
 .cm-bt{border-radius:24px;padding:16px 12px;display:flex;flex-direction:column;align-items:center;gap:9px;background:rgba(255,255,255,.04);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)}
 .cm-bt b{font-size:16px}.cm-bt small{font-size:13px;color:rgba(238,244,240,.7)}.cm-bt small.faint{font-size:11px;color:rgba(238,244,240,.5)}
 .cm-bottle{position:relative;width:54px;height:104px;border-radius:14px 14px 18px 18px;overflow:hidden;background:rgba(0,0,0,.35);box-shadow:inset 0 0 0 2px rgba(255,255,255,.16)}
 .cm-bottle i{position:absolute;inset:14% 0 0 0;box-shadow:inset 0 3px 6px rgba(255,255,255,.3)}
 .cm-bpct{display:flex;align-items:center;gap:6px}.cm-bpct .m,.cm-bpct .p{width:34px;height:34px;font-size:18px}
 .cm-bpct span{min-width:52px;text-align:center;font-size:20px;font-weight:700}
 .cm-bottles.six{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}
 .cm-bt.resin{background:linear-gradient(160deg,rgba(167,139,250,.20),rgba(167,139,250,.05));box-shadow:inset 0 0 0 1px rgba(196,181,253,.38)}
 .cm-bpct .solo{min-width:0;font-size:13px;font-weight:600;color:#C4B5FD;height:34px;display:flex;align-items:center}
 .cm-kind{display:flex;padding:4px;gap:2px;border-radius:999px;background:rgba(0,0,0,.32);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
 .cm-kind button{height:38px;padding:0 16px;border-radius:999px;border:0;font-size:14px;font-weight:600;color:rgba(238,244,240,.7);background:transparent}
 .cm-kind button.on{color:#04140B;background:linear-gradient(180deg,#6FE3A0,#2FA463)}
 .cm-tabs{border-radius:30px;padding:14px 18px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
 .cm-tt{flex:1 1 240px;display:grid;gap:2px}.cm-tt b{font-size:15px}.cm-tt span{font-size:12px;color:rgba(238,244,240,.6)}
 .cm-tab{flex:1 1 200px;height:64px;padding:0 20px;border-radius:22px;border:0;display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--text);background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.10)}
 .cm-tab b{font-size:16px}.cm-tab small{font-size:13px;opacity:.8}
 .cm-tab.on{color:#04140B;background:linear-gradient(180deg,#6FE3A0,#2FA463);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.55)}
 .cm-bottom{align-items:stretch}
 .cm-profit{flex:2 1 520px;border-radius:30px;padding:20px 22px;display:grid;gap:14px}.cm-profit h3{margin:0;font-size:18px}
 .cm-kp{display:flex;flex-wrap:wrap;gap:12px}
 .cm-kp>div{flex:1 1 150px;padding:12px 16px;border-radius:20px;background:rgba(255,255,255,.05)}
 .cm-kp small{display:block;font-size:12px;color:rgba(238,244,240,.6);margin-bottom:2px}
 .cm-kp b{font-size:22px}.cm-kp em{font-style:normal;font-size:13px;font-weight:500}
 .cm-kp input{width:100%;font-size:22px;font-weight:700;border:0;background:none;box-shadow:none;padding:0;height:auto;color:inherit}
 .cm-kp .neg{background:rgba(240,90,90,.08)}.cm-kp .neg small{color:#FFB4B4}
 .cm-kp .pos{background:rgba(52,211,153,.10)}.cm-kp .pos small,.cm-kp .pos b{color:#7EE2A8}
 .cm-sim{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:22px;background:rgba(0,0,0,.25);flex-wrap:wrap;font-size:14px;color:rgba(238,244,240,.7)}
 .cm-sim .m,.cm-sim .p{width:38px;height:38px;font-size:20px}
 .cm-sim b{font-size:22px;min-width:56px;text-align:center;color:var(--text)}.cm-sim strong{font-size:22px;color:#7EE2A8}
 .cm-actions{flex:1 1 300px;border-radius:30px;padding:20px 22px;display:flex;flex-direction:column;justify-content:center;gap:12px}
 .cm-save{height:54px;border-radius:999px;border:0;color:#04140B;font-size:16px;font-weight:700;background:linear-gradient(180deg,#6FE3A0,#2FA463);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 10px 24px -8px rgba(47,164,99,.75)}
 .cm-save:disabled{opacity:.45;cursor:default}
 .cm-all{height:48px;border-radius:999px;border:0;color:var(--text);font-size:14px;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
 .cm-all.on{background:rgba(47,164,99,.22);box-shadow:inset 0 0 0 1.5px #5CC98A;color:#B4F2CC}
 .cm-actions p{margin:0;font-size:12px;color:rgba(238,244,240,.5);text-align:center}
 @media(prefers-reduced-motion:reduce){.cm *{transition:none}}
</style>
<div class="mp">
<div class="glass"><div class="row between wrap"><h3 style="margin:0">ربحية الآلات</h3><div class="row wrap" style="gap:8px"><input type="date" bind:value={from} style="width:auto"/><input type="date" bind:value={to} max={today} style="width:auto"/><button class="btn quiet sm" disabled={busy||!from||!to||from>to} on:click={load}>تحديث</button></div></div>
{#if err}<div class="notice bad small" style="margin-top:8px">{err}</div>{/if}
{#if data}<div class="kpis" style="margin-top:12px"><div><small>صافي الربح</small><span class="big" class:pos={sum.profit>=0} class:neg={sum.profit<0}>{da(sum.profit)}</span></div><div><small>المداخيل</small><b>{da(sum.revenue)}</b></div><div><small>تكلفة المواد</small><b>{da(sum.cost)}</b></div><div><small>الأمتار المطبوعة</small><b>{mt(sum.meters,1)}</b></div></div>
{#if sum.missing}<p class="small warn" style="margin:10px 0 0">{num(sum.missing)} آلة بلا تكلفة متر — أرباحها غير محسوبة بعد.</p>{/if}
<p class="tiny muted" style="margin:8px 0 0">الربح = مداخيل الطلبيات المطبوعة − (أمتار الطلبيات + أمتار التالف) × تكلفة المتر الحالية. لا يُطلب أي إدخال يومي.</p>{:else if busy}<div class="spinner"></div>{/if}</div>

{#if edit&&c}
<section class="cm">
 <header class="cm-gl cm-head">
  <span class="cm-ic"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/></svg></span>
  <div class="cm-ttl"><h2>تكلفة المتر</h2><span>{uv?'تكلفة خدمة '+SVN[svc]+' على آلة UV: فيلم + راتنج + 5 أحبار':'أدخل الدينار لكل متر مباشرة، والباقي يُحسب وحده'}</span></div>
  <span class="cm-chip" dir="ltr">{edit.name}</span>
  <div class="cm-kind" role="group" aria-label="نوع الآلة"><button class:on={!uv} aria-pressed={!uv} on:click={()=>setKind('dtf')}>DTF · بودرة</button><button class:on={uv} aria-pressed={uv} on:click={()=>setKind('uv')}>UV · راتنج</button></div>
  {#if sum.missing}<span class="cm-chip warn">{num(sum.missing)} آلات بلا تكلفة متر</span>{/if}
  <button class="cm-close" aria-label="إغلاق" on:click={()=>{edit=null}}>✕</button>
 </header>

 {#if uv}
 <div class="cm-gl cm-tabs">
  <div class="cm-tt"><b>هذه الآلة تشتغل خدمتين</b><span>لكل خدمة تكلفتها وسعرها، وكل طلبية تُحسب بتكلفة خدمتها</span></div>
  {#each ['tpu','auto'] as t (t)}<button class="cm-tab" class:on={svc===t} aria-pressed={svc===t} on:click={()=>pickTab(t)}><b>{SVN[t]}</b><small>{priceOf(SVC[t])>0?'سعر المتر '+num(priceOf(SVC[t])):''}</small></button>{/each}
 </div>
 {/if}

 <div class="cm-row">
  {#each costCards as k (k[0])}
  <div class="cm-gl cm-cost">
   <div class="cm-lbl"><i style="background:{k[2]}"></i><span>{k[1]}</span><small>{total>0?Math.round(k[3]/total*100):0}% من التكلفة</small></div>
   <div class="cm-step">
    <button class="m" aria-label="إنقاص" on:click={()=>bump(k[0],-10)}>−</button>
    <label><input type="number" min="0" step="any" dir="ltr" value={k[3]} on:input={e=>setCost(k[0],e.currentTarget.value)} aria-label={k[1]+' دج / متر'}><small>دج / متر</small></label>
    <button class="p" aria-label="زيادة" on:click={()=>bump(k[0],10)}>+</button>
   </div>
  </div>
  {/each}
  <div class="cm-gl cm-total">
   <span>تكلفة المتر الواحد</span>
   <b>{num(total)} <small>دج</small></b>
   <div class="cm-seg">{#each costCards as k (k[0])}<i style="width:{total>0?k[3]/total*100:0}%;background:{k[2]}"></i>{/each}</div>
  </div>
 </div>

 <div class="cm-gl cm-ink">
  <div class="cm-inkhead"><div><h3>{uv?'توزيع الحبر على القوارير الخمس + قارورة الراتنج':'توزيع الحبر على القوارير الخمس'}</h3><span>{num(inkDa)} دج حبر لكل متر ← يتوزع على الأحبار الخمسة حسب النسب{uv?' · الراتنج قارورة سادسة بتكلفتها الخاصة':''}</span></div><em>المجموع 100%</em></div>
  <div class="cm-bottles" class:six={uv}>
   {#each bottles as b (b.k)}
   <div class="cm-bt" class:resin={b.k==='resin'}>
    <div class="cm-bottle"><i style="background:linear-gradient(180deg,{b.hex},{b.hex2})"></i></div>
    <b>{b.name}</b>
    <div class="cm-bpct">
     {#if b.k==='resin'}<span class="solo">قارورة مستقلة</span>{:else}
     <button class="m" aria-label="إنقاص" disabled={b.k==='white'} on:click={()=>setP(b.k,-5)}>−</button>
     <span>{b.ipct}%</span>
     <button class="p" aria-label="زيادة" disabled={b.k==='white'} on:click={()=>setP(b.k,5)}>+</button>{/if}
    </div>
    <small>{num(b.da)} دج / متر</small>
    <small class="faint">{b.k==='white'?'يأخذ الباقي تلقائياً':b.k==='resin'?'خارج توزيع الحبر':' '}</small>
   </div>
   {/each}
  </div>
 </div>

 <div class="cm-row cm-bottom">
  <div class="cm-gl cm-profit">
   <h3>الربح</h3>
   <div class="cm-kp">
    <div><small>سعر البيع (دج / متر)</small><input type="number" min="0" step="any" dir="ltr" bind:value={sell} aria-label="سعر البيع"></div>
    <div class="neg"><small>التكلفة</small><b>{num(total)} <em>دج / متر</em></b></div>
    <div class="pos"><small>ربح المتر</small><b>{sim&&+sell>0?num(sim.profitPerM)+' ':'— '}<em>{sim&&+sell>0?'دج · '+Math.round(sim.margin)+'%':''}</em></b></div>
   </div>
   <div class="cm-sim">
    <span>لو طبعت</span>
    <button class="m" aria-label="إنقاص" on:click={()=>meters=Math.max(10,nn(meters)-10)}>−</button>
    <b>{num(meters)}</b>
    <button class="p" aria-label="زيادة" on:click={()=>meters=nn(meters)+10}>+</button>
    <span>متر ← الربح الإجمالي</span>
    <strong>{sim&&+sell>0?num(sim.profit):'—'} دج</strong>
   </div>
  </div>
  <div class="cm-gl cm-actions">
   <button class="cm-save" disabled={busy||!ok} on:click={save}>{uv?'حفظ تكلفة '+SVN[svc]:'حفظ تكلفة هذه الآلة'}</button>
   {#if sameCount>1}<button class="cm-all" class:on={all} aria-pressed={all} on:click={()=>all=!all}>{all?'✓ ':''}{uv?'تطبيق على كل آلات UV':'تطبيق على كل آلات هذه التقنية'} ({num(sameCount)})</button>{/if}
   <p>الربح = مداخيل الطلبيات − (الأمتار المطبوعة + التالفة) × تكلفة المتر</p>
  </div>
 </div>
</section>
{/if}

{#each machines as x(x.id)}
<div class="glass" class:amber={!x.has_cost}><div class="row between wrap"><h3 style="margin:0">{x.name}</h3><button class="btn {x.has_cost?'quiet':''} sm" on:click={()=>open(x)}>{x.has_cost?'تعديل تكلفة المتر':'＋ حدّد تكلفة المتر'}</button></div>
{#if x.has_cost}<div class="big" class:pos={+x.profit>=0} class:neg={+x.profit<0} style="margin-top:8px">{da(x.profit)}</div>
<div class="mbar"><i style="width:{Math.max(0,Math.min(100,+x.revenue>0?+x.profit/+x.revenue*100:0))}%"></i></div>
<div class="kpis"><div><small>الأمتار</small><b>{mt(x.order_meters,1)}</b></div><div><small>المداخيل</small><b>{da(x.revenue)}</b></div><div><small>تكلفة المواد</small><b>{da(x.cost)}</b></div><div><small>تكلفة المتر</small><b>{da(x.unit_cost.per_meter)}</b></div></div>
{:else}<p class="small warn" style="margin:8px 0 0">تنقصها تكلفة المتر لحساب الربح. المداخيل: {da(x.revenue)} · الأمتار: {mt(x.order_meters,1)}</p>{/if}
{#if +x.unpriced_meters>0}<p class="tiny warn" style="margin:6px 0 0">{mt(x.unpriced_meters,1)} من طلبيات بلا سعر مسجّل.</p>{/if}
{#if +x.meters_waste>0}<p class="tiny muted" style="margin:6px 0 0">تالف محسوب: {mt(x.meters_waste,1)}</p>{/if}</div>
{:else}{#if data}<div class="empty">لا توجد آلات في هذا القسم</div>{/if}{/each}
</div>
