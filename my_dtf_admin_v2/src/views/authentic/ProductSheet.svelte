<script>
  import { createEventDispatcher, onDestroy, onMount } from 'svelte';
  import { formatDzd as da, unitCost, optionList } from '../../lib/authentic.js';
  import { photoUrl, shrinkPhoto, uploadPhoto, saveProduct, frError } from '../../lib/authenticData.js';
  import Ic from './Ic.svelte';
  export let product = {}, products = [], settings = {}, cats = [];
  const go = createEventDispatcher(), DEF = ['Boîtes personnalisées', 'Coffrets', 'Rubans', 'Étiquettes', 'Sacs', 'Packaging', 'Autres'];
  let id = product.id || null, dlg, busy = false, error = '', step = '';
  let f = {sku: '', title: '', description: '', category: 'Boîtes personnalisées', unit: 'pièce', sale_price: 0, box_cost: 0, mounting_price: 0, pressing_price: 0, meters_per_unit: 0, active: true, featured: false, ...product};
  if (!id) { let n = products.length + 1; const used = new Set(products.map(p => p.sku)); while (used.has('AUT-'+String(n).padStart(3, '0'))) n++; f.sku = 'AUT-'+String(n).padStart(3, '0'); }
  let colors = (product.colors || []).join(', '), sizes = (product.sizes || []).join(', ');
  let photos = [product.photo_path, ...(product.gallery || [])].filter(Boolean).map(path => ({path, url: photoUrl(path)}));
  onMount(() => dlg.showModal());
  onDestroy(() => photos.forEach(p => p.blob && URL.revokeObjectURL(p.url)));
  $: cost = unitCost(f, settings.price_per_meter); $: margin = (+f.sale_price || 0) - cost;
  async function add(e) {
    const chosen = [...e.currentTarget.files]; e.currentTarget.value = ''; error = '';
    for (const file of chosen) { if (photos.length >= 10) { error = '10 photos au maximum.'; break; } try { const blob = await shrinkPhoto(file); photos = [...photos, {blob, url: URL.createObjectURL(blob)}]; } catch (x) { error = file.name+' : '+frError(x); } }
  }
  const first = p => photos = [p, ...photos.filter(x => x !== p)];
  async function save() {
    if (busy) return; busy = true; error = '';
    const num = v => Math.max(0, +v || 0);
    const body = {sku: f.sku.trim().toUpperCase(), title: f.title.trim(), description: (f.description || '').trim(), category: f.category.trim() || 'Autres', unit: f.unit.trim() || 'pièce', sale_price: num(f.sale_price), box_cost: num(f.box_cost), mounting_price: num(f.mounting_price), pressing_price: num(f.pressing_price), meters_per_unit: num(f.meters_per_unit), featured: !!f.featured, colors: optionList(colors), sizes: optionList(sizes)};
    try {
      // Un nouveau produit reste masqué tant que ses photos ne sont pas toutes envoyées.
      if (!id) { step = 'Création du produit…'; id = (await saveProduct(null, {...body, active: false})).id; }
      let n = 0; for (const p of photos) { n++; if (!p.path) { step = 'Photo '+n+' sur '+photos.length+'…'; p.path = await uploadPhoto(id, p.blob); } }
      step = 'Enregistrement…'; const paths = photos.map(p => p.path);
      await saveProduct(id, {...body, active: !!f.active, photo_path: paths[0] || null, gallery: paths.slice(1)});
      go('done', f.active ? 'Produit enregistré et publié sur la boutique.' : 'Produit enregistré, masqué de la boutique.');
    } catch (e) { error = frError(e); } finally { busy = false; step = ''; }
  }
</script>
<dialog bind:this={dlg} aria-labelledby="az-prod" on:close={() => go('close')} on:cancel={e => { if (busy) e.preventDefault(); }}>
  <div class="dh"><h2 id="az-prod">{product.id ? 'Modifier le produit' : 'Nouveau produit'}</h2><button class="b sm" aria-label="Fermer" disabled={busy} on:click={() => dlg.close()}><Ic n="x"/></button></div>
  <form class="db" on:submit|preventDefault={save}>
    {#if error}<div class="al ko" role="alert">{error}</div>{/if}
    <section class="pn"><h2>Photos</h2><div class="ph">{#each photos as p, i (p.url)}<figure><img src={p.url} alt="Photo {i + 1}"/><div class="bt">{#if i}<button type="button" class="lk" on:click={() => first(p)}>Principale</button>{:else}<small>Principale</small>{/if}<button type="button" class="lk ko" aria-label="Retirer la photo {i + 1}" on:click={() => photos = photos.filter(x => x !== p)}><Ic n="x"/></button></div></figure>{/each}{#if photos.length < 10}<label class="add"><input type="file" accept="image/jpeg,image/png,image/webp" multiple on:change={add}/><span>Ajouter des photos</span></label>{/if}</div><p class="mu" style="margin-top:12px">Les photos du téléphone sont allégées automatiquement.</p></section>
    <section class="pn"><h2>Présentation</h2><div class="fg"><label class="full">Nom<input required minlength="2" maxlength="180" bind:value={f.title}/></label><label>Référence<input required minlength="2" maxlength="60" bind:value={f.sku}/></label><label>Catégorie<input required maxlength="80" list="az-cat" bind:value={f.category}/><datalist id="az-cat">{#each [...new Set([...cats, ...DEF])] as c}<option value={c}></option>{/each}</datalist></label><label>Unité<input maxlength="40" bind:value={f.unit}/></label><label class="full">Description<textarea rows="4" maxlength="4000" bind:value={f.description}></textarea></label>
      <label class="full">Couleurs proposées <small>séparées par des virgules</small><input bind:value={colors} placeholder="Bordeaux, Noir, Blanc"/></label><label class="full">Dimensions proposées <small>séparées par des virgules</small><input bind:value={sizes} placeholder="24 × 16 × 6 cm, 31 × 23 × 8 cm"/></label></div></section>
    <section class="pn"><h2>Prix et marge, par {f.unit || 'pièce'}</h2><div class="fg"><label>Prix de vente (DA) <small>0 = sur devis</small><input type="number" min="0" step="0.01" bind:value={f.sale_price}/></label><label>Boîte et matières (DA)<input type="number" min="0" step="0.01" bind:value={f.box_cost}/></label><label>Montage (DA)<input type="number" min="0" step="0.01" bind:value={f.mounting_price}/></label><label>Pressage (DA)<input type="number" min="0" step="0.01" bind:value={f.pressing_price}/></label><label>Film imprimé (mètres)<input type="number" min="0" step="0.0001" bind:value={f.meters_per_unit}/></label></div>
      <dl class="mo" style="margin-top:16px"><dt>Part de l’atelier, film à {da(settings.price_per_meter || 0)} le mètre</dt><dd>{da(cost)}</dd><dt class="t">Marge AUTHENTIC</dt><dd class="t" class:ko={margin < 0} class:ok={margin > 0}>{da(margin)}{+f.sale_price > 0 ? ' · '+Math.round(margin / f.sale_price * 100)+' %' : ''}</dd></dl></section>
    <section class="pn"><label class="ck"><input type="checkbox" bind:checked={f.active}/>Visible sur la boutique</label><label class="ck"><input type="checkbox" bind:checked={f.featured}/>Produit vedette, mis en avant sur l’accueil</label></section>
    <button class="b go w" disabled={busy}>{busy ? step || 'Un instant…' : 'Enregistrer le produit'}</button>
  </form>
</dialog>
