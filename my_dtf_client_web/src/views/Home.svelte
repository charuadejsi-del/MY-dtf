<script>
  import { countUp } from '../lib/motion.js';
  import { me, orders, settings, services } from '../lib/store.js';
  import { da, num } from '../lib/fmt.js';
  import ShopStatus from '../components/ShopStatus.svelte';
  import OrderCard from '../components/OrderCard.svelte';
  import Icon from '../components/Icon.svelte';
  export let param = '';
  const done = ['delivered', 'rejected', 'cancelled'];
  $: active = $orders.filter(o => !done.includes(o.status));
  $: counted = $orders.filter(o => !['rejected', 'cancelled'].includes(o.status));
  $: total = counted.reduce((s, o) => s + +o.print_amount + +o.delivery_fee, 0);
  $: paid = counted.reduce((s, o) => s + +(o.amount_paid || 0), 0);
  $: remaining = counted.reduce((s,o)=>s+Math.max(0,(+o.print_amount||0)+(+o.delivery_fee||0)-(+o.amount_paid||0)),0);
  $: first = ($me?.full_name || '').split(' ')[0];
  $: sp = $me?.special_price; $: tiers = ($settings?.price_tiers || []).slice().sort((a, b) => a.min_m - b.min_m);
</script>
<div class="hero card accent fade-in">
  <div class="grow"><div class="tiny accent">NEXUS INDUSTRIAL X · CLIENT</div><h1>مرحباً {first} 👋</h1>{#if $me?.client_code}<p class="small">كود الزبون: <b class="accent ltr" style="letter-spacing:2px">{$me.client_code}</b></p>{/if}<h2>مساحة الطباعة الخاصة بك</h2><p class="muted">ارفع تصاميمك، اعرف السعر، وتابع كل طلبية حتى الاستلام.</p><div class="hero-actions"><a class="btn" href="#/new"><Icon name="plus" size={20}/> طلبية جديدة</a><a class="btn quiet" href="#/archive"><Icon name="orders" size={20}/> متابعة طلبياتي</a></div></div>
</div>
<div class="nx-client-stats"><a href="#/archive"><span>قيد التنفيذ</span><strong>{active.length}</strong></a><a href="#/archive"><span>تم الاستلام</span><strong>{$orders.filter(o=>o.status==='delivered').length}</strong></a><a href="#/account"><span>المتبقي للدفع</span><strong>{da(remaining)}</strong></a></div>
{#if active.length}<section class="tracking-spot"><div class="row between"><div><span class="tiny accent">LIVE ORDER TRACKING</span><h2>آخر طلبياتك قيد الإنجاز</h2></div><a class="btn quiet sm" href="#/archive">كل الطلبيات</a></div><div class="grid g2 stack">{#each active.slice(0,2) as o(o.id)}<OrderCard {o}/>{/each}</div></section>{/if}
<div class="grid g2 action-grid"><a class="card accent action" href="#/new"><Icon name="plus" size={36}/><h2>طباعة الملفات</h2><p>DTF · UV DTF · UV TPU</p><span class="btn">طلبية جديدة</span></a><a class="card accent action" href="#/shop"><Icon name="orders" size={36}/><h2>متجر المنتجات</h2><p>اختر اللون والمقاس ومكان الطباعة</p><span class="btn">تصفح المتجر</span></a></div>
<div class="section-title" style="margin-top:16px">خدمات الورشة</div>
<div class="service-grid">{#each ($services||[]).filter(v=>v.active) as v}<a class="card" href="#/new"><b>{v.icon||''} {v.name}</b><div class="accent">{da(v.id==='dtf'?sp??$settings?.price_per_meter??v.price_per_meter:v.price_per_meter)} / م</div></a>{/each}</div>
<div style="margin-top:12px"><ShopStatus /></div>
{#if $orders.some(o => o.status === 'ready_pickup' && o.delivery_mode === 'pickup')}
  <a class="card accent row" href="#/box" style="margin-top:12px;gap:12px"><Icon name="inbox" size={26} /><div class="grow"><b>طلبيتك جاهزة للاستلام</b><div class="muted small">امسح الكود الملصق على طلبيتك لمعرفة المبلغ واستلامها من الصندوق.</div></div></a>
{:else}
  <a class="btn quiet" href="#/box" style="margin-top:12px"><Icon name="inbox" size={18} />استلام من الصندوق (مسح الكود)</a>
{/if}
<div class="grid g3" style="margin-top:12px">
  <div class="card kp"><span class="muted small">سعر المتر{($services || []).some(v => v.active && v.id !== 'dtf') ? ' — DTF' : ''}</span><b class="accent">{da(sp ?? $settings?.price_per_meter ?? 0)}</b>
    {#if sp != null}<span class="green tiny">سعر خاص بك</span>{:else}{#each tiers as t}<span class="faint tiny">من {num(t.min_m)} م: {da(t.price)}</span>{/each}{/if}
    {#each ($services || []).filter(v => v.active && v.id !== 'dtf') as v}<span class="small">{v.icon || ''} {v.name}: <b class="accent">{da(v.price_per_meter)}</b> / م</span>{/each}</div>
  <div class="card kp"><span class="muted small">طلبياتي</span><b use:countUp={{ value: $orders.length, format: v => num(Math.round(v)) }}></b><span class="faint tiny">{num(active.length)} قيد التنفيذ</span></div>
  <div class="card kp"><span class="muted small">المتبقي للدفع</span><b use:countUp={{ value: remaining, format: da }}></b><span class="faint tiny">من أصل {da(total)}</span></div>
</div>
<div class="section-title" style="margin-top:20px">قيد التنفيذ</div>
{#if active.length>2}<div class="grid g2 stack">{#each active.slice(2) as o (o.id)}<OrderCard {o} />{/each}</div>{:else if active.length}<a class="btn quiet block" href="#/archive">عرض سجل الطلبيات</a>
{:else}<div class="card empty"><Icon name="image" size={32} /><div style="margin:8px 0 12px">لا توجد طلبيات مفتوحة</div><a class="btn" href="#/new">ابدأ طلبيتك الأولى</a></div>{/if}
<style>
  .hero-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.tracking-spot{display:grid;gap:10px;margin:18px 0}.tracking-spot h2{font-size:19px;margin:3px 0}.action-grid{margin-top:12px}.action{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-height:155px;color:var(--text)}.action h2,.action p{margin:0}.action .btn{margin-top:auto}.service-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}.service-grid a{color:var(--text)}
  .hero { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 20px; }
  .kp { display: flex; flex-direction: column; gap: 3px; } .kp b { font-size: 22px; }
.hero.card.accent{background:radial-gradient(ellipse at 90% 0%,#2b5e4280,transparent 70%),linear-gradient(145deg,#1b3325,#101b15);border-color:#3a694d;border-radius:19px}.hero h1{font-size:clamp(24px,4vw,34px)}.nx-client-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}.nx-client-stats a{display:flex;flex-direction:column;gap:5px;padding:14px 10px;border:1px solid #2e4938;background:#15251b;border-radius:13px;color:var(--muted);font-size:12px}.nx-client-stats strong{font-size:clamp(16px,2.5vw,25px);color:var(--accent3);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.action.card{background:linear-gradient(150deg,#1c3627,#111d16);border-color:#325840}.action p{color:var(--muted);font-size:13px}.service-grid .card{border-color:#2e4938}.action .btn{width:100%}@media(max-width:420px){.action{padding:12px;min-height:145px}.action h2{font-size:16px}.nx-client-stats a{padding:10px 7px}}
</style>
