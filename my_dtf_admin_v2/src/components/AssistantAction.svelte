<script>
  // Carte d'opération : rien n'est enregistré avant le clic sur « تأكيد ».
  import { onMount } from 'svelte';
  import { me, toast, openModal } from '../lib/store.js';
  import { treasuryTick } from '../lib/operationSync.js';
  import CashWindow from '../views/CashWindow.svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { openSmartDrawer } from '../lib/smartDrawer.js';
  import { assistant, actionStates } from '../lib/assistantStore.js';
  import { formatValue, tr } from '../lib/assistant.js';
  import { actionBlock, runAction, withTreasury, needsDrawer, METHODS, CATEGORIES, JOBS } from '../lib/assistantActions.js';
  export let block;
  export let lang = 'ar';
  let live = block;
  const T = (a, f) => tr(lang, a, f), W = v => v?.[lang === 'fr' ? 1 : 0], M = v => formatValue(v, 'da', lang);
  const TITLE = { client_payment: ['دفعة من زبون', 'Paiement d’un client'], worker_advance: ['تسبيق لعامل', 'Avance à un employé'], expense: ['مصروف', 'Dépense'], order_issue: ['مشكلة في طلب', 'Problème sur une commande'] };
  let method = block.method, source = block.source, now = Date.now();
  $: st = $actionStates[block.request] || { state: 'ready' };
  $: money = block.kind !== 'order_issue';
  $: needSource = live.accounts.length && method === 'cash' && ['worker_advance', 'expense'].includes(block.kind);
  $: stop = st.state === 'ready' ? actionBlock(live, { method, source, now, lang }) : '';
  $: drawer = !!stop && needsDrawer(live, { method, source });
  $: open = ['ready', 'retry', 'error'].includes(st.state);
  const put = s => actionStates.update(x => ({ ...x, [block.request]: s }));
  // La caisse a pu être ouverte ou clôturée depuis la préparation de la carte.
  async function refresh() {
    if (!money || !open || document.hidden) return;
    try { live = withTreasury(live, await rpc('dtf_treasury_report')); now = Date.now(); if (!source && live.drawer_open && live.accounts.some(a => a.code === 'reception')) source = 'reception'; } catch { /* on garde l'état connu ; le serveur vérifie encore au clic */ }
  }
  // Une carte toute neuve doit montrer son bouton « تأكيد » sans que le gérant ait à le chercher.
  let el;
  const reveal = () => el?.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  onMount(() => { refresh(); if (st.state !== 'ready' || Date.now() - Date.parse(block.made_at) > 60e3) return; const t = setTimeout(reveal, 900); return () => clearTimeout(t); });
  // Fenêtre de caisse par-dessus l'assistant : la carte se met à jour dès que la caisse est ouverte.
  const toCash = () => openModal(CashWindow, { stage: true, tab: 'close' });
  $: $treasuryTick, refresh();
  async function confirm(e) {
    now = Date.now();
    if (!e.isTrusted || !open || $me?.role !== 'admin' || actionBlock(live, { method, source, now, lang })) return;
    put({ state: 'busy' });
    const r = await runAction(block, { method, source }, rpc);
    const at = new Date().toLocaleTimeString('fr-FR', { timeZone: 'Africa/Algiers', hour: '2-digit', minute: '2-digit' });
    put({ ...r, error: r.error ? errMsg(r.error) : '', at, method, source });
    if (r.state === 'done') { assistant.noteAction(block, 'CONFIRMED by the manager and recorded at ' + at); toast(T('تم التسجيل', 'Enregistré')); if (r.drawer) await openSmartDrawer(r.drawer, block.request); assistant.loadBoard(); }
  }
  function cancel() { put({ state: 'cancelled' }); assistant.noteAction(block, 'CANCELLED by the manager, nothing recorded'); }
</script>

