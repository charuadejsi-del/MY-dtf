<script>
  import { createEventDispatcher } from 'svelte';
  import { formatDzd as da, customers, foldText, phoneKey, saleTotals, stageName, waPhone } from '../../lib/authentic.js';
  export let sales = [];
  const go = createEventDispatcher();
  let q = '', debts = false, open = null;
  $: all = customers(sales);
  $: list = all.filter(c => (!debts || c.due > 0) && foldText(c.name+' '+c.phone+' '+phoneKey(c.phone)).includes(foldText(q)));
</script>
<div class="az-head"><div><h1>Clients</h1><p>Regroupés par numéro de téléphone, à partir des ventes.</p></div></div>
<div class="tb"><input type="search" bind:value={q} placeholder="Nom ou téléphone" aria-label="Rechercher un client"/><div class="ch"><button aria-pressed={debts} on:click={() => debts = !debts}>Avec un reste à payer ({all.filter(c => c.due > 0).length})</button></div></div>
<section class="pn">{#each list as c (c.key)}<button class="li" aria-expanded={open === c.key} on:click={() => open = open === c.key ? null : c.key}><b>{c.name}</b><span class="n">{da(c.total)}</span><small class="mu">{c.phone || 'Sans téléphone'} · {c.sales.length} vente{c.sales.length > 1 ? 's' : ''}</small><small class={c.due > 0 ? 'am n' : 'mu'}>{c.due > 0 ? 'reste '+da(c.due) : 'à jour'}</small></button>
  {#if open === c.key}<div style="padding:4px 0 16px 18px">{#if waPhone(c.phone)}<div class="row"><a class="b sm" href="tel:+{waPhone(c.phone)}">Appeler</a><a class="b sm" target="_blank" rel="noopener" href="https://wa.me/{waPhone(c.phone)}">WhatsApp</a></div>{/if}{#each c.sales as s (s.id)}<button class="li" on:click={() => go('open', s.id)}><b>{s.code}</b><span class="n">{da(saleTotals(s).total)}</span><small class="mu">{s.lines.map(l => l.title).join(', ')}</small><small class="mu">{stageName(s.live_stage)}</small></button>{/each}</div>{/if}
{:else}<p class="em">{all.length ? 'Aucun client ne correspond.' : 'Vos clients apparaîtront avec la première vente.'}</p>{/each}</section>
