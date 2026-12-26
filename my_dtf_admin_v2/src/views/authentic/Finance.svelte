<script>
  import { createEventDispatcher } from 'svelte';
  import { formatDzd as da, finance, workshopAccount, isSold, saleTotals, dayKey, csv } from '../../lib/authentic.js';
  export let sales = [];
  const go = createEventDispatcher(), M = {cash: 'Espèces', transfer: 'Virement', other: 'Autre'};
  let month = dayKey(Date.now()).slice(0, 7);
  $: f = finance(sales, month || dayKey(Date.now()).slice(0, 7)); $: w = workshopAccount(sales);
  $: debts = sales.filter(s => isSold(s) && saleTotals(s).due > 0);
  function save() {
    const rows = [['Vente', 'Date', 'Client', 'Total', 'Encaissé', 'Reste', 'Part atelier', 'Marge'], ...sales.filter(s => isSold(s) && dayKey(s.confirmed_at || s.created_at).startsWith(month)).map(s => { const t = saleTotals(s); return [s.code, dayKey(s.confirmed_at || s.created_at), s.client_name, t.total, t.paid, t.due, t.workshop, t.margin]; })];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(rows)], {type: 'text/csv;charset=utf-8'})); a.download = 'AUTHENTIC-'+month+'.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
</script>
<div class="az-head"><div><h1>Finances</h1><p>Comptabilité propre à AUTHENTIC, séparée de la caisse debieb Graphic.</p></div><div class="row"><input type="month" style="width:180px" bind:value={month} aria-label="Mois"/><button class="b" on:click={save} disabled={!f.count}>Exporter en CSV</button></div></div>
<div class="kp"><div><span>Ventes confirmées</span><b class="big">{da(f.total)}</b><small class="mu">{f.count} vente{f.count > 1 ? 's' : ''}</small></div><div><span>Encaissé dans le mois</span><b class="big ok">{da(f.collected)}</b><small class="mu">{f.payments.length} paiement{f.payments.length > 1 ? 's' : ''}</small></div><div><span>Part de l’atelier</span><b class="big">{da(f.workshop)}</b><small class="mu">Impression, montage, pressage, boîtes</small></div><div><span>Marge brute</span><b class="big" class:ko={f.margin < 0}>{da(f.margin)}</b><small class="mu">Avant vos autres frais</small></div></div>
<div class="g2"><div>
  <section class="pn"><h2>Par produit</h2>{#if f.products.length}<div class="ts"><table><thead><tr><th>Produit</th><th class="r">Quantité</th><th class="r">Ventes</th><th class="r">Marge estimée</th></tr></thead><tbody>{#each f.products as p}<tr><td>{p.title}<br/><small class="mu">{p.sku}</small></td><td class="r n">{p.quantity}</td><td class="r n">{da(p.total)}</td><td class="r n" class:ko={p.total < p.cost}>{da(p.total - p.cost)}</td></tr>{/each}</tbody></table></div>{:else}<p class="em">Aucune vente confirmée ce mois-ci.</p>{/if}</section>
  <section class="pn"><h2>Paiements reçus</h2>{#each f.payments as p (p.id)}<div class="li"><b>{p.client}</b><span class="n">{da(p.amount)}</span><small class="mu">{p.code} · {M[p.method]}</small><small class="mu">{new Date(p.at).toLocaleDateString('fr-FR')}</small></div>{:else}<p class="em">Aucun paiement ce mois-ci.</p>{/each}</section></div>
  <div><section class="pn"><h2>Compte avec debieb Graphic</h2><dl class="mo"><dt>Commandes envoyées</dt><dd>{w.orders}</dd><dt>Facturé par l’atelier</dt><dd>{da(w.billed)}</dd><dt>Déjà réglé</dt><dd>{da(w.paid)}</dd><dt class="t">AUTHENTIC doit</dt><dd class="t" class:am={w.due > 0}>{da(w.due)}</dd></dl><p class="mu" style="margin-top:12px">Le règlement s’enregistre dans debieb Graphic, sur le client « AUTHENTIC ».</p></section>
  <section class="pn"><h2>Clients à relancer</h2>{#each debts as s (s.id)}<button class="li" on:click={() => go('open', s.id)}><b>{s.client_name}</b><span class="am n">{da(saleTotals(s).due)}</span><small class="mu">{s.code}</small></button>{:else}<p class="em">Aucun reste à payer.</p>{/each}</section></div></div>
