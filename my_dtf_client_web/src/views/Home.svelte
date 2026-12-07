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
  <div class="grow"><div class="tiny accent">NEXUS CLIENT X10 · 058</div><h1>مرحباً {first} 👋</h1>{#if $me?.client_code}<p class="small">كود الزبون: <b class="accent ltr" style="letter-spacing:2px">{$me.client_code}</b></p>{/if}<h2>ماذا تريد أن تطبع اليوم؟</h2><p class="muted">اطلب طباعة ملفاتك أو خصص منتجات الورشة.</p></div>
</div>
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
{#if active.length}<div class="grid g2 stack">{#each active as o (o.id)}<OrderCard {o} />{/each}</div>
{:else}<div class="card empty"><Icon name="image" size={32} /><div style="margin:8px 0 12px">لا توجد طلبيات مفتوحة</div><a class="btn" href="#/new">ابدأ طلبيتك الأولى</a></div>{/if}
<style>
  .action-grid{margin-top:12px}.action{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-height:155px;color:var(--text)}.action h2,.action p{margin:0}.action .btn{margin-top:auto}.service-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}.service-grid a{color:var(--text)}
  .hero { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 20px; }
  .kp { display: flex; flex-direction: column; gap: 3px; } .kp b { font-size: 22px; }
</style>
