<script>
  import { createEventDispatcher } from 'svelte';
  import { estimateAuthenticQuote, formatDzd } from '../lib/authentic.js';
  export let owner = '';
  const dispatch = createEventDispatcher();
  let quantity = 100;
  let meters = 20;
  let pricePerMeter = 75;
  let mountingPerUnit = 7;
  let pressingPerUnit = 3;
  let boxPerUnit = 5;
  let salePrice = 5000;
  $: quote = estimateAuthenticQuote({quantity,meters,pricePerMeter,mountingPerUnit,pressingPerUnit,boxPerUnit,salePrice});
</script>

<section class="authentic-page" lang="fr" aria-label="Espace AUTHENTIC">
  <header class="authentic-header">
    <div class="brand">
      <div class="mark" aria-hidden="true">A</div>
      <div><strong>AUTHENTIC</strong><small>Gestion commerciale & packaging</small></div>
    </div>
    <div class="actions">
      <span class="user">{owner}</span>
      <button type="button" on:click={() => dispatch('switch')}>⇄ Entreprises</button>
      <button type="button" on:click={() => dispatch('logout')}>Déconnexion</button>
    </div>
  </header>
  <main class="content">
    <div class="intro">
      <span class="eyebrow">DZTICIEN BUSINESS CONNECT · PHASE 1</span>
      <h1>Centre de gestion AUTHENTIC</h1>
      <p>Un espace distinct au sein de ton administration debieb Graphic. Les commandes, paiements et notifications automatiques seront activés après connexion sécurisée du module métier.</p>
    </div>
    <div class="notice" role="status">
      <strong>Intégration en préparation</strong>
      <span>Aucune commande client n'est encore reçue ou envoyée en production par cet écran. Les montants ci-dessous sont une simulation locale et ne modifient aucune caisse.</span>
    </div>
    <div class="tiles">
      <article><div class="tile-icon">▣</div><h2>Boutique & produits</h2><p>Catalogue, personnalisation et prix AUTHENTIC</p><span class="soon">Connexion à développer</span></article>
      <article><div class="tile-icon">▤</div><h2>Commandes clients</h2><p>Réception et validation des achats en ligne</p><span class="soon">Connexion à développer</span></article>
      <article><div class="tile-icon">▧</div><h2>Atelier debieb Graphic</h2><p>Production, métrage, impression et montage</p><span class="soon">Passerelle à développer</span></article>
      <article><div class="tile-icon">◈</div><h2>Comptabilité séparée</h2><p>Encaissement au comptoir et sommes à reverser</p><span class="soon">Ledger à développer</span></article>
    </div>
    <div class="estimate-grid">
      <article class="panel">
        <div class="panel-title"><span>01</span><div><h2>Simulateur de commande</h2><p>Exemple modifiable — aucune sauvegarde</p></div></div>
        <div class="fields">
          <label>Nombre de boîtes <input type="number" min="0" step="1" bind:value={quantity}/></label>
          <label>Métrage d'impression <input type="number" min="0" step="0.01" bind:value={meters}/></label>
          <label>Prix d'impression / mètre (DA) <input type="number" min="0" step="0.01" bind:value={pricePerMeter}/></label>
          <label>Montage / boîte (DA) <input type="number" min="0" step="0.01" bind:value={mountingPerUnit}/></label>
          <label>Pressage / boîte (DA) <input type="number" min="0" step="0.01" bind:value={pressingPerUnit}/></label>
          <label>Boîte et matières / unité (DA) <input type="number" min="0" step="0.01" bind:value={boxPerUnit}/></label>
          <label class="full">Prix total facturé au client (DA) <input type="number" min="0" step="0.01" bind:value={salePrice}/></label>
        </div>
      </article>
      <article class="panel summary">
        <div class="panel-title"><span>02</span><div><h2>Répartition indicative</h2><p>Montants calculés depuis les champs de gauche</p></div></div>
        <dl>
          <div><dt>Impression</dt><dd>{formatDzd(quote.printing)}</dd></div>
          <div><dt>Montage</dt><dd>{formatDzd(quote.mounting)}</dd></div>
          <div><dt>Pressage</dt><dd>{formatDzd(quote.pressing)}</dd></div>
          <div><dt>Boîtes & matières</dt><dd>{formatDzd(quote.boxes)}</dd></div>
          <div class="highlight dg"><dt>Part facturable debieb Graphic</dt><dd>{formatDzd(quote.debiebPart)}</dd></div>
          <div class="highlight auth"><dt>Marge brute indicative AUTHENTIC</dt><dd>{formatDzd(quote.authenticGrossMargin)}</dd></div>
          {#if quote.deficit > 0}<div class="warning"><dt>Déficit estimé</dt><dd>{formatDzd(quote.deficit)}</dd></div>{/if}
          <div class="total"><dt>Prix total client</dt><dd>{formatDzd(quote.salePrice)}</dd></div>
        </dl>
        <p class="disclaimer">Le montant AUTHENTIC correspond à une marge brute avant ses propres charges. Ce simulateur n'enregistre ni vente, ni paiement, ni transfert financier.</p>
      </article>
    </div>
    <div class="flow">
      <h2>Parcours automatique prévu</h2>
      <div class="flow-items"><span>Client AUTHENTIC</span><b>→</b><span>Commande validée</span><b>→</b><span>Production debieb</span><b>→</b><span>Notification prêt</span><b>→</b><span>Retrait & paiement</span><b>→</b><span>Répartition comptable</span></div>
    </div>
  </main>
</section>

<style>
  .authentic-page { min-height:100vh; background:radial-gradient(circle at 95% 0%,#D7B66B12,transparent 34%),#0B120E; color:#EEF4F0; }
  .authentic-header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; padding:15px max(22px,calc((100% - 1260px)/2)); background:#101813; border-bottom:1px solid #39412F; }
  .brand { display:flex; align-items:center; gap:12px; }
  .brand strong { font-size:22px; letter-spacing:1px; }
  .brand small { display:block; font-size:12px; color:#D5BD88; }
  .mark { border:2px solid #D7B66B; border-radius:11px; font-weight:900; color:#F1D088; font-size:27px; width:44px; height:44px; display:grid; place-items:center; }
  .actions { display:flex; flex-wrap:wrap; gap:10px; align-items:center; }
  .actions button { padding:9px 12px; border:1px solid #52614B; border-radius:10px; background:#1A261C; }
  .actions button:hover { border-color:#D7B66B; }
  .user { color:#A6B7AD; font-size:13px; }
  .content { max-width:1280px; margin:auto; padding:30px 22px 50px; }
  .eyebrow { letter-spacing:1.6px; font-size:12px; color:#D7B66B; font-weight:800; }
  .intro h1 { font-size:clamp(24px,3vw,33px); margin:7px 0; }
  .intro p { color:#A6B7AD; max-width:830px; }
  .notice { margin:22px 0; display:flex; gap:10px; flex-wrap:wrap; padding:14px 17px; border:1px solid #8A7140; border-radius:12px; background:#281F1033; }
  .notice strong { color:#E9C87D; }
  .notice span { color:#D3C5AA; }
  .tiles { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:13px; }
  .tiles article,.panel,.flow { background:#131C17; border:1px solid #283B2D; border-radius:16px; padding:19px; }
  .tiles h2 { font-size:16px; margin:7px 0; }
  .tiles p { color:#A6B7AD; font-size:13px; min-height:40px; }
  .tile-icon { font-size:24px; color:#D7B66B; }
  .soon { display:inline-block; margin-top:14px; color:#E9C87D; font-size:12px; }
  .estimate-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; margin-top:20px; }
  .panel-title { display:flex; gap:12px; align-items:center; margin-bottom:18px; }
  .panel-title>span { border:1px solid #D7B66B; border-radius:10px; color:#D7B66B; padding:8px; font-size:13px; }
  .panel-title h2 { font-size:18px; }
  .panel-title p { color:#A6B7AD; font-size:12px; }
  .fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:15px; }
  label { color:#C2D1C5; font-size:13px; }
  input { margin-top:7px; background:#0D1510; color:#FFF; border:1px solid #37503B; border-radius:9px; padding:11px; width:100%; font-size:16px; }
  input:focus { outline:2px solid #D7B66B; }
  .full { grid-column:1 / -1; }
  dl { margin:0; }
  dl div { display:flex; align-items:center; justify-content:space-between; gap:15px; padding:10px 5px; border-bottom:1px solid #283B2D; }
  dt { color:#BCCBBE; }
  dd { margin:0; font-weight:800; text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .highlight { border-radius:8px; padding:13px 10px; margin-top:8px; }
  .dg { background:#2FA46323; } .dg dd { color:#6CD89A; }
  .auth { background:#D7B66B20; } .auth dd { color:#E9C87D; }
  .warning { color:#FF9F9F; } .warning dt,.warning dd { color:#FF9F9F; }
  .total { font-size:18px; margin-top:8px; }
  .disclaimer { font-size:12px; color:#A6B7AD; margin-top:16px; line-height:1.7; }
  .flow { margin-top:20px; }
  .flow h2 { font-size:17px; margin-bottom:15px; }
  .flow-items { display:flex; gap:9px; align-items:center; flex-wrap:wrap; }
  .flow-items span { border:1px solid #48604B; border-radius:9px; padding:9px 11px; font-size:13px; }
  .flow-items b { color:#D7B66B; }
  @media(max-width:920px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr));}.estimate-grid{grid-template-columns:1fr;}}
  @media(max-width:530px){.tiles{grid-template-columns:1fr;}.fields{grid-template-columns:1fr;}.actions{width:100%;}.user{display:none;}.flow-items b{display:none;}}
</style>
