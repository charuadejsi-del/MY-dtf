<script>
  import { createEventDispatcher, onMount } from 'svelte';
  import { STAGES, DTF_STATUS, unitLabel, formatDzd as da, saleTotals, stageName, isLate, promisedIso, dayKey, waPhone } from '../../lib/authentic.js';
  import { call, frError, photoUrl } from '../../lib/authenticData.js';
  import { rpc } from '../../lib/sb.js';
  import { manualUpload } from '../../lib/manualUploads.js';
  import { printHtml } from '../../lib/printHtml.js';
  import { receiptHtml } from './receipt.js';
  import Ic from './Ic.svelte';
  export let sale, settings = {}, services = [];
  const go = createEventDispatcher();
  let dlg, busy = false, error = '', progress = '';
  let perMeter = sale.lines.find(l => +l.price_per_meter > 0)?.price_per_meter ?? settings.price_per_meter ?? 0;
  let promised = sale.promised_at ? dayKey(sale.promised_at) : '', files = [], sent = [], draft = null;
  let service = settings.service_id || services[0]?.id || '', artwork = 'ready';
  let pay = '', method = 'cash', payNote = '', payId = crypto.randomUUID(), cancelling = false, reason = '', voiding = null, voidReason = '', debt = false;
  onMount(() => dlg.showModal());
  $: t = saleTotals(sale);
  $: st = sale.live_stage;
  $: at = STAGES.findIndex(x => x[0] === st);
  $: linked = !!settings.workshop_link;
  $: share = sale.lines.reduce((a, l) => a + (+l.meters * (+perMeter || 0)) + +l.mounting_total + +l.pressing_total + +l.boxes_total, 0);
  $: wa = waPhone(sale.client_phone);
  $: stopped = sale.dtf && ['cancelled', 'rejected'].includes(sale.dtf.status);
  const waLink = m => 'https://wa.me/'+wa+'?text='+encodeURIComponent(m);
  async function run(fn, ok) { if (busy) return; busy = true; error = ''; try { await fn(); go('done', ok); } catch (e) { error = frError(e); } finally { busy = false; progress = ''; } }
  function send() {
    return run(async () => {
      if (!files.length) throw Error('Ajoutez au moins un fichier : visuel prêt, logo ou photo de référence.');
      if (!service) throw Error('Aucune machine active pour l’impression.');
      const iso = promisedIso(promised); if (!iso || Date.parse(iso) <= Date.now()) throw Error('Indiquez une date de remise future.');
      await call('authentic_sale_confirm', {p_sale: sale.id, p_price_per_meter: +perMeter || 0, p_promised: iso});
      // Même circuit que le comptoir debieb : fichiers dans R2, puis une seule commande.
      draft ||= await rpc('dtf_manual_begin', {p_client: settings.client_id});
      for (const f of files) { if (sent.includes(f)) continue; await manualUpload(draft, f, p => progress = f.name+' : '+p+' %'); sent = [...sent, f]; }
      progress = 'Création de la commande atelier…';
      await call('authentic_sale_transfer', {p_sale: sale.id, p_draft: draft, p_service: service, p_needs_design: artwork === 'design'});
    }, 'Commande envoyée à debieb Graphic.');
  }
  const confirmOnly = () => run(() => call('authentic_sale_confirm', {p_sale: sale.id, p_price_per_meter: +perMeter || 0, p_promised: promisedIso(promised)}), 'Vente confirmée.');
  const stage = (s, m) => run(() => call('authentic_sale_stage', {p_sale: sale.id, p_stage: s, p_allow_debt: debt}), m);
  const addPay = () => run(async () => { await call('authentic_payment_add', {p_sale: sale.id, p_amount: Math.round(+pay * 100) / 100, p_method: method, p_note: payNote, p_request: payId}); pay = ''; payNote = ''; payId = crypto.randomUUID(); }, 'Paiement enregistré.');
  const M = {cash: 'Espèces', transfer: 'Virement', other: 'Autre'};
  const dt = d => new Date(d).toLocaleString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
