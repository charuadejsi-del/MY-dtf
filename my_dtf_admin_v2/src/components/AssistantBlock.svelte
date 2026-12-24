<script>
  // Affiche un bloc de réponse de l'assistant. Les nombres viennent du serveur ; ici on ne fait que les mettre en forme.
  import Icon from './Icon.svelte';
  import OrderSheet from '../views/OrderSheet.svelte';
  import { openSheet } from '../lib/store.js';
  import { STATUS, da } from '../lib/fmt.js';
  import { formatValue, renderText, textDir, barWidth } from '../lib/assistant.js';
  import { onMount } from 'svelte';
  import { toast } from '../lib/store.js';
  export let block;
  export let live = false; // dernière réponse : le grand nombre monte de 0 à sa valeur
  let shown = block.type === 'hero' ? block.value : 0;
  onMount(() => {
    if (!live || block.type !== 'hero' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(); let id; shown = 0;
    const f = t => { const k = Math.min(1, (t - t0) / 1300); shown = k < 1 ? Math.round(block.value * (1 - (1 - k) ** 4)) : block.value; if (k < 1) id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  });
  async function copyMsg() { try { await navigator.clipboard.writeText(block.text); toast('تم نسخ الرسالة'); } catch { toast('تعذّر النسخ', true); } }
  let all = false;
  const open = id => id && openSheet(OrderSheet, { id });
  const st = s => STATUS[s] || [s, 'gray'];
  const AL = { bad: 'alert', warn: 'clock', info: 'bell' };
  $: rows = block.type === 'table' ? (all ? block.rows : block.rows.slice(0, 8)) : [];
  $: max = block.type === 'bars' ? Math.max(0, ...block.items.map(i => Math.abs(+i.value || 0))) : 0;
</script>

{#if block.type === 'text'}
  <div class="txt" dir={textDir(block.text)}>{@html renderText(block.text)}</div>
{:else if block.type === 'hero'}
  <section class="hero"><div class="hl">{block.label}</div><div class="hv">{formatValue(shown, 'n')} <small>{block.unit === 'da' ? 'دج' : block.unit === 'm' ? 'متر' : ''}</small></div>
    {#if block.parts.length}<div class="split" aria-hidden="true">{#each block.parts as p}<i class="s-{p.tone || 'no'}" style="flex:{Math.max(p.value, block.value * .02)}"></i>{/each}</div>
      <div class="legend">{#each block.parts as p}<span><i class="s-{p.tone || 'no'}"></i><bdi>{p.label}</bdi> <b>{formatValue(p.value, block.unit)}</b></span>{/each}</div>{/if}
  </section>
{:else if block.type === 'message'}
  <section class="msg"><b>رسالة جاهزة للإرسال</b><div dir={textDir(block.text)} class="mt">{@html renderText(block.text)}</div><button class="cp" on:click={copyMsg}>نسخ الرسالة</button></section>
{:else if block.type === 'order'}
  <section class="cardx">
    <header><div class="grow"><b class="big">الطلب {block.code}</b><div class="sub"><bdi>{block.client}</bdi> · <bdi>{block.service}</bdi> · {formatValue(block.meters, 'm')} · {block.created}</div></div>
      <span class="chip c-{st(block.status)[1]}">{st(block.status)[0]}</span></header>
    <div class="kpis">
      <div class="kpi"><small>السعر</small><b>{da(block.price)}</b></div>
      <div class="kpi"><small>المدفوع</small><b class:good={block.paid > 0}>{da(block.paid)}</b></div>
      {#if block.at_carrier > 0}<div class="kpi"><small>عند Yalidine</small><b class="warn">{da(block.at_carrier)}</b></div>{/if}
      {#if block.undelivered_due > 0}<div class="kpi"><small>يُدفع عند التسليم</small><b class="info">{da(block.undelivered_due)}</b></div>
      {:else}<div class="kpi"><small>دين الزبون</small><b class={block.debt > 0 ? 'bad' : 'good'}>{da(block.debt)}</b></div>{/if}
      {#if block.delivery > 0}<div class="kpi"><small>التوصيل</small><b>{da(block.delivery)}</b></div>{/if}
    </div>
    {#if block.late}<div class="alert bad"><Icon name="alert" size={16} /><span class="grow">تجاوز موعد التسليم {block.promised}</span></div>{/if}
    <button class="btn ghost sm" on:click={() => open(block.id)}>فتح الطلب {block.code}</button>
  </section>
{:else if block.type === 'kpis'}
  <section class="cardx"><h4>{block.title}</h4>
    <div class="kpis">{#each block.items as k}<div class="kpi"><small>{k.label}</small><b class={k.tone || ''}>{formatValue(k.value, k.unit)}</b></div>{/each}</div>
  </section>
{:else if block.type === 'alerts'}
  <section class="cardx"><h4>{block.title}</h4>
    <div class="alerts">{#each block.items as a}
      <div class="alert {a.tone}"><Icon name={AL[a.tone] || 'bell'} size={16} /><span class="grow">{a.text}</span>{#if a.order_id}<button class="lnk" on:click={() => open(a.order_id)}>فتح</button>{/if}</div>
    {/each}</div>
  </section>
{:else if block.type === 'bars'}
  <section class="cardx"><h4>{block.title}</h4>
    <div class="bars">{#each block.items as i}
      <div><div class="bl"><bdi>{i.label}</bdi><b class:bad={i.value < 0}>{formatValue(i.value, block.unit)}</b></div><div class="track"><i class:neg={i.value < 0} style="width:{barWidth(i.value, max)}%"></i></div></div>
    {/each}</div>
  </section>
{:else if block.type === 'table'}
  <section class="cardx"><h4>{block.title}</h4>
    <div class="table-wrap"><table><thead><tr>{#each block.cols as c}<th>{c.label}</th>{/each}</tr></thead>
      <tbody>{#each rows as r, i}<tr>{#each r as v, j}<td class:n={!['text', 'status'].includes(block.cols[j].unit)}>
        {#if j === 0 && block.ids?.[i]}<button class="lnk" on:click={() => open(block.ids[i])}>{v}</button>
        {:else if block.cols[j].unit === 'status'}<span class="chip c-{st(v)[1]}">{st(v)[0]}</span>
        {:else}<bdi>{formatValue(v, block.cols[j].unit)}</bdi>{/if}</td>{/each}</tr>{/each}</tbody></table></div>
    {#if block.rows.length > 8}<button class="lnk more" on:click={() => (all = !all)}>{all ? 'عرض أقل' : `عرض الكل (${block.rows.length})`}</button>{/if}
    {#if block.more}<div class="sub">وهناك {block.more} أسطر أخرى غير معروضة.</div>{/if}
  </section>
{/if}

<style>
  .hero { padding: 4px 2px 6px; } .hl { font-size: 21px; font-weight: 500; } .hv { font-size: clamp(52px, 9cqi, 104px); line-height: 1.12; font-weight: 700; font-variant-numeric: tabular-nums; } .hv small { font-size: .4em; font-weight: 600; color: var(--accent2); }
  .split { display: flex; gap: 4px; height: 34px; margin: 12px 0 10px; } .split i { border-radius: 8px; transform-origin: right; animation: grow .9s cubic-bezier(.2,.9,.3,1) backwards; } .split i:first-child { border-radius: 8px 17px 17px 8px; } .split i:last-child { border-radius: 17px 8px 8px 17px; } .split i:only-child { border-radius: 17px; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 22px; font-size: 14.5px; } .legend i { display: inline-block; width: 11px; height: 11px; border-radius: 4px; margin-inline-end: 7px; }
  .s-warn { background: #FFD56B; } .s-good { background: #3BE07C; } .s-info { background: #6FB1FF; } .s-bad { background: #FF9C93; } .s-no { background: #6F8F7C; }
  .msg { background: #F4FCF7; color: #06130B; border-radius: 22px; padding: 18px 20px; display: grid; gap: 10px; } .msg > b { font-size: 17px; } .mt { line-height: 1.8; } .mt :global(p) { margin: 0 0 4px; } .cp { justify-self: start; min-height: 44px; padding: 0 22px; border-radius: 22px; background: #0B7A2B; color: #fff; font-weight: 700; } .cp:hover { background: #096323; }
  @keyframes grow { from { transform: scaleX(0); } } @media (prefers-reduced-motion: reduce) { .split i { animation: none; } }
  .txt :global(.num) { font-variant-numeric: tabular-nums; }
  .txt { line-height: 1.8; font-size: 16.5px; }
  .txt :global(p) { margin: 0 0 6px; } .txt :global(p:last-child) { margin: 0; }
  .txt :global(ul), .txt :global(ol) { margin: 4px 0 8px; padding-inline-start: 22px; }
  .txt :global(th), .txt :global(td) { text-align: start; }
  .cardx { background: #0A2316E0; border: 1px solid #82E6AA38; border-radius: 20px; padding: 14px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .cardx > .btn { justify-self: start; }
  header { display: flex; align-items: flex-start; gap: 10px; }
  h4 { font-size: 14px; font-weight: 700; color: var(--text); }
  .big { font-size: 17px; } .sub { font-size: 12.5px; color: var(--muted); }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 8px; }
  .kpi { background: #123622; border-radius: 10px; padding: 10px 12px; min-width: 0; }
  .kpi small { display: block; font-size: 12.5px; color: var(--muted); }
  .kpi b { font-size: 18px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .good { color: var(--green); } .warn { color: var(--amber); } .bad { color: var(--red); } .info { color: var(--blue); }
  .alerts { display: grid; gap: 6px; }
  .alert { display: flex; align-items: center; gap: 9px; border-radius: 10px; padding: 8px 11px; font-size: 13.5px; background: var(--card2); }
  .alert.bad { background: #F05A5A1F; } .alert.warn { background: #FBBF241A; } .alert.info { background: #5B9DF91A; } .alert span { color: var(--text); }
  .bars { display: grid; gap: 9px; } .bl { display: flex; justify-content: space-between; gap: 10px; font-size: 13.5px; margin-bottom: 4px; } .bl bdi { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .bl b { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .track { height: 8px; border-radius: 99px; background: var(--card3); overflow: hidden; } .track i { display: block; height: 100%; border-radius: 99px; background: var(--accent); } .track i.neg { background: var(--red); }
  table { font-size: 13.5px; } td, th { padding: 8px; } tbody tr:last-child td { border-bottom: 0; } td.n { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .lnk { color: var(--accent2); font-weight: 700; font-size: 13.5px; padding: 4px 6px; border-radius: 8px; } .lnk:hover { background: var(--accent-soft); } .more { justify-self: start; }
</style>
