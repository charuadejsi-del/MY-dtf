<script>
  import { t as _t } from '../lib/i18n.js';
  import { onMount } from 'svelte';
  import { notifs } from '../lib/store.js';
  import { markNotifsRead, loadSections } from '../lib/api.js';
  import { dt } from '../lib/fmt.js';
  onMount(async () => { try { await markNotifsRead(); await loadSections(['notifications']); } catch (_) {} });
</script>
<div class="vs nl">{#each $notifs as n (n.id)}<a class="b" href={n.order_id ? '#/order/' + n.order_id : '#/'}><i class:new={!n.read}></i><span><b>{n.title}</b>{#if n.body}<span>{n.body}</span>{/if}<small>{dt(n.created_at)}</small></span></a>{:else}<p>{_t`لا توجد إشعارات`}</p>{/each}</div>
<style>.nl { flex: 1; min-height: 0; margin: 0 -.625rem; } a { display: flex; gap: .875rem; padding: .875rem .625rem; border-top: 1px solid rgba(255,255,255,.14); color: #fff; } a:first-child { border: 0; } i { flex: none; width: .75rem; height: .75rem; margin-top: .5625rem; border-radius: .375rem; background: rgba(255,255,255,.25); } .new { background: #5CF07C; } b { display: block; font-size: 1.125rem; line-height: 1.5; } a span span { display: block; font-size: 1rem; color: #D2E6D7; } small { font-size: .875rem; color: #B9CFC0; } p { margin: 3.75rem 0; text-align: center; color: #D2E6D7; }</style>
