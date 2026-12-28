<script>
  import { t as _t } from '../lib/i18n.js';
  // Demandes « impression sur objet » : en attente d'accord ou refusées. Les confirmées deviennent des commandes normales.
  import { sb, q, BUCKET } from '../lib/sb.js';
  import { me, notifs, orders } from '../lib/store.js';
  import { num } from '../lib/fmt.js';
  export let tick = 0;
  let rows = [], urls = {}, n = 0;
  async function load() {
    const s = ++n;
    try {
      const r = await q(sb.from('dtf_object_requests').select('id,code,state,product_name,color_name,quantity,mockups,reject_reason,created_at').eq('client_id', $me.id).neq('state', 'confirmed').order('created_at', { ascending: false }).limit(20)); if (s !== n) return;
      rows = r.filter(x => x.state === 'waiting' || Date.now() - Date.parse(x.created_at) < 30 * 864e5);
      const p = rows.map(x => x.mockups?.[0]).filter(Boolean); if (!p.length) return;
      const { data } = await sb.storage.from(BUCKET).createSignedUrls(p, 3600); if (s === n) urls = Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]));
    } catch (_) { /* la page reste utilisable sans cette liste */ }
  }
  $: tick, $notifs.length, $orders.length, load();
</script>
{#if rows.length}<div class="section-title" style="margin-top:18px">{_t`طلبيات المنتجات`}</div>
  <div class="grid g2 stack">{#each rows as x (x.id)}<div class="card o">{#if urls[x.mockups?.[0]]}<img src={urls[x.mockups[0]]} alt="" loading="lazy" />{:else}<i></i>{/if}
    <div class="grow"><b dir="ltr" class="num">MD {x.code}</b><div>{x.product_name} {x.color_name} × {num(x.quantity)}</div>
      <span class="chip {x.state === 'waiting' ? 'c-amber' : 'c-red'}">{x.state === 'waiting' ? _t('تنتظر تأكيد الورشة') : _t('مرفوضة')}</span>{#if x.reject_reason}<p class="small muted">{x.reject_reason}</p>{/if}</div></div>{/each}</div>{/if}
<style>.o { display: flex; align-items: center; gap: 14px; padding: 12px; } img, i { flex: none; width: 92px; height: 92px; border-radius: 12px; object-fit: cover; background: var(--card3); } .chip { margin-top: 6px; } p { margin-top: 6px; }</style>
