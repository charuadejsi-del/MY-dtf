<script>
  import { createEventDispatcher } from 'svelte';
  import { formatDzd as da, unitCost, foldText } from '../../lib/authentic.js';
  import { photoUrl } from '../../lib/authenticData.js';
  import ProductSheet from './ProductSheet.svelte';
  import Ic from './Ic.svelte';
  export let products = [], settings = {};
  const go = createEventDispatcher();
  let q = '', show = 'active', cat = '', edit = null;
  $: cats = [...new Set(products.map(p => p.category).filter(Boolean))];
  $: list = products.filter(p => (show === 'all' || (show === 'active') === p.active) && (!cat || p.category === cat) && foldText(p.title+' '+p.sku+' '+p.category).includes(foldText(q)));
</script>
<div class="az-head"><div><h1>Produits</h1><p>Chaque produit actif est publié sur la boutique en une à deux minutes.</p></div><button class="b go" on:click={() => edit = {}}><Ic n="plus"/>Ajouter un produit</button></div>
<div class="tb"><input type="search" bind:value={q} placeholder="Nom, référence ou catégorie" aria-label="Rechercher un produit"/><div class="ch">{#each [['active', 'Actifs'], ['off', 'Masqués'], ['all', 'Tous']] as [k, n]}<button aria-pressed={show === k} on:click={() => show = k}>{n}</button>{/each}</div></div>
{#if cats.length > 1}<div class="ch" style="margin-bottom:18px"><button aria-pressed={!cat} on:click={() => cat = ''}>Toutes</button>{#each cats as c}<button aria-pressed={cat === c} on:click={() => cat = c}>{c}</button>{/each}</div>{/if}
{#if list.length}<div class="pg">{#each list as p (p.id)}{@const m = +p.sale_price - unitCost(p, settings.price_per_meter)}
  <button class="pc" class:off={!p.active} on:click={() => edit = p}><span class="im">{#if p.photo_path}<img src={photoUrl(p.photo_path)} alt="" loading="lazy" decoding="async"/>{:else}<Ic n="photo"/>{/if}{#if p.featured}<span class="tg">Vedette</span>{:else if !p.active}<span class="tg">Masqué</span>{/if}</span>
    <div class="tx"><b>{p.title}</b><small class="mu">{p.sku} · {p.category}</small><span class="bt"><b class="n">{+p.sale_price > 0 ? da(p.sale_price) : 'Sur devis'}</b><small class="n" class:ko={m < 0} class:ok={m > 0}>{+p.sale_price > 0 ? 'marge '+da(m) : ''}</small></span><small class="mu">{1 * !!p.photo_path + (p.gallery?.length || 0)} photo(s){p.colors?.length ? ' · '+p.colors.length+' couleur(s)' : ''}{p.sizes?.length ? ' · '+p.sizes.length+' dimension(s)' : ''}</small></div></button>{/each}</div>
{:else}<div class="pn em"><p>{products.length ? 'Aucun produit ne correspond.' : 'Aucun produit pour le moment.'}</p><button class="b go" on:click={() => edit = {}}>Ajouter un produit</button></div>{/if}
{#if edit}{#key edit}<ProductSheet product={edit} {products} {settings} {cats} on:close={() => edit = null} on:done={e => { edit = null; go('done', e.detail); }}/>{/key}{/if}
