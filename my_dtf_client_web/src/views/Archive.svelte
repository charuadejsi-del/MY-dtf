<script>
  import { t as _t } from '../lib/i18n.js';
 import {orders} from '../lib/store.js';import {cachedOrders} from '../lib/api.js';import {da} from '../lib/fmt.js';import OrderCard from '../components/OrderCard.svelte';import ObjectRequests from '../components/ObjectRequests.svelte';
 export let param='';let filter='all',term='';const finished=['delivered','rejected','cancelled'];
 $: source=$orders.length?$orders:cachedOrders();
 $: active=source.filter(o=>!finished.includes(o.status));
 $: delivered=source.filter(o=>o.status==='delivered');
 $: list=source.filter(o=>(filter==='all'||(filter==='open'?!finished.includes(o.status):filter==='closed'?['rejected','cancelled'].includes(o.status):o.status===filter))&&(!term||String(o.code).includes(term.trim())));
 const filters=[['all',_t('الكل')],['open',_t('الجارية')],['in_design',_t('التصميم')],['ready_to_print',_t('تنتظر الطباعة')],['printing',_t('الطباعة')],['delivered',_t('المسلّمة')],['closed',_t('الملغاة والمرفوضة')]];
</script>
<div class="archive-head"><div><span class="accent tiny">ORDER CENTER</span><h1>{_t`طلبياتي`}</h1><p class="muted small">{_t`كل طلباتك ومراحل إنجازها في مكان واحد`}</p></div><a class="btn" href="#/new">{_t`+ طلبية`}</a></div>
<div class="stats">{#each [[source.length,_t('الكل')],[active.length,_t('قيد التنفيذ')],[delivered.length,_t('تم التسليم')]] as [n,l]}<div><b>{n}</b><span>{l}</span></div>{/each}</div>
<ObjectRequests/>
<div class="card search"><input placeholder={_t`ابحث برقم الطلبية`} inputmode="numeric" bind:value={term}/><div class="filters">{#each filters as [id,label]}<button class:on={filter===id} on:click={()=>filter=id}>{label}</button>{/each}</div></div>
<div class="row between" style="margin:12px 0"><b>{_t`الطلبيات`}</b><span class="muted small">{_t`${list.length} نتيجة`}</span></div>
{#if list.length}<div class="grid g2 stack">{#each list as o(o.id)}<OrderCard {o}/>{/each}</div>{:else}<div class="card empty">{_t`لا توجد طلبيات بهذا البحث`}</div>{/if}
<style>.archive-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:13px}.archive-head h1,.archive-head p{margin:4px 0}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}.stats>div{border:1px solid var(--line2);border-radius:13px;background:var(--card);padding:12px;display:flex;flex-direction:column;gap:5px}.stats b{font-size:23px;color:var(--accent3)}.stats span{font-size:11px;color:var(--muted)}.search{display:grid;gap:10px}.filters{display:flex;gap:6px;overflow:auto;padding-bottom:3px}.filters button{white-space:nowrap;border:1px solid var(--line2);border-radius:20px;padding:7px 11px;color:var(--muted);font-size:12px}.filters button.on{color:var(--accent3);background:var(--accent-soft);border-color:var(--accent)}</style>