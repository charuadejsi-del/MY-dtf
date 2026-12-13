<script>
  import { onMount } from 'svelte';
  import { rpc } from '../lib/sb.js';
  let rewardsEnabled = false;
  onMount(() => { let alive=true; rpc('dtf_rewards_my_snapshot').then(x=>{if(alive)rewardsEnabled=x?.enabled===true}).catch(()=>{});return ()=>{alive=false}; });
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
  $: sp = $me?.special_price; $: tiers = ($settings?.price_tiers || []).slice().sort((a, b) => a.min_m - b.min_m);
</script>
<div class="client-identity"><div><span class="eyebrow">DEBIEB GRAPHIC · CLIENT PRO</span><h1>مرحباً {first||'بك'}</h1>{#if $me?.client_code}<span class="muted small">كود الزبون <b class="accent ltr">{$me.client_code}</b></span>{/if}</div><a class="avatar" href="#/account" aria-label="حسابي"><Icon name="user" size={27}/></a></div>
<section class="print-hero"><div class="hero-copy"><span class="eyebrow">PRINT STUDIO</span><h2>اطبع تصاميمك<br/>باحترافية</h2><p>DTF · UV DTF · UV TPU</p><span class="hero-sub">رفع الملفات · حساب السعر · متابعة الطلبية</span></div><svg class="hero-printer" viewBox="0 0 190 125" aria-hidden="true"><ellipse cx="95" cy="114" rx="82" ry="8" fill="#07100b"/><path d="M24 60h14v51H24zM151 60h14v51h-14z" fill="#344a3d"/><path d="M19 104h26v8H19zM145 104h26v8h-26z" fill="#121b16"/><path d="M9 29 23 12h144l14 17v35H9z" fill="#2e4438" stroke="#6d9980"/><path d="M23 12h144l14 17H9z" fill="#4b6657"/><rect x="15" y="33" width="160" height="28" rx="4" fill="#0a110e" stroke="#51705d"/><rect x="21" y="38" width="22" height="17" rx="3" fill="#2fa463"/><rect x="24" y="40" width="16" height="7" fill="#a8e2bf"/><path d="M51 40h110v7H51z" fill="#4e695a"/><path d="M44 63h108l-10 34H52z" fill="#e4eee7"/><path d="m48 66 33 0 22 15 45-9-7 18H55z" fill="#2fa463"/><path d="m55 75 30-5 22 15 35-7-4 14H59z" fill="#338ab0"/><path d="m65 82 28 8 15-9 13 12H63z" fill="#d9af57"/><path d="M45 96h106" stroke="#91ab9b" stroke-width="5" stroke-linecap="round"/><circle cx="13" cy="24" r="3" fill="#5cc98a"/></svg>
<a class="btn hero-cta" href="#/new"><Icon name="plus" size={21}/> طلبية طباعة جديدة</a></section>
{#if rewardsEnabled}<a href="#/rewards" class="card row pickup" style="margin-top:12px"><span aria-hidden="true">🎁</span><div class="grow"><b>مركز المكافآت</b><p class="muted small">NEXUS REWARDS CENTER</p></div></a>{/if}
<div class="quick">{#each [['shop','orders','متجر المنتجات'],['archive','control','طلبياتي'],['chat','chat','الدعم'],['box','inbox','استلام QR']] as [route,ic,label]}<a href={'#/'+route}><span><Icon name={ic} size={24}/></span><b>{label}</b></a>{/each}</div>
<div class="client-stats"><a href="#/archive"><b>{active.length}</b><span>قيد التنفيذ</span></a><a href="#/archive"><b>{$orders.filter(o=>o.status==='delivered').length}</b><span>تم الاستلام</span></a><a href="#/account"><b>{da(remaining)}</b><span>المتبقي للدفع</span></a></div>
<section class="tracking"><div class="row between"><h2>طلبياتك الحالية</h2><a class="accent small" href="#/archive">عرض الكل</a></div>{#if active.length}<div class="grid g2 stack">{#each active.slice(0,2) as o(o.id)}<OrderCard {o}/>{/each}</div>{:else}<div class="card empty">لا توجد طلبيات قيد التنفيذ</div>{/if}</section>
{#if $orders.some(o=>o.status==='ready_pickup'&&o.delivery_mode==='pickup')}<a class="card row pickup" href="#/box"><Icon name="inbox" size={26}/><div class="grow"><b>طلبيتك جاهزة للاستلام</b><p class="muted small">اعرض رمز الاستلام في الورشة.</p></div></a>{/if}
<section class="tracking"><h2>خدمات الورشة</h2><div class="services">{#each ($services||[]).filter(v=>v.active) as v}<a class="card" href="#/new"><span>{v.icon||'🖨️'}</span><b>{v.name}</b><span class="accent small">{da(specialFor($myPrices,v.id,$me)??(v.id==='dtf'?$settings?.price_per_meter??v.price_per_meter:v.price_per_meter))} / م</span>{#if specialFor($myPrices,v.id,$me)!=null}<span class="tiny green">سعر خاص بك</span>{/if}</a>{/each}</div>{#if specialFor($myPrices,'dtf',$me)!=null}<p class="muted small">أسعارك الخاصة مطبّقة تلقائياً على طلبياتك الجديدة</p>{:else if tiers.length}<div class="card"><b>أسعار الكميات DTF</b>{#each tiers as t}<div class="row between small"><span>من {num(t.min_m)} م</span><b class="accent">{da(t.price)}</b></div>{/each}</div>{/if}</section>
<ShopStatus/>
<style>
.client-identity{display:flex;justify-content:space-between;align-items:center;margin:6px 0 15px}.client-identity h1{margin:3px 0;font-size:25px}.eyebrow{font-size:10px;letter-spacing:1.6px;color:var(--accent2);font-weight:700}.avatar{display:grid;place-items:center;background:var(--accent-soft);color:var(--accent3);width:48px;height:48px;border-radius:15px;border:1px solid var(--accent-line)}
.print-hero{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(100px,40%);gap:12px;padding:20px;border:1px solid var(--accent-line);border-radius:20px;background:radial-gradient(ellipse at 8% 25%,#2c694550,transparent 75%),linear-gradient(130deg,#163322,#0f1c15);overflow:hidden}.hero-copy{z-index:1}.hero-copy h2{font-size:clamp(21px,4vw,32px);line-height:1.5;margin:6px 0}.hero-copy p{font-size:12px;color:var(--accent3);margin:4px 0}.hero-sub{font-size:11px;color:var(--muted)}.hero-printer{width:100%;align-self:center;filter:drop-shadow(0 8px 8px #0007)}.hero-cta{grid-column:1/-1;justify-content:center;min-height:48px;font-size:16px}
.quick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:13px 0}.quick a{display:flex;flex-direction:column;align-items:center;gap:7px;border:1px solid var(--line2);background:var(--card);border-radius:13px;padding:11px 4px;color:var(--text);font-size:11px;text-align:center}.quick a span{color:var(--accent2);display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:var(--accent-soft)}
.client-stats{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:7px}.client-stats a{display:flex;flex-direction:column;gap:4px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px;color:var(--muted);font-size:11px}.client-stats b{color:var(--accent3);font-size:clamp(16px,3vw,22px);overflow-wrap:anywhere}
.tracking{margin:18px 0;display:grid;gap:10px}.tracking h2{margin:0;font-size:19px}.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}.services a{display:flex;flex-direction:column;gap:5px;color:var(--text)}.services a>span:first-child{font-size:20px}.pickup{border-color:var(--accent-line);color:var(--accent3)}.pickup p{margin:2px 0}
@media(max-width:400px){.print-hero{padding:14px;gap:8px}.hero-sub{font-size:10px}.quick a{font-size:10px}.client-stats a{padding:9px 6px}}
</style>