<script>
  // Dans la fiche d'une commande née d'un objet : les fichiers du client, pour le designer et l'imprimeur aussi.
  import { rpc } from '../lib/sb.js';
  import ObjectFiles from './ObjectFiles.svelte';
  export let o; let d = null, n = 0;
  async function load(id) { const s = ++n; d = null; try { const r = await rpc('dtf_object_order_files', { p_order: id }); if (s === n) d = r; } catch (_) { /* autres commandes : rien à montrer */ } }
  async function again() { const i = id; try { const r = await rpc('dtf_object_order_files', { p_order: i }); if (i === id && r) d = r; } catch (_) { /* la prochaine ouverture relira */ } }
  $: id = o?.order_type === 'products' ? o.id : null; $: if (id) load(id);
</script>
{#if id && d}<ObjectFiles o={d} on:change={again}/>{/if}
