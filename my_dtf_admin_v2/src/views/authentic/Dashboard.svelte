<script>
  import { createEventDispatcher } from 'svelte';
  import { formatDzd as da, saleTotals, isLate, isSold, finance, dailySales, dayKey, stageName } from '../../lib/authentic.js';
  import Ic from './Ic.svelte';
  export let sales = [], products = [], settings = {}, services = [];
  const go = createEventDispatcher();
  $: received = sales.filter(s => s.live_stage === 'received');
  $: late = sales.filter(s => isLate(s));
  $: ready = sales.filter(s => s.live_stage === 'ready');
  $: due = sales.filter(isSold).reduce((a, s) => a + saleTotals(s).due, 0);
  $: month = finance(sales, dayKey(Date.now()).slice(0, 7));
  $: days = dailySales(sales);
  $: top = Math.max(1, ...days.map(d => d.total));
  $: todo = [...late, ...received.filter(s => !late.includes(s)), ...ready].slice(0, 8);
  $: noPhoto = products.filter(p => p.active && !p.photo_path).length;
  $: noPrice = products.filter(p => p.active && !(+p.sale_price > 0)).length;
  const d = k => new Date(k+'T12:00:00Z').toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
</script>
<div class="az-head"><div><h1>Tableau de bord</h1><p>{new Date().toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'})}</p></div><button class="b go" on:click={() => go('new')} disabled={!products.some(p => p.active)}><Ic n="plus"/>Nouvelle vente</button></div>
{#if !products.length}<div class="al in"><span>Le catalogue est vide : la boutique affiche « La collection arrive ». Ajoutez votre premier produit pour commencer à vendre.</span><button class="b sm gold" on:click={() => go('go', 'products')}>Ajouter un produit</button></div>{/if}
<div class="kp">
  <button class="kpb" on:click={() => go('go', 'sales')}><span>À traiter</span><b class="big">{received.length}</b><small class="mu">Nouvelles demandes</small></button>
  <button class="kpb" on:click={() => go('go', 'sales')}><span>En retard</span><b class="big" class:am={late.length}>{late.length}</b><small class="mu">Date de remise dépassée</small></button>
  <button class="kpb" on:click={() => go('go', 'sales')}><span>Prêtes</span><b class="big" class:ok={ready.length}>{ready.length}</b><small class="mu">Client à prévenir</small></button>
  <button class="kpb" on:click={() => go('go', 'finance')}><span>Reste à encaisser</span><b class="big">{da(due)}</b><small class="mu">Ventes confirmées</small></button>
</div>
<div class="g2">
  <section class="pn"><h2>À faire maintenant</h2>
    {#each todo as s (s.id)}<button class="li" on:click={() => go('open', s.id)}><b>{s.client_name}</b><span class="n">{da(saleTotals(s).total)}</span><small class="mu">{s.code} · {s.lines.map(l => l.title).join(', ')}</small><small class={isLate(s) ? 'am' : s.live_stage === 'ready' ? 'ok' : 'mu'}>{isLate(s) ? 'En retard' : stageName(s.live_stage)}</small></button>
    {:else}<p class="em">Rien en attente.</p>{/each}
  </section>
  <div>
    <section class="pn"><h2>Ce mois-ci</h2><dl class="mo"><dt>Ventes confirmées ({month.count})</dt><dd>{da(month.total)}</dd><dt>Part de l’atelier debieb</dt><dd>{da(month.workshop)}</dd><dt class="t">Marge brute AUTHENTIC</dt><dd class="t" class:ko={month.margin < 0}>{da(month.margin)}</dd></dl></section>
    <section class="pn"><h2>Ventes sur 14 jours</h2><div class="bars" role="img" aria-label="Ventes confirmées par jour, maximum {da(Math.max(...days.map(x => x.total)))}">{#each days as x}<i class:z={!x.total} style="height:{Math.max(1.5, x.total / top * 100)}%" title="{d(x.day)} : {da(x.total)}"></i>{/each}</div><div class="bx"><span>{d(days[0].day)}</span><span>{d(days.at(-1).day)}</span></div></section>
    {#if noPhoto || noPrice || !settings.workshop_link}<section class="pn"><h2>À compléter</h2>
      {#if noPhoto}<button class="li" on:click={() => go('go', 'products')}><b>{noPhoto} produit{noPhoto > 1 ? 's' : ''} sans photo</b><small class="mu">Produits</small></button>{/if}
      {#if noPrice}<button class="li" on:click={() => go('go', 'products')}><b>{noPrice} produit{noPrice > 1 ? 's' : ''} sans prix, affiché{noPrice > 1 ? 's' : ''} « sur devis »</b><small class="mu">Produits</small></button>{/if}
      {#if !settings.workshop_link}<button class="li" on:click={() => go('go', 'setup')}><b>Liaison avec l’atelier désactivée</b><small class="mu">Réglages</small></button>{/if}</section>{/if}
  </div>
</div>
