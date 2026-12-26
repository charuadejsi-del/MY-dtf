<script>
  import { createEventDispatcher } from 'svelte';
  import { call, frError } from '../../lib/authenticData.js';
  export let settings = {}, services = [];
  const go = createEventDispatcher();
  let link = !!settings.workshop_link, price = settings.price_per_meter ?? 0, service = settings.service_id || services[0]?.id || '', phone = '', busy = false, error = '';
  async function save() { if (busy) return; busy = true; error = ''; try { await call('authentic_settings_save', {p_link: link, p_price_per_meter: +price || 0, p_service: service || null, p_phone: phone || null}); go('done', 'Réglages enregistrés.'); } catch (e) { error = frError(e); } finally { busy = false; } }
</script>
<div class="az-head"><div><h1>Réglages</h1><p>Liaison avec l’atelier et valeurs proposées par défaut.</p></div></div>
<form class="pn" style="max-width:760px" on:submit|preventDefault={save}><h2>Atelier debieb Graphic</h2>{#if error}<div class="al ko" role="alert">{error}</div>{/if}
  <label class="ck"><input type="checkbox" bind:checked={link}/>Envoyer les ventes confirmées à l’atelier</label>
  <p class="mu" style="margin:6px 0 18px">{link ? 'Chaque vente confirmée crée une commande normale dans debieb Graphic, au nom du client « AUTHENTIC ». L’équipe la voit et l’imprime, sans accès à cet espace ni aux prix de vente.' : 'Les ventes restent dans cet espace. Vous changez les étapes vous-même.'}</p>
  <div class="fg">{#if link && !settings.client_id}<label class="full">Téléphone du client « AUTHENTIC » dans debieb Graphic <small>10 chiffres, non utilisé par un autre client</small><input type="tel" required bind:value={phone} placeholder="0551510339"/></label>{/if}<label>Prix atelier au mètre (DA)<input type="number" min="0" step="0.01" bind:value={price}/></label><label>Service d’impression habituel <small>avec une machine active</small><select bind:value={service}>{#each services as s}<option value={s.id}>{s.name}</option>{/each}</select></label></div>
  <button class="b go" style="margin-top:18px" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></form>
<section class="pn" style="max-width:760px"><h2>Qui peut entrer ici</h2><p>Seuls les comptes administrateurs. Gérants, designers, imprimeurs, comptoir et livreurs sont refusés par la base de données elle-même. Sur un ordinateur relié à une machine, cet espace n’apparaît pas, même pour un administrateur.</p></section>
