<script>
  import { createEventDispatcher, onMount } from 'svelte';
  import { formatDzd as da, customers, unitCost, promisedIso, dayKey } from '../../lib/authentic.js';
  import { call, frError } from '../../lib/authenticData.js';
  import Ic from './Ic.svelte';
  export let products = [], sales = [], settings = {};
  const go = createEventDispatcher(), request = crypto.randomUUID();
  const active = products.filter(p => p.active), known = customers(sales).slice(0, 200);
  const blank = () => ({k: crypto.randomUUID(), product_id: active[0]?.id || '', quantity: 1, unit_price: active[0]?.sale_price ?? 0, color: '', size: '', note: ''});
  let dlg, name = '', phone = '', promised = '', note = '', lines = [blank()], busy = false, error = '';
  onMount(() => dlg.showModal());
  const prod = id => active.find(p => p.id === id);
  function pick(l) { const p = prod(l.product_id); l.unit_price = p?.sale_price ?? 0; l.color = ''; l.size = ''; lines = lines; }
  function chosen() { const c = known.find(x => x.name === name); if (c && !phone) phone = c.phone; }
  $: total = lines.reduce((a, l) => a + (+l.quantity || 0) * (+l.unit_price || 0), 0);
  $: cost = lines.reduce((a, l) => a + (+l.quantity || 0) * (prod(l.product_id) ? unitCost(prod(l.product_id), settings.price_per_meter) : 0), 0);
  async function save() {
    if (busy) return; busy = true; error = '';
    try { go('created', await call('authentic_sale_create', {p_request: request, p_client_name: name, p_client_phone: phone, p_note: note, p_promised: promisedIso(promised),
      p_lines: lines.map(l => ({product_id: l.product_id, quantity: +l.quantity, unit_price: +l.unit_price, color: l.color, size: l.size, note: l.note}))})); }
    catch (e) { error = frError(e); } finally { busy = false; }
  }
</script>
<dialog bind:this={dlg} aria-labelledby="az-new" on:close={() => go('close')}>
  <div class="dh"><h2 id="az-new">Nouvelle vente</h2><button class="b sm" aria-label="Fermer" on:click={() => dlg.close()}><Ic n="x"/></button></div>
  <form class="db" on:submit|preventDefault={save}>
    {#if error}<div class="al ko" role="alert">{error}</div>{/if}
    {#if !active.length}<div class="al in">Ajoutez d’abord un produit actif au catalogue.</div>{:else}
    <div class="fg"><label>Client<input bind:value={name} on:change={chosen} list="az-cli" required minlength="2" maxlength="180" autocomplete="off"/><datalist id="az-cli">{#each known as c}<option value={c.name}>{c.phone}</option>{/each}</datalist></label><label>Téléphone<input type="tel" bind:value={phone} maxlength="40"/></label><label>Date de remise<input type="date" bind:value={promised} min={dayKey(Date.now())}/></label></div>
    {#each lines as l, i (l.k)}{@const p = prod(l.product_id)}<div class="nl"><div class="bt"><h3>Article {i + 1}</h3>{#if lines.length > 1}<button type="button" class="lk ko" on:click={() => lines = lines.filter(x => x !== l)}>Retirer</button>{/if}</div>
      <div class="fg"><label class="full">Produit<select bind:value={l.product_id} on:change={() => pick(l)}>{#each active as x}<option value={x.id}>{x.title} · {x.sku}</option>{/each}</select></label><label>Quantité<input type="number" min="1" max="100000" step="1" required bind:value={l.quantity}/></label><label>Prix unitaire (DA)<input type="number" min="0" step="0.01" required bind:value={l.unit_price}/></label>
        {#if p?.colors?.length}<label>Couleur<select bind:value={l.color}><option value="">À préciser</option>{#each p.colors as c}<option>{c}</option>{/each}</select></label>{/if}{#if p?.sizes?.length}<label>Dimensions<select bind:value={l.size}><option value="">À préciser</option>{#each p.sizes as c}<option>{c}</option>{/each}</select></label>{/if}
        <label class="full">Personnalisation<textarea rows="2" maxlength="800" bind:value={l.note} placeholder="Texte à marquer, couleur du marquage, ruban…"></textarea></label></div></div>{/each}
    <button type="button" class="b" style="justify-self:start" disabled={lines.length >= 30} on:click={() => lines = [...lines, blank()]}><Ic n="plus"/>Ajouter un article</button>
    <label>Note interne et instructions générales<textarea rows="2" maxlength="2000" bind:value={note}></textarea></label>
    <section class="pn"><dl class="mo"><dt>Part atelier estimée</dt><dd>{da(cost)}</dd><dt>Marge estimée</dt><dd class:ko={total - cost < 0}>{da(total - cost)}</dd><dt class="t">Total client</dt><dd class="t">{da(total)}</dd></dl></section>
    <button class="b go w" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer la vente'}</button>{/if}
  </form>
</dialog>
