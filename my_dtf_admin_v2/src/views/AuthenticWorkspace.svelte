<script>
  import '../authentic.css';
  import { createEventDispatcher, onMount } from 'svelte';
  import { loadAll, frError } from '../lib/authenticData.js';
  import Ic from './authentic/Ic.svelte';
  import Dashboard from './authentic/Dashboard.svelte';
  import Sales from './authentic/Sales.svelte';
  import SaleSheet from './authentic/SaleSheet.svelte';
  import NewSale from './authentic/NewSale.svelte';
  import Products from './authentic/Products.svelte';
  import Clients from './authentic/Clients.svelte';
  import Finance from './authentic/Finance.svelte';
  import Setup from './authentic/Setup.svelte';
  export let owner = '';
  const dispatch = createEventDispatcher();
  const TABS = [['dash','Tableau de bord','home'],['sales','Ventes','bag'],['products','Produits','box'],['clients','Clients','user'],['finance','Finances','money'],['setup','Réglages','cog']];
  let tab = 'dash', data = {products: [], sales: [], settings: {}, services: []}, ready = false, loading = false, error = '', notice = '', openId = null, creating = false, at = 0, timer;
  $: waiting = data.sales.filter(s => s.live_stage === 'received').length;
  $: current = data.sales.find(s => s.id === openId) || null;
  async function load() {
    if (loading) return; loading = true;
    try { data = await loadAll(); ready = true; error = ''; at = Date.now(); } catch (e) { error = frError(e); } finally { loading = false; }
  }
  function say(m) { notice = m; clearTimeout(timer); timer = setTimeout(() => notice = '', 5000); }
  async function done(e) { say(e.detail || 'Enregistré.'); await load(); }
  // Pas d'interrogation répétée de Supabase : relecture au retour sur la fenêtre, au plus une fois par minute.
  const back = () => { if (!document.hidden && Date.now() - at > 60000) void load(); };
  onMount(() => { void load(); document.addEventListener('visibilitychange', back); return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', back); }; });
</script>

<div class="az" dir="ltr" lang="fr">
  <nav class="az-side" aria-label="Espace AUTHENTIC">
    <div class="az-logo"><Ic n="crown"/>AUTHENTIC</div>
    {#each TABS as [id, name, ic]}<button type="button" aria-current={tab === id ? 'page' : undefined} on:click={() => tab = id}><Ic n={ic}/>{name}{#if id === 'sales' && waiting}<b aria-label="{waiting} à traiter">{waiting}</b>{/if}</button>{/each}
    <div class="sp"></div>
    <button type="button" on:click={load} disabled={loading}><Ic n="sync"/>{loading ? 'Lecture…' : 'Actualiser'}</button>
    <button type="button" on:click={() => dispatch('switch')}><Ic n="swap"/>debieb Graphic</button>
    <button type="button" title={owner} on:click={() => dispatch('logout')}><Ic n="out"/>Déconnexion</button>
  </nav>
  <main class="az-main">
    {#if error}<div class="al ko" role="alert"><span>{error}</span><button class="b sm" on:click={load}>Réessayer</button></div>{/if}
    {#if notice}<div class="al" role="status">{notice}</div>{/if}
    {#if !ready}{#if !error}<p class="em" role="status">Ouverture de l’espace AUTHENTIC…</p>{/if}
    {:else if tab === 'dash'}<Dashboard {...data} on:open={e => openId = e.detail} on:go={e => tab = e.detail} on:new={() => creating = true}/>
    {:else if tab === 'sales'}<Sales sales={data.sales} on:open={e => openId = e.detail} on:new={() => creating = true}/>
    {:else if tab === 'products'}<Products products={data.products} settings={data.settings} on:done={done}/>
    {:else if tab === 'clients'}<Clients sales={data.sales} on:open={e => openId = e.detail}/>
    {:else if tab === 'finance'}<Finance sales={data.sales} on:open={e => openId = e.detail}/>
    {:else}<Setup settings={data.settings} services={data.services} on:done={done}/>{/if}
  </main>
  {#if current}{#key current.id}<SaleSheet sale={current} settings={data.settings} services={data.services} on:done={done} on:close={() => openId = null}/>{/key}{/if}
  {#if creating}<NewSale products={data.products} sales={data.sales} settings={data.settings} on:close={() => creating = false} on:created={async e => { creating = false; await load(); say('Vente enregistrée.'); openId = e.detail; }}/>{/if}
</div>
