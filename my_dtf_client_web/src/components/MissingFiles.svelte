<script>
  import { t as _t } from '../lib/i18n.js';
  // Red reminder for the client's own orders whose files did not finish uploading.
  import { onMount } from 'svelte';
  import { rpc } from '../lib/sb.js';
  import { orders } from '../lib/store.js';
  import { num } from '../lib/fmt.js';
  let list = [], alive = true, seq = 0;
  async function load() {
    const n = ++seq;
    try { const r = await rpc('dtf_my_missing_file_orders'); if (alive && n === seq) list = Array.isArray(r) ? r : []; }
    catch (_) { if (alive && n === seq) list = []; }
  }
  onMount(() => { load(); return () => { alive = false; }; });
  $: $orders, load();
</script>
{#each list as x (x.id)}
  <a class="missing-file" href={'#/order/' + x.id} role="alert">
    <span class="mf-icon" aria-hidden="true">!</span>
    <span class="mf-text"><b>{_t`${num('MD ' + x.code)} — ملف ناقص`}</b><small>{_t`لم يكتمل رفع الملفات (${x.files_uploaded}/${x.files_total}). الطلبية لن تدخل التصميم أو الطباعة حتى تكمل الرفع.`}</small></span>
    <span class="mf-go">{_t`أكمل الرفع`}</span>
  </a>
{/each}
<style>
.missing-file{display:flex;align-items:center;gap:12px;padding:14px 16px;margin:0 0 12px;border-radius:16px;background:#7f1d1d;border:1px solid #f87171;color:#fff;text-decoration:none;box-shadow:0 0 0 3px #ef444433}
.mf-icon{flex-shrink:0;width:34px;height:34px;border-radius:50%;background:#ef4444;display:grid;place-items:center;font-weight:900;font-size:20px}
.mf-text{flex:1;display:flex;flex-direction:column;gap:3px;min-width:0}.mf-text b{font-size:16px}.mf-text small{font-size:13px;color:#fecaca}
.mf-go{flex-shrink:0;background:#fff;color:#991b1b;font-weight:800;border-radius:10px;padding:7px 12px;font-size:13px}
</style>