</script>
<dialog bind:this={dlg} aria-labelledby="az-sale" on:close={() => go('close')} on:cancel={e => { if (busy) e.preventDefault(); }}>
  <div class="dh"><div><h2 id="az-sale">{sale.client_name}</h2><small class="mu">{sale.code} · {dt(sale.created_at)} · {sale.source === 'authentic_shop' ? 'Boutique en ligne' : 'Vente directe'}</small></div>
    <div class="row"><button class="b sm" on:click={() => printHtml(receiptHtml(sale))}><Ic n="print"/>Reçu</button><button class="b sm" aria-label="Fermer" disabled={busy} on:click={() => dlg.close()}><Ic n="x"/></button></div></div>
  <div class="db">
    {#if error}<div class="al ko" role="alert">{error}</div>{/if}
    {#if st === 'cancelled'}<div class="al ko">Vente annulée{sale.cancel_reason ? ' : '+sale.cancel_reason : ''}</div>
    {:else}<ol class="stp">{#each STAGES as [, n], i}<li class:on={i <= at} aria-current={i === at ? 'step' : undefined}>{n}</li>{/each}</ol>{/if}
    {#if isLate(sale)}<div class="al in">La date de remise promise est dépassée.</div>{/if}
    {#if stopped}<div class="al ko">L’atelier a annulé la commande MD{sale.dtf.code}. Vous pouvez la renvoyer ou annuler la vente.</div>{/if}

    <section class="pn"><div class="bt"><div><b>{sale.client_phone || 'Sans téléphone'}</b><br/><small class="mu">{sale.promised_at ? 'Remise prévue le '+new Date(sale.promised_at).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'}) : 'Aucune date de remise'}</small></div>
      {#if wa}<div class="row"><a class="b sm" href="tel:+{wa}">Appeler</a><a class="b sm" target="_blank" rel="noopener" href={waLink(st === 'ready' ? 'Bonjour '+sale.client_name+', votre commande AUTHENTIC '+sale.code+' est prête.'+(t.due > 0 ? ' Montant à régler : '+da(t.due)+'.' : '') : 'Bonjour '+sale.client_name+', à propos de votre commande AUTHENTIC '+sale.code+' : ')}><Ic n="chat"/>{st === 'ready' ? 'Prévenir : prête' : 'WhatsApp'}</a></div>{/if}</div>
      {#if sale.note}<p class="pre" style="margin-top:12px">{sale.note}</p>{/if}</section>

    <section class="pn"><h2>Articles</h2>
      {#each sale.lines as l (l.id)}<div class="ln"><span class="im">{#if l.photo_path}<img src={photoUrl(l.photo_path)} alt="" loading="lazy"/>{:else}<Ic n="box"/>{/if}</span><div><b>{l.title}</b><br/><small class="mu">{l.quantity} {unitLabel(l.quantity, l.unit)} · {[l.sku, l.color, l.size].filter(Boolean).join(' · ')}</small>{#if l.notes}<p class="pre">{l.notes}</p>{/if}</div><b class="n">{da(l.sale_total)}</b></div>{/each}</section>

    {#if st === 'received' || st === 'confirmed'}
      <form class="pn" on:submit|preventDefault={linked ? send : confirmOnly}><h2>{linked ? 'Confirmer et envoyer à l’atelier' : st === 'received' ? 'Confirmer la vente' : 'Mettre à jour la vente'}</h2>
        <div class="fg"><label>Date de remise<input type="date" bind:value={promised} min={dayKey(Date.now())} required={linked}/></label><label>Prix atelier au mètre (DA)<input type="number" min="0" step="0.01" bind:value={perMeter}/></label>
        {#if linked}<label>Service d’impression<select bind:value={service} required>{#each services as s}<option value={s.id}>{s.name}</option>{/each}</select></label>
          <label class="full">Fichiers pour l’atelier <small>TIFF, PNG, PDF, PSD, AI, JPG ou WEBP. Au moins un.</small><input type="file" multiple disabled={!!draft} accept=".tif,.tiff,.png,.pdf,.psd,.ai,.jpg,.jpeg,.webp" on:change={e => files = [...e.currentTarget.files]}/></label>
          <div class="full row" role="radiogroup" aria-label="État du fichier"><label class="ck"><input type="radio" bind:group={artwork} value="ready"/>Fichier prêt : direct à l’impression</label><label class="ck"><input type="radio" bind:group={artwork} value="design"/>À concevoir : chez le designer</label></div>{/if}</div>
        <dl class="mo" style="margin:16px 0"><dt>Part de l’atelier</dt><dd>{da(share)}</dd><dt class="t">Marge AUTHENTIC</dt><dd class="t" class:ko={t.total - share < 0}>{da(t.total - share)}</dd></dl>
        {#if !share}<p class="am" style="margin-bottom:12px">La part de l’atelier est à 0 DA : vérifiez les coûts du produit.</p>{/if}
        {#if linked}<p class="mu" style="margin-bottom:12px">L’atelier verra le produit, la quantité, les fichiers et les instructions. Jamais le client, le prix de vente ni la marge.</p>{/if}
        <button class="b go w" disabled={busy}>{busy ? progress || 'Un instant…' : linked ? 'Confirmer et envoyer' : st === 'received' ? 'Confirmer la vente' : 'Enregistrer'}</button></form>
      {#if st === 'confirmed' && !linked}<button class="b" disabled={busy} on:click={() => stage('in_production', 'Vente passée en fabrication.')}>Passer en fabrication</button>{/if}
    {/if}

    {#if sale.dtf && !stopped}<section class="pn"><div class="bt"><div><h2>Atelier debieb Graphic</h2><small class="mu">Commande MD{sale.dtf.code}, suivie automatiquement</small></div><span class="tg">{DTF_STATUS[sale.dtf.status] || sale.dtf.status}</span></div></section>
    {:else if st === 'in_production'}<div class="row"><button class="b go" disabled={busy} on:click={() => stage('ready', 'Vente prête.')}>Marquer prête</button><button class="b" disabled={busy} on:click={() => stage('confirmed', 'Vente revenue à « Confirmée ».')}>Revenir en arrière</button></div>{/if}

    <section class="pn"><h2>Argent</h2><dl class="mo"><dt>Prix de vente</dt><dd>{da(t.total)}</dd><dt>Encaissé</dt><dd class="ok">{da(t.paid)}</dd><dt class="t">Reste à payer</dt><dd class="t" class:am={t.due > 0}>{da(t.due)}</dd>{#if st !== 'received'}<dt>Part de l’atelier{sale.dtf && !stopped ? '' : ' (estimée)'}</dt><dd>{da(t.workshop)}</dd><dt>Marge brute AUTHENTIC</dt><dd class:ko={t.margin < 0}>{da(t.margin)}</dd>{/if}</dl>
      {#each sale.payments as p (p.id)}<div class="li"><span><b class="n" style={p.voided ? 'text-decoration:line-through' : ''}>{da(p.amount)}</b> <small class="mu">{M[p.method]} · {dt(p.at)}{p.note ? ' · '+p.note : ''}{p.voided ? ' · annulé : '+p.void_reason : ''}</small></span>{#if !p.voided && st !== 'cancelled'}<button class="lk" on:click={() => { voiding = voiding === p.id ? null : p.id; voidReason = ''; }}>Annuler</button>{/if}</div>
        {#if voiding === p.id}<form class="row" on:submit|preventDefault={() => run(() => call('authentic_payment_void', {p_payment: p.id, p_reason: voidReason}), 'Paiement annulé.')}><input style="flex:1" bind:value={voidReason} minlength="3" required placeholder="Motif de l’annulation" aria-label="Motif"/><button class="b sm bad" disabled={busy}>Confirmer l’annulation</button></form>{/if}{/each}
      {#if !['received', 'cancelled'].includes(st) && t.due > 0}<form style="margin-top:16px" on:submit|preventDefault={addPay}><div class="fg"><label>Montant reçu (DA)<input type="number" min="0.01" max={t.due} step="0.01" required bind:value={pay}/></label><label>Moyen<select bind:value={method}>{#each Object.entries(M) as [k, v]}<option value={k}>{v}</option>{/each}</select></label><label>Note<input bind:value={payNote} maxlength="300"/></label></div><div class="row" style="margin-top:12px"><button class="b gold" disabled={busy}>Encaisser</button><button type="button" class="lk" on:click={() => pay = t.due}>Tout le reste</button></div></form>{/if}</section>

    {#if st === 'ready'}<section class="pn"><h2>Remise au client</h2>{#if t.due > 0}<label class="ck"><input type="checkbox" bind:checked={debt}/>Remettre malgré un reste de {da(t.due)}</label>{/if}<button class="b go" disabled={busy || (t.due > 0 && !debt)} on:click={() => stage('delivered', 'Vente remise au client.')}>Remettre la commande</button></section>{/if}

    {#if !['delivered', 'cancelled'].includes(st)}{#if cancelling}<form class="pn" on:submit|preventDefault={() => run(() => call('authentic_sale_cancel', {p_sale: sale.id, p_reason: reason}), 'Vente annulée.')}><h2>Annuler la vente</h2><p class="mu" style="margin-bottom:12px">{sale.dtf && !stopped ? 'La commande de l’atelier sera annulée aussi, si l’impression n’a pas commencé.' : 'Cette action est définitive.'}</p><label>Motif<input bind:value={reason} required maxlength="300"/></label><div class="row" style="margin-top:12px"><button class="b bad" disabled={busy}>Annuler définitivement</button><button type="button" class="b" on:click={() => cancelling = false}>Garder la vente</button></div></form>{:else}<button class="lk ko" style="justify-self:start" on:click={() => cancelling = true}>Annuler cette vente</button>{/if}{/if}
  </div>
</dialog>