<svelte:window on:focus={refresh} />
<section class="act" bind:this={el} class:ok={st.state === 'done'} class:off={st.state === 'cancelled'}>
  <div class="k">{W(TITLE[block.kind])}{#if block.code}{' '}{block.code}{/if}</div>
  <div class="who"><bdi>{block.name || '—'}</bdi>{#if block.job}<small>{W(JOBS[block.job]) || block.job}</small>{/if}</div>
  {#if money}<div class="amt"><span class="nw"><bdi>{M(block.amount)}</bdi></span><small>= <bdi>{formatValue(block.amount * 100, 'n')}</bdi> {T('سنتيم', 'centimes')}</small></div>{:else}<div class="iss" dir="auto">{block.note}</div>{/if}
  {#if block.before !== null}<div class="ba"><span>{block.kind === 'client_payment' ? T('الدين', 'Dette') : T('المتبقي له هذا الشهر', 'Reste dû ce mois')}</span><bdi>{M(block.before)}</bdi><i>{lang === 'fr' ? '→' : '←'}</i><b><bdi>{M(block.after)}</bdi></b></div>{/if}
  {#if block.kind === 'expense'}<div class="ba"><span>{T('الفئة', 'Catégorie')}</span><b>{W(CATEGORIES[block.category])}</b></div>{/if}
  {#if open && money}
    {#if block.kind !== 'expense'}<div class="pick" role="group" aria-label={T('طريقة الدفع', 'Moyen de paiement')}>{#each Object.keys(METHODS) as k}<button class:on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{W(METHODS[k])}</button>{/each}</div>{/if}
    {#if needSource}<div class="pick" role="group" aria-label={T('من أين خرج المال', 'Source de l’argent')}>{#each live.accounts as a}<button class:on={source === a.code} aria-pressed={source === a.code} on:click={() => (source = a.code)}><bdi>{a.label}</bdi> <small><bdi>{M(a.balance)}</bdi></small></button>{/each}</div>{/if}
  {/if}
  {#if block.check && open}<div class="warn">{T('راجع المبلغ: هو بالدينار، وليس بالسنتيم.', 'Vérifiez le montant : il est en dinars, pas en centimes.')}</div>{/if}
  {#if stop}<div class="warn">{stop}{#if drawer}<button class="go" on:click={toCash}>{T('افتح الصندوق', 'Ouvrir la caisse')}</button>{/if}</div>{/if}
  {#if st.state === 'done'}<div class="res">✓ {T('تم التسجيل على', 'Enregistré à')} <bdi>{st.at}</bdi>{#if money}{' · '}{W(METHODS[st.method])}{/if}</div>
  {:else if st.state === 'cancelled'}<div class="res">{T('أُلغيت. لم يُسجَّل شيء.', 'Annulé. Rien n’a été enregistré.')}</div>
  {:else if st.state === 'unsure'}<div class="warn">{T('انقطع الاتصال ولا أعرف هل سُجّلت المشكلة. افتح الطلب وتأكد قبل إعادتها.', 'Connexion coupée : vérifiez dans la commande avant de recommencer.')}</div>
  {:else}
    {#if st.state === 'retry'}<div class="warn">{T('انقطع الاتصال. اضغط من جديد: لن تُسجَّل العملية مرتين.', 'Connexion coupée. Réessayez : l’opération ne sera pas enregistrée deux fois.')}</div>{:else if st.state === 'error'}<div class="warn bad" role="alert">{st.error}</div>{/if}
    <div class="btns"><button class="yes" disabled={st.state === 'busy' || !!stop} on:click={confirm}>{st.state === 'busy' ? T('جارٍ التسجيل…', 'Enregistrement…') : T('تأكيد', 'Confirmer')}</button><button class="no" disabled={st.state === 'busy'} on:click={cancel}>{T('إلغاء', 'Annuler')}</button></div>
  {/if}
</section>

<style>
  .act { scroll-margin: 14px; border-radius: 24px; padding: 20px 22px; background: #0A2816C7; border: 1px solid #26F06899; box-shadow: 0 0 40px #26F0682E, inset 0 0 26px #26F06814; transition: opacity .3s; } .act.off { opacity: .6; box-shadow: none; } .act.ok { border-color: #26F068; background: #0C3A1ECC; }
  .k { color: #9FCDB0; font-size: 15px; } .who { font-size: 23px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; } .who small { font-size: 15px; font-weight: 600; color: #9FCDB0; margin-inline-start: 12px; } .amt { font-size: 38px; font-weight: 700; line-height: 1.25; font-variant-numeric: tabular-nums; color: #7DFFAE; } .nw { white-space: nowrap; } .amt small { display: inline-block; font-size: 14.5px; font-weight: 500; color: #9FCDB0; margin-inline-start: 12px; white-space: nowrap; } .iss { font-size: 18px; margin-top: 6px; }
  .ba { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin-top: 8px; font-size: 16.5px; font-variant-numeric: tabular-nums; } .ba span { color: #BFE8CD; } .ba i { font-style: normal; color: #9FCDB0; }
  .pick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; } .pick button { min-height: 44px; padding: 4px 16px; border-radius: 22px; border: 1px solid #96F0B94D; color: #D5F5E0; font-weight: 600; } .pick button.on { background: #26F06829; border-color: #26F068; color: #fff; } .pick small { color: #9FCDB0; font-weight: 500; }
  .warn { margin-top: 14px; border: 1px solid #FFC84680; color: #FFE6A6; border-radius: 14px; padding: 9px 14px; font-size: 15px; } .go { display: block; min-height: 44px; margin-top: 10px; padding: 0 18px; border-radius: 22px; border: 1px solid #FFC84699; color: #FFE6A6; font-weight: 700; } .warn.bad { border-color: #FF695F99; color: #FFD9D5; } .res { margin-top: 14px; font-size: 17px; font-weight: 700; color: #7DFFAE; } .off .res { color: #D5F5E0; }
  .btns { display: flex; gap: 10px; margin-top: 18px; } .yes { min-height: 54px; flex: 1; max-width: 260px; border-radius: 27px; background: #26F068; color: #02140A; font-size: 18px; font-weight: 700; } .yes:hover:not(:disabled) { filter: brightness(1.12); } .yes:disabled { opacity: .4; } .no { min-height: 54px; padding: 0 24px; border-radius: 27px; border: 1px solid #96F0B94D; color: #D5F5E0; font-weight: 600; } .no:hover { background: #96F0B91A; }
</style>
