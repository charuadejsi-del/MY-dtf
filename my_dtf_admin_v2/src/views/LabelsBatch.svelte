<script>
  // Bordereaux Yalidine : les colis envoyés et pas encore remis à la société, pour imprimer plusieurs bordereaux à la suite.
  import { sb, q, invokeDhd, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  import { da, dt } from '../lib/fmt.js';
  import Icon from '../components/Icon.svelte';
  import { groupByTracking } from '../lib/parcel.js';

  let list = null, err = '', sel = {}, all = false, busy = false;
  (async () => {
    try {
      list = groupByTracking(await q(sb.from('dtf_orders').select('id,code,ship_name,ship_commune,ship_cod,tracking_number,ship_label_url,ship_status,ship_status_raw,shipped_at')
        .eq('carrier', 'Yalidine').not('tracking_number', 'is', null).in('status', ['shipped']).order('shipped_at', { ascending: false }).limit(200)));
      list.forEach(o => (sel[o.id] = !o.ship_status || ['created', 'pending'].includes(o.ship_status)));
    } catch (e) { err = errMsg(e); }
  })();
  $: chosen = (list || []).filter(o => sel[o.id]);
  function toggleAll() { all = !all; (list || []).forEach(o => (sel[o.id] = all)); }
  async function urlOf(o) {
    if (o.ship_label_url) return o.ship_label_url;
    const r = await invokeDhd({ action: 'label', order_id: o.id });
    if (r.url) return r.url;
    if (r.pdf) { const bin = Uint8Array.from(atob(r.pdf), c => c.charCodeAt(0)); return URL.createObjectURL(new Blob([bin], { type: 'application/pdf' })); }
    throw new Error('لا يوجد بوردرو للطلبية ' + o.code);
  }
  async function openAll() {
    busy = true; let blocked = 0;
    if (typeof window !== 'undefined' && window.mydtfCollector) {
      // Programme Windows : chaque lien s'ouvre dans le navigateur du PC (pas de blocage des fenêtres).
      for (const o of chosen) { try { window.open(await urlOf(o), '_blank'); } catch (e) { toast(errMsg(e), true); } }
      busy = false; return;
    }
    // Les fenêtres sont ouvertes tout de suite (geste de l'utilisateur), puis remplies quand le lien est prêt.
    const wins = chosen.map(() => window.open('about:blank', '_blank'));
    for (let i = 0; i < chosen.length; i++) {
      try { const u = await urlOf(chosen[i]); if (wins[i]) wins[i].location.href = u; else blocked++; }
      catch (e) { toast(errMsg(e), true); wins[i]?.close(); }
    }
    if (blocked) toast(`المتصفح منع فتح ${blocked} نافذة — اسمح بالنوافذ المنبثقة أو افتحها واحدة واحدة من القائمة`, true);
    busy = false;
  }
  async function openOne(o) { try { const u = await urlOf(o); window.open(u, '_blank'); } catch (e) { toast(errMsg(e), true); } }
</script>

<h2 class="row"><Icon name="file" size={22} />بوردروهات ياليدين</h2>
<p class="faint small">الطرود المرسلة إلى ياليدين ولم تُسلَّم بعد. المحدّدة مسبقاً هي التي لم تستلمها ياليدين بعد.</p>
{#if err}<div class="notice bad small">{err}</div>{/if}
{#if !list && !err}<div class="spinner"></div>
{:else if list && !list.length}<div class="empty">لا توجد طرود ياليدين مرسلة حالياً</div>
{:else if list}
  <div class="row between" style="margin:8px 0"><button class="btn quiet sm" on:click={toggleAll}>{all ? 'إلغاء تحديد الكل' : 'تحديد الكل'}</button><span class="faint small">{chosen.length} محدّد</span></div>
  <div style="max-height:52vh;overflow-y:auto">
    {#each list as o (o.id)}
      <div class="row between" style="padding:7px 0;border-bottom:1px solid var(--line, #ffffff14);gap:8px">
        <label class="row" style="gap:8px;cursor:pointer;margin:0"><input type="checkbox" bind:checked={sel[o.id]} />
          <span><b class="ltr">{o.codes.map(c => 'MD' + c).join(' + ')}</b> · {o.ship_name || ''}<div class="faint tiny">{o.ship_commune || ''} · {da(o.ship_cod)} · <span class="ltr">{o.tracking_number}</span> · {o.ship_status_raw || ''} · {dt(o.shipped_at)}</div></span></label>
        <button class="btn quiet sm" on:click={() => openOne(o)}>فتح</button>
      </div>
    {/each}
  </div>
  <div class="row" style="margin-top:12px">
    <button class="btn grow" disabled={busy || !chosen.length} on:click={openAll}>{busy ? '...' : `فتح ${chosen.length} بوردرو للطباعة`}</button>
    <button class="btn quiet" on:click={closeModal}>إغلاق</button>
  </div>
  <p class="faint tiny" style="margin-top:6px">يُفتح كل بوردرو في نافذة؛ اطبعه منها. إذا منع المتصفح النوافذ، اسمح بها لهذا الموقع.</p>
{/if}
