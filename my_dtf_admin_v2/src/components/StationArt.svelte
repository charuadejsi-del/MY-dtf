<script>
  // Aperçu d'un fichier de commande ; sans image lisible (PSD, TIFF, PDF…), le format du fichier.
  export let list = []; export let size = 46;
  let failed = false, last = null;
  $: first = list.find(i => i.url) || list[0] || null;
  $: if (first?.url !== last) { last = first?.url; failed = false; }
  $: ext = (/\.([a-z0-9]{2,5})$/i.exec(first?.file_name || first?.storage_path || '')?.[1] || '').toUpperCase();
  $: more = list.length > 1 ? list.length : +first?.quantity > 1 ? +first.quantity : 0;
</script>
<span class="a" style="--s:{size}px">
  {#if first?.url && !failed}<img src={first.url} alt="" loading="lazy" decoding="async" on:error={() => failed = true}/>
  {:else}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4"/></svg>{#if ext}<b>{ext}</b>{/if}{/if}
  {#if more && size < 110}<i>{list.length > 1 ? '+' + (more - 1) : '×' + more}</i>{/if}
</span>
<style>
  .a { position: relative; display: grid; place-content: center; justify-items: center; width: var(--s); height: var(--s); flex: none; border-radius: calc(var(--s) * .24); overflow: hidden; color: var(--muted); background: repeating-conic-gradient(#16211B 0 25%, #1E2B24 0 50%) 0 0 / 12px 12px; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
  svg { width: calc(var(--s) * .44); height: calc(var(--s) * .44); } b { font-size: max(9.5px, calc(var(--s) * .13)); font-weight: 700; line-height: 1; letter-spacing: .3px; }
  i { position: absolute; bottom: 2px; inset-inline-end: 2px; font-style: normal; font-size: 10.5px; line-height: 1.4; padding: 0 5px; border-radius: 7px; background: #000B; color: #fff; direction: ltr; }
</style>
