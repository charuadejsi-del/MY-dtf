<script>
  import { onMount } from 'svelte';
  import { readRewards,rewardTick } from '../lib/rewardReads.js';
  let reward=null;
  onMount(() => { let alive=true; const unsub=rewardTick.subscribe(()=>{readRewards().then(x=>{if(alive)reward=x}).catch(()=>{});});return ()=>{alive=false;unsub();}; });
  import { countUp } from '../lib/motion.js';
  import { me, orders, settings, services, myPrices, specialFor } from '../lib/store.js';
  import { da, num } from '../lib/fmt.js';
  import ShopStatus from '../components/ShopStatus.svelte';
  import OrderCard from '../components/OrderCard.svelte';
  import Icon from '../components/Icon.svelte';
  export let param = '';
  const done = ['delivered', 'rejected', 'cancelled'];
  $: active = $orders.filter(o => !done.includes(o.status));
  $: counted = $orders.filter(o => o.status !== 'rejected' && (o.status !== 'cancelled' || +o.cancel_fee > 0));
  $: total = counted.reduce((s, o) => s + +o.print_amount + +o.delivery_fee, 0);
  $: paid = counted.reduce((s, o) => s + +(o.amount_paid || 0), 0);
  $: remaining = counted.reduce((s,o)=>s+Math.max(0,(+o.print_amount||0)+(+o.delivery_fee||0)-(+o.amount_paid||0)),0);
  $: first = ($me?.full_name || '').split(' ')[0];
  $: readyPickup = $orders.filter(o => o.status === 'ready_pickup' && o.delivery_mode === 'pickup');
  $: activeServices = ($services || []).filter(v => v.active);
  $: priceOf = v => specialFor($myPrices, v.id, $me) ?? (v.id === 'dtf' ? $settings?.price_per_meter ?? v.price_per_meter : v.price_per_meter);
  const HOW = [['ارفع ملفاتك', 'ملف جاهز للطباعة، أو صور نجهّزها لك.'], ['شاهد السعر فوراً', 'الترتيب على الفيلم، الأمتار والسعر قبل الإرسال.'], ['تابع كل مرحلة', 'التصميم، الطباعة، ثم الجاهزية — مباشرة من حسابك.'], ['استلم طلبيتك', 'من الورشة برمز QR أو بالتوصيل إلى ولايتك.']];
  $: sp = $me?.special_price; $: tiers = ($settings?.price_tiers || []).slice().sort((a, b) => a.min_m - b.min_m);
