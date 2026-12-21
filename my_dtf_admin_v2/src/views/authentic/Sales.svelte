<script>
  import { createEventDispatcher } from 'svelte';
  import { STAGES, formatDzd as da, saleTotals, isLate, findSales, DTF_STATUS } from '../../lib/authentic.js';
  import Ic from './Ic.svelte';
  export let sales = [];
  const go = createEventDispatcher();
  const COLORS = {received: '#d9b566', confirmed: '#8fa8d8', in_production: '#a62a44', ready: '#7fcf9e', delivered: '#5b5661'};
  let q = '', cancelled = false;
  $: found = findSales(sales, q);
  $: cols = STAGES.map(([id, name]) => ({id, name, list: found.filter(s => s.live_stage === id)}));
  $: dead = found.filter(s => s.live_stage === 'cancelled');
  const day = d => new Date(d).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
</script>
<div class="az-head"><div><h1>Ventes</h1><p>Boutique en ligne et ventes directes, de la demande à la remise.</p></div><button class="b go" on:click={() => go('new')}><Ic n="plus"/>Nouvelle vente</button></div>
<div class="tb"><input type="search" bind:value={q} placeholder="Client, téléphone, numéro, produit ou MD…" aria-label="Rechercher une vente"/><div class="ch"><button aria-pressed={cancelled} on:click={() => cancelled = !cancelled}>Annulées ({dead.length})</button></div></div>
{#if cancelled}<section class="pn">{#each dead as s (s.id)}<button class="li" on:click={() => go('open', s.id)}><b>{s.code} · {s.client_name}</b><span class="n">{da(saleTotals(s).total)}</span><small class="mu">{s.cancel_reason || 'Sans motif'}</small><small class="mu">{day(s.created_at)}</small></button>{:else}<p class="em">Aucune vente annulée.</p>{/each}</section>
{:else}<div class="bd">
  {#each cols as c (c.id)}<section class="cl" style="--c:{COLORS[c.id]}" aria-label={c.name}><h3>{c.name}<span class="mu">{c.list.length}</span></h3>
    {#each c.list.slice(0, c.id === 'delivered' ? 15 : 200) as s (s.id)}{@const t = saleTotals(s)}
      <button class="sc" class:late={isLate(s)} on:click={() => go('open', s.id)}>
        <span class="bt"><b>{s.client_name}</b><small class="mu n">{s.code}</small></span>
        <p>{s.lines.map(l => l.quantity+' × '+l.title).join(', ')}</p>
        <span class="bt"><b class="n">{da(t.total)}</b>{#if c.id !== 'received'}<small class={t.due > 0 ? 'am n' : 'ok n'}>{t.due > 0 ? 'reste '+da(t.due) : 'payée'}</small>{/if}</span>
        <small class="mu">{s.source === 'authentic_shop' ? 'Boutique' : 'Directe'} · {day(s.created_at)}{#if s.promised_at}{" · "}<span class:am={isLate(s)}>pour le {day(s.promised_at)}</span>{/if}</small>
        {#if s.dtf && c.id === 'in_production'}<br/><small class="tg">MD{s.dtf.code} · {DTF_STATUS[s.dtf.status] || s.dtf.status}</small>{/if}
      </button>
    {:else}<small class="mu">Aucune vente</small>{/each}
  </section>{/each}
</div>{/if}
