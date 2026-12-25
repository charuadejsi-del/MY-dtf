<script>
 import {rpc,errMsg} from '../lib/sb.js';
 import {da,num,pct,m as mt} from '../lib/fmt.js';
 import {toast} from '../lib/store.js';
 import {costParts,simulate,validCost,fromUnit,summarize} from '../lib/machineCost.js';
 export let service='';
 export let machineId='';
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let from=today.slice(0,7)+'-01',to=today,data=null,err='',busy=false,edit=null,c=null,sell='',meters=100,all=false;
 $: machines=(data?.machines||[]).filter(x=>(!service||x.service_id===service)&&(!machineId||x.id===machineId));
 $: sum=summarize(machines);
 $: parts=c?costParts(c):null;
 $: sim=c?simulate(c,sell,meters):null;
 $: ok=c&&validCost(c);
 $: sameCount=edit?machines.filter(x=>x.service_id===edit.service_id).length:0;
 const bars=[['film','الفيلم','#3ddc97'],['powder','البودرة','#f6c453'],['ink','الحبر','#6aa8ff'],['other','أخرى','#c58bff']];
 async function load(){if(busy)return;busy=true;err='';try{data=await rpc('dtf_machine_profit_report',{p_from:from,p_to:to});}catch(e){err=errMsg(e)}finally{busy=false}}
 function open(x){edit=x;c=fromUnit(x.unit_cost);all=false;const avg=+x.order_meters>0&&+x.revenue>0?Math.round(+x.revenue/+x.order_meters):'';sell=avg;meters=100;}
 async function save(){if(busy||!ok)return;busy=true;err='';try{const n=await rpc('dtf_machine_unit_cost_set',{p_machine:edit.id,p_film:+c.film,p_powder_g:+c.powderG,p_powder_price:+c.powderPriceKg,p_ink_ml:+c.inkMl,p_ink_price:+c.inkPriceL,p_other:+c.other||0,p_all_same_service:all});toast(n>1?`حُفظت تكلفة المتر لـ ${n} آلات`:'حُفظت تكلفة المتر');edit=null;c=null;}catch(e){err=errMsg(e)}finally{busy=false}await load()}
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
</style>
<div class="mp">
<div class="glass"><div class="row between wrap"><h3 style="margin:0">ربحية الآلات</h3><div class="row wrap" style="gap:8px"><input type="date" bind:value={from} style="width:auto"/><input type="date" bind:value={to} max={today} style="width:auto"/><button class="btn quiet sm" disabled={busy||!from||!to||from>to} on:click={load}>تحديث</button></div></div>
{#if err}<div class="notice bad small" style="margin-top:8px">{err}</div>{/if}
{#if data}<div class="kpis" style="margin-top:12px"><div><small>صافي الربح</small><span class="big" class:pos={sum.profit>=0} class:neg={sum.profit<0}>{da(sum.profit)}</span></div><div><small>المداخيل</small><b>{da(sum.revenue)}</b></div><div><small>تكلفة المواد</small><b>{da(sum.cost)}</b></div><div><small>الأمتار المطبوعة</small><b>{mt(sum.meters,1)}</b></div></div>
{#if sum.missing}<p class="small warn" style="margin:10px 0 0">{num(sum.missing)} آلة بلا تكلفة متر — أرباحها غير محسوبة بعد.</p>{/if}
<p class="tiny muted" style="margin:8px 0 0">الربح = مداخيل الطلبيات المطبوعة − (أمتار الطلبيات + أمتار التالف) × تكلفة المتر الحالية. لا يُطلب أي إدخال يومي.</p>{:else if busy}<div class="spinner"></div>{/if}</div>

{#if edit&&c}
<div class="glass"><div class="row between"><h3 style="margin:0">تكلفة المتر — {edit.name}</h3><button class="btn quiet sm" on:click={()=>{edit=null;c=null}}>إغلاق</button></div>
<div class="two"><div><label class="l">الفيلم (دج / متر)</label><input type="number" min="0" step="any" bind:value={c.film} dir="ltr"/></div><div><label class="l">أخرى (دج / متر)، اختياري</label><input type="number" min="0" step="any" bind:value={c.other} dir="ltr"/></div>
<div><label class="l">البودرة (غ / متر)</label><input type="number" min="0" step="any" bind:value={c.powderG} dir="ltr"/></div><div><label class="l">سعر البودرة (دج / كغ)</label><input type="number" min="0" step="any" bind:value={c.powderPriceKg} dir="ltr"/></div>
<div><label class="l">الحبر (مل / متر)</label><input type="number" min="0" step="any" bind:value={c.inkMl} dir="ltr"/></div><div><label class="l">سعر الحبر (دج / لتر)</label><input type="number" min="0" step="any" bind:value={c.inkPriceL} dir="ltr"/></div></div>
{#if parts&&parts.total>0}<div style="margin-top:14px"><div class="small muted">تكلفة المتر الواحد</div><div class="big">{da(parts.total)}</div>
<div class="bar" style="margin-top:8px">{#each bars as [k,,col]}<i style="width:{parts[k]/parts.total*100}%;background:{col}"></i>{/each}</div>
<div class="legend">{#each bars as [k,label,col]}{#if parts[k]>0}<span><s style="background:{col}"></s>{label} <b>{da(parts[k])}</b></span>{/if}{/each}</div></div>
<div class="two" style="margin-top:12px"><div><label class="l">سعر البيع (دج / متر)</label><input type="number" min="0" step="any" bind:value={sell} dir="ltr"/></div><div><label class="l">لو طبعت (متر)</label><input type="number" min="0" step="any" bind:value={meters} dir="ltr"/></div></div>
{#if sim&&+sell>0}<div class="kpis" style="margin-top:10px"><div><small>ربح المتر</small><b class:pos={sim.profitPerM>=0} class:neg={sim.profitPerM<0}>{da(sim.profitPerM)} · {pct(sim.margin)}</b></div><div><small>التكلفة</small><b>{da(sim.cost)}</b></div><div><small>الربح</small><b class:pos={sim.profit>=0} class:neg={sim.profit<0}>{da(sim.profit)}</b></div><div><small>بودرة / حبر</small><b>{num(sim.powderKg.toFixed(2))} كغ · {num(sim.inkL.toFixed(2))} ل</b></div></div>{/if}{/if}
{#if sameCount>1}<label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" bind:checked={all}/> طبّق على كل آلات هذه التقنية ({num(sameCount)})</label>{/if}
<p class="tiny muted">تُحسب كل الفترة المعروضة بآخر تكلفة محفوظة. غيّر الأرقام متى تغيّرت الأسعار.</p>
<button class="btn lg" disabled={busy||!ok} on:click={save}>حفظ تكلفة المتر</button></div>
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