</script>
<div class="hello"><div><span class="eyebrow">DEBIEB GRAPHIC · PRINT STUDIO</span><h1>مرحباً {first||'بك'}</h1>{#if $me?.client_code}<span class="muted small">كود الزبون <b class="accent ltr">{$me.client_code}</b></span>{/if}</div><ShopStatus/></div>

{#if readyPickup.length}<a class="pickup" href="#/box"><span class="pk-ic"><Icon name="inbox" size={26}/></span><div class="grow"><b>طلبيتك جاهزة للاستلام</b><p>اعرض رمز الاستلام QR في الورشة.</p></div><span class="go">عرض الرمز ←</span></a>{/if}

<section class="start" aria-labelledby="start-title">
  <div class="start-head"><div><h2 id="start-title">ابدأ طلبية جديدة</h2><p>اختر الطريقة التي تناسبك — السعر يظهر لك قبل الإرسال.</p></div><span class="svc-line">{activeServices.length ? activeServices.map(v => v.name).join(' · ') : 'DTF · UV DTF · UV TPU'}</span></div>
  <div class="ways">
    <a class="way main" href="#/new/ready">
      <span class="way-ic"><Icon name="check" size={26}/></span>
      <b>عندي ملف جاهز للطباعة</b>
      <p>ملف مرتّب وجاهز بالكامل. يذهب مباشرة إلى الطباعة بعد التحقق.</p>
      <span class="fmts">{#each ['TIFF','PNG','PSD','PDF','AI'] as f}<i>{f}</i>{/each}</span>
      <span class="way-go">ارفع الملف ←</span>
    </a>
    <a class="way" href="#/new/design">
      <span class="way-ic"><Icon name="image" size={26}/></span>
      <b>عندي صور فقط — جهّزوها لي</b>
      <p>أرسل صورك مع المقاسات والكميات. مصمّم الورشة يرتّبها على الفيلم.</p>
      <span class="fmts">{#each ['PNG','JPG','WEBP','PSD'] as f}<i>{f}</i>{/each}</span>
      <span class="way-go">أرسل الصور ←</span>
    </a>
  </div>
</section>

<section class="block" aria-labelledby="track-title">
  <div class="block-head"><h2 id="track-title">متابعة طلبياتك</h2><a class="more" href="#/archive">كل الطلبيات ←</a></div>
  <div class="stats"><a href="#/archive"><b>{active.length}</b><span>قيد التنفيذ</span></a><a href="#/archive"><b>{$orders.filter(o=>o.status==='delivered').length}</b><span>تم الاستلام</span></a><a href="#/account"><b>{da(remaining)}</b><span>المتبقي للدفع</span></a></div>
  {#if active.length}<div class="grid g2 stack">{#each active.slice(0,4) as o(o.id)}<OrderCard {o}/>{/each}</div>
  {:else}<div class="card empty-track"><b>لا توجد طلبيات قيد التنفيذ</b><span class="muted small">عند إرسال طلبية ستتابع هنا كل مرحلة: التصميم، الطباعة، ثم الجاهزية.</span></div>{/if}
</section>

{#if !$orders.length}<section class="block" aria-labelledby="how-title"><div class="block-head"><h2 id="how-title">كيف تعمل الخدمة؟</h2></div><div class="how">{#each HOW as [t, d], i}<div><span class="num">{i + 1}</span><b>{t}</b><p>{d}</p></div>{/each}</div></section>{/if}

<section class="block" aria-labelledby="svc-title">
  <div class="block-head"><h2 id="svc-title">خدمات الورشة وأسعارها</h2></div>
  <div class="services">{#each activeServices as v}<a class="svc" href="#/new"><span class="svc-ic">{v.icon||'🖨️'}</span><b>{v.name}</b><span class="price">{da(priceOf(v))} <small>/ م</small></span>{#if specialFor($myPrices,v.id,$me)!=null}<span class="tiny green">سعر خاص بك</span>{/if}</a>{/each}</div>
  {#if specialFor($myPrices,'dtf',$me)!=null}<p class="muted small">أسعارك الخاصة مطبّقة تلقائياً على طلبياتك الجديدة</p>{:else if tiers.length}<div class="card tiers"><b>أسعار الكميات DTF</b>{#each tiers as t}<div class="row between small"><span>من {num(t.min_m)} م</span><b class="accent">{da(t.price)}</b></div>{/each}</div>{/if}
</section>

<section class="extras">
  <a href="#/rewards" class="reward" aria-label="مركز المكافآت"><div><span class="eyebrow">NEXUS REWARDS</span><h2>مكافآتك تبدأ هنا</h2><p>{reward?.enabled?reward.progress+' / '+reward.target+' طلبية مكتملة':reward?'اكتشف البرنامج · غير مفعّل حالياً':'اكتشف مركز المكافآت'}</p>{#if reward?.enabled}<progress value={reward.progress} max={reward.target}></progress>{/if}</div><b class="rate">{reward?Number(reward.discount_pct)+'%':'—'}</b></a>
  <div class="quick">{#each [['shop','stock','متجر المنتجات','منتجات مطبوعة جاهزة'],['box','inbox','استلام QR','صندوق الاستلام'],['chat','chat','الدعم','راسل فريق الورشة']] as [route,ic,label,sub]}<a href={'#/'+route}><span><Icon name={ic} size={22}/></span><div><b>{label}</b><small>{sub}</small></div></a>{/each}</div>
</section>
<style>
.eyebrow{font-size:10.5px;letter-spacing:1.6px;color:var(--accent2);font-weight:700}
.hello{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center;margin:2px 0 18px}.hello h1{font-family:var(--display);margin:2px 0;font-size:clamp(24px,3.2vw,32px);letter-spacing:-.3px}
.pickup{display:flex;align-items:center;gap:14px;padding:14px 16px;margin-bottom:16px;border-radius:20px;color:var(--text);border:1px solid var(--accent-line);background:linear-gradient(120deg,#1d4a31,#12241a)}.pickup p{margin:2px 0 0;font-size:13px;color:var(--muted)}.pk-ic{display:grid;place-items:center;width:48px;height:48px;flex:none;border-radius:15px;background:#5CC98A26;color:var(--accent3)}.go{font-weight:700;color:var(--accent3);font-size:13.5px;white-space:nowrap}
.start{position:relative;padding:22px;border-radius:26px;border:1px solid var(--accent-line);background:radial-gradient(120% 90% at 100% 0%,#2c694548,transparent 60%),linear-gradient(160deg,#14291d,#0d1711);box-shadow:0 20px 50px #0006,0 1px 0 #ffffff10 inset;overflow:hidden}
.start-head{display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:space-between;align-items:flex-end;margin-bottom:16px}.start-head h2{font-family:var(--display);margin:0;font-size:clamp(22px,3vw,30px);letter-spacing:-.3px}.start-head p{margin:4px 0 0;color:var(--muted);font-size:14px}.svc-line{font-size:12.5px;font-weight:600;color:var(--accent3);padding:5px 12px;border-radius:999px;border:1px solid var(--accent-line);background:#2FA46314}
.ways{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.way{display:flex;flex-direction:column;gap:8px;min-height:212px;padding:20px;border-radius:22px;color:var(--text);background:#ffffff0a;border:1px solid #ffffff1c;transition:transform .3s var(--ease),border-color .2s,background .2s}
.way:hover{transform:translateY(-3px);border-color:var(--accent2)}.way:focus-visible{outline:2px solid var(--accent2);outline-offset:3px}
.way.main{background:linear-gradient(150deg,#2B9A5C55,#ffffff0a 70%);border-color:#5CC98A70}
.way-ic{display:grid;place-items:center;width:52px;height:52px;border-radius:16px;background:#5CC98A26;color:var(--accent3);border:1px solid var(--accent-line)}
.way b{font-size:clamp(17px,2.2vw,20px);line-height:1.35}.way p{margin:0;color:#c3d3c9;font-size:14px;line-height:1.6;flex:1}
.fmts{display:flex;flex-wrap:wrap;gap:5px}.fmts i{font-style:normal;font-size:11px;font-weight:700;padding:2px 8px;border-radius:7px;color:var(--accent3);border:1px solid var(--accent-line)}
.way-go{align-self:flex-start;margin-top:4px;padding:10px 16px;border-radius:13px;font-weight:700;font-size:14px;background:#ffffff12;border:1px solid #ffffff22;color:var(--text)}.way.main .way-go{background:linear-gradient(180deg,#6FD39A,#2B9A5C);border-color:transparent;color:var(--accent-ink);box-shadow:0 6px 18px #2B9A5C40}
.block{margin-top:26px;display:grid;gap:12px}.block-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}.block-head h2{margin:0;font-size:20px}.more{font-size:13.5px;font-weight:600;color:var(--accent3)}
.stats{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:10px}.stats a{display:flex;flex-direction:column;gap:2px;padding:14px 16px;border-radius:18px;color:var(--muted);font-size:12.5px;background:var(--card);border:1px solid var(--line)}.stats a:hover{border-color:var(--line2)}.stats b{color:var(--accent3);font-size:clamp(18px,3vw,26px);line-height:1.2;overflow-wrap:anywhere}
.empty-track{display:grid;gap:4px;text-align:center;padding:26px 16px}
.how{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.how>div{padding:16px;border-radius:18px;background:var(--card);border:1px solid var(--line)}.how .num{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;margin-bottom:10px;font-weight:800;color:var(--accent-ink);background:linear-gradient(180deg,#6FD39A,#2B9A5C)}.how b{display:block;font-size:15.5px}.how p{margin:4px 0 0;font-size:13px;color:var(--muted);line-height:1.6}
.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.svc{display:flex;flex-direction:column;gap:4px;padding:16px;border-radius:18px;color:var(--text);background:var(--card);border:1px solid var(--line);transition:transform .3s var(--ease),border-color .2s}.svc:hover{transform:translateY(-2px);border-color:var(--accent-line)}.svc-ic{font-size:24px;line-height:1.2}.svc b{font-size:15.5px}.price{color:var(--accent2);font-weight:700;font-size:16px}.price small{font-weight:500;font-size:12px;color:var(--muted)}.tiers{display:grid;gap:6px}
.extras{margin-top:26px;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:12px;align-items:stretch}
.reward{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:18px 20px;border-radius:22px;color:#e0f4e6;border:1px solid #39815a;background:radial-gradient(ellipse at 100% 0%,#245e40,transparent 75%),#102b20}.reward h2{font-size:18px;margin:4px 0}.reward p{font-size:13px;margin:0;color:#b9d6c5}.reward progress{width:100%;margin-top:8px;accent-color:#77cb97}.rate{font-size:38px;line-height:1;color:#b1e5c4;flex:none}
.quick{display:grid;gap:8px}.quick a{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:16px;color:var(--text);background:var(--card);border:1px solid var(--line)}.quick a:hover{border-color:var(--line2)}.quick a>span{display:grid;place-items:center;width:40px;height:40px;flex:none;border-radius:12px;color:var(--accent2);background:var(--accent-soft)}.quick b{display:block;font-size:14.5px}.quick small{color:var(--muted);font-size:12px}
@media(max-width:800px){.how{grid-template-columns:repeat(2,minmax(0,1fr))}.extras{grid-template-columns:1fr}}
@media(max-width:640px){.svc-line{padding:0;border:0;background:none}.start{padding:16px;border-radius:22px}.ways{grid-template-columns:1fr}.way{min-height:0;padding:16px}.stats{gap:8px}.stats a{padding:11px 10px}.go{display:none}}
@media(prefers-reduced-motion:reduce){.way,.svc{transition:none}.way:hover,.svc:hover{transform:none}}
</style>
