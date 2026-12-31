<script>
  // Carte d'opération : rien n'est enregistré avant le clic sur « تأكيد ».
  import { onMount } from 'svelte';
  import { me, toast, openModal, liveTick, settings } from '../lib/store.js';
  import { treasuryTick } from '../lib/operationSync.js';
  import CashWindow from '../views/CashWindow.svelte';
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { filmLayout } from '../lib/orderView.js';
  import { ordersText } from '../lib/orderBoard.js';
  import { purgeCancelledR2 } from '../lib/r2Cancelled.js';
  import { openSmartDrawer } from '../lib/smartDrawer.js';
  import { assistant, actionStates } from '../lib/assistantStore.js';
  import { formatValue, tr } from '../lib/assistant.js';
  import { actionBlock, runAction, runSteps, recipients, waLink, isMoney, isOut, plainCash, withTreasury, needsDrawer, METHODS, CATEGORIES, JOBS, STEPS } from '../lib/assistantActions.js';
  export let block;
  export let lang = 'ar';
  let live = block;
  const T = (a, f) => tr(lang, a, f), W = v => v?.[lang === 'fr' ? 1 : 0], M = v => formatValue(v, 'da', lang);
  const TITLE = { client_payment: ['دفعة من زبون', 'Paiement d’un client'], worker_advance: ['تسبيق لعامل', 'Avance à un employé'], expense: ['مصروف', 'Dépense'], order_issue: ['مشكلة في طلب', 'Problème sur une commande'],
    order_payment: ['دفع الطلبية', 'Paiement de la commande'], order_price: ['سعر الطلبية', 'Prix de la commande'], order_length: ['طول الطلبية', 'Longueur de la commande'], order_copies: ['عدد نسخ الطلبية', 'Copies de la commande'], client_price: ['سعر خاص لزبون', 'Prix spécial client'], meter_price: ['سعر المتر للجميع', 'Prix du mètre pour tous'], worker_rate: ['أجرة الساعة', 'Tarif horaire'], worker_salary: ['دفع الأجرة', 'Paiement du salaire'], client_message: ['رسالة', 'Message'], payment_void: ['إلغاء دفعة الطلبية', 'Annuler le paiement de la commande'], expense_fix: ['تصحيح مصروف', 'Corriger une dépense'], cash_move: ['حركة مال', 'Mouvement d’argent'],
    order_service: ['خدمة الطلبية', 'Service de la commande'], punch_fix: ['تصحيح ساعة العامل', 'Corriger un pointage'], advance_void: ['إلغاء تسبيق', 'Annuler une avance'], worker_note: block.op?.note === 'reward' ? ['هدية لعامل', 'Cadeau à un employé'] : ['ملاحظة على عامل', 'Réclamation'] };
  const WAS = { client_payment: ['الدين', 'Dette'], order_payment: ['الباقي', 'Reste à payer'], worker_advance: ['المتبقي له هذا الشهر', 'Reste dû ce mois'], worker_salary: ['المستحق', 'Dû'], order_price: ['السعر', 'Prix'], order_length: ['السعر', 'Prix'], order_copies: ['السعر', 'Prix'], order_service: ['السعر', 'Prix'], client_price: ['سعر المتر له', 'Son prix au mètre'], meter_price: ['سعر المتر', 'Prix du mètre'], worker_rate: ['سعر الساعة', 'Tarif horaire'], payment_void: ['الباقي على الزبون', 'Reste dû par le client'] };
  // Effet d'un paiement annulé sur la caisse, tel que le serveur l'a trouvé.
  const PLACE = { open: ['نقدًا، يخرج من صندوق الكونتوار', 'espèces, sortent de la caisse'], closed: ['نقدًا، والصندوق لا يتغيّر لأنه أُغلق بعدها', 'espèces, caisse déjà clôturée : inchangée'], none: ['الصندوق لا يتغيّر', 'caisse inchangée'] };
  const op = block.op || {}, kind = block.kind, steps = kind === 'order_step', undo = kind === 'payment_void', msg = kind === 'client_message', killing = steps && op.step === 'cancel', gone = steps && op.step === 'delete', back = steps && op.step === 'on_credit';
  // « Remettre à crédit » : ce qui revient, et ce qui devient dû en tout.
  const owed = back ? op.items.reduce((a, x) => a + (+x.debt || 0), 0) : 0, revived = back && op.items.some(x => x.do === 'restore'), unpaid = back && op.items.some(x => x.do === 'unpay');
  const ST = { new: ['جديدة', 'nouvelle'], in_design: ['في التصميم', 'en design'], ready_to_print: ['جاهزة للطباعة', 'prête à imprimer'], printing: ['قيد الطباعة', 'en impression'], printed: ['مطبوعة', 'imprimée'], ready_pickup: ['جاهزة للاستلام', 'prête au retrait'], shipped: ['مع التوصيل', 'en livraison'], delivered: ['مسلَّمة', 'livrée'], rejected: ['مرفوضة', 'refusée'], cancelled: ['ملغاة', 'annulée'] };
  const D = d => String(d || '').split('-').reverse().slice(0, 2).join('/');
  const TELL = {
    order_service: [op.kept ? 'السعر مثبّت بيدك، فلم يتغيّر.' : 'السعر أصبح سعر الخدمة الجديدة. يصل التغيير إلى الزبون.', op.kept ? 'Vous aviez fixé le prix : il ne change pas.' : 'Le prix devient celui du nouveau service. Le client est prévenu.'],
    punch_fix: ['تُحسب ساعاته وأجرته من جديد، ويبقى الأصل في سجل التعديلات.', 'Ses heures et son salaire sont recalculés ; l’original reste dans l’historique.'],
    advance_void: ['يرجع المال إلى مكانه، ولا يُخصم من أجرته. يبقى الإلغاء في سجل التعديلات.', 'L’argent revient à sa place et n’est plus retenu sur son salaire. L’annulation reste dans l’historique.'],
    worker_note: op.note === 'reward' ? ['تُضاف إلى أجرته.', 'Ajouté à son salaire.'] : ['تُسجَّل فقط. لا تنقص شيئًا من الأجرة.', 'Seulement enregistrée. Rien n’est retiré du salaire.'],
    payment_void: ['يرجع المبلغ دينًا على الطلبية. لا يُمسح شيء: تبقى الدفعة في السجل ملغاة مع السبب.', 'Le montant redevient dû. Rien n’est effacé : le paiement reste dans l’historique, annulé, avec son motif.'],
    expense_fix: ['حركة معاكسة ترجع المال إلى مكانه. المصروف الأول يبقى في السجل.', 'Mouvement inverse : l’argent revient à sa place. La dépense reste dans l’historique.'],
    order_price: ['يصل السعر الجديد إلى الزبون. ثمن التوصيل غير محسوب هنا.', 'Le client reçoit le nouveau prix. Livraison non comprise.'], client_price: ['يبدأ من طلبياته القادمة.', 'À partir de ses prochaines commandes.'],
    meter_price: op.tiers ? ['للطلبيات الجديدة، ولكل زبون ليس له سعر خاص. أسعار الجملة لا تتغير.', 'Nouvelles commandes, clients sans prix spécial. Les tarifs de gros ne changent pas.'] : ['للطلبيات الجديدة، ولكل زبون ليس له سعر خاص.', 'Nouvelles commandes, clients sans prix spécial.'],
    worker_rate: [`يبدأ من يوم ${D(op.from)}. الأيام المدفوعة لا تتغير.`, `À partir du ${D(op.from)}. Les jours déjà payés ne changent pas.`], worker_salary: [`عن الأيام من ${D(op.from)} إلى ${D(op.to)}. بعد الدفع تُغلق هذه الأيام ولا تتغير.`, `Du ${D(op.from)} au ${D(op.to)}. Après paiement, ces jours sont clôturés.`],
  };
  let method = block.method, source = block.source, now = Date.now();
  $: st = $actionStates[block.request] || { state: 'ready' };
  const money = isMoney(block), plain = plainCash(block);
  // « Imprimée » refusée parce que la machine a compté moins : le gérant peut certifier, comme sur la fiche.
  let hand = {};
  const short = r => op.step === 'printed' && r && !r.ok && !hand[r.code] && String(r.error).includes('لم تكتمل');
  $: needSource = live.accounts.length && method === 'cash' && isOut(block);
  $: stop = st.state === 'ready' ? actionBlock(live, { method, source, now, lang }) : '';
  $: drawer = !!stop && needsDrawer(live, { method, source });
  $: open = ['ready', 'retry', 'error', 'part'].includes(st.state);
  $: res = Object.fromEntries((st.results || []).map(x => [x.code, x]));
  const put = s => actionStates.update(x => ({ ...x, [block.request]: s }));
  // La caisse a pu être ouverte ou clôturée depuis la préparation de la carte.
  async function refresh() {
    if (!money || !open || document.hidden) return;
    try { live = withTreasury(live, await rpc('dtf_treasury_report')); now = Date.now(); if (!source && live.drawer_open && live.accounts.some(a => a.code === 'reception')) source = 'reception'; } catch { /* on garde l'état connu ; le serveur vérifie encore au clic */ }
  }
  // Une carte toute neuve doit montrer son bouton « تأكيد » sans que le gérant ait à le chercher.
  let el;
  // Plusieurs cartes dans la même réponse : on montre la première.
  const reveal = () => document.querySelector('.act') === el && el.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  onMount(() => { refresh(); prepare(); if (st.state !== 'ready' || Date.now() - Date.parse(block.made_at) > 60e3) return; const t = setTimeout(reveal, 900); return () => clearTimeout(t); });
  // Fenêtre de caisse par-dessus l'assistant : la carte se met à jour dès que la caisse est ouverte.
  const toCash = () => openModal(CashWindow, { stage: true, tab: 'close' });
  $: $treasuryTick, refresh();
  // Copies : la longueur du film se calcule ici, comme dans la fenêtre des fichiers ; le serveur donne le prix avant le clic.
  // Messages : qui a l'application, et le téléphone des autres (jamais envoyé à l'assistant).
  let reach = null, reachErr = '', text = op.lines?.[0]?.body || '';
  async function prepare() {
    if (!open) { if (msg && st.state === 'done') loadReach(); return; }
    if (msg) return loadReach();
    if (kind !== 'order_copies') return;
    try {
      const cfg = $settings || await q(sb.from('dtf_settings').select('*').limit(1).maybeSingle()), imgs = await q(sb.from('dtf_order_images').select('*').eq('order_id', op.order));
      const film = filmLayout(imgs.map(x => (x.id === op.image ? { ...x, quantity: op.copies[1] } : x)), +cfg?.film_width_cm || 58, +cfg?.gap_cm || .3, cfg?.allow_rotation !== false), cm = +(film?.length || 0).toFixed(2);
      if (!(cm > 0)) throw new Error(T('قياس الملف غير معروف. غيّر العدد من نافذة الملفات.', 'Taille du fichier inconnue. Changez le nombre dans la fenêtre des fichiers.'));
      const v = await rpc('dtf_admin_set_copies', { p_image: op.image, p_quantity: op.copies[1], p_length_cm: cm, p_apply: false });
      live = { ...live, after: +v.print_amount, op: { ...op, length_cm: cm } };
    } catch (e) { live = { ...live, op: { ...op, error: errMsg(e) } }; }
  }
  async function loadReach() { reachErr = ''; try { reach = await rpc('dtf_admin_client_reach', { p_clients: op.lines.map(x => x.client) }); } catch (e) { reachErr = errMsg(e); } }
  $: people = msg ? recipients(op.lines.length === 1 ? [{ ...op.lines[0], body: text }] : op.lines, reach) : [];
  $: inApp = people.filter(x => x.app); $: byWa = people.filter(x => !x.app && x.wa); $: lost = reach ? people.filter(x => !x.app && !x.wa) : [];
  $: seen = st.wa || {}; $: ask = !msg || inApp.length > 0;
  // Le gérant envoie lui-même dans WhatsApp : on note seulement que la conversation a été ouverte.
  function opened(p) { if (!Object.keys(seen).length) assistant.noteAction(block, 'the manager opened WhatsApp with the text ready; whether he pressed send is unknown'); put({ ...st, wa: { ...seen, [p.client]: true } }); }
  async function setPrice({ table, id, price, was }) {
    const r = await q(sb.from(table).update({ price_per_meter: price }).eq('id', id).eq('price_per_meter', was).select('id'));
    if (!r?.length) throw new Error(T('تغيّر السعر قبل التأكيد. اطلب العملية من جديد.', 'Le prix a changé entre-temps. Redemandez l’opération.'));
    if (table === 'dtf_settings') q(sb.from('dtf_settings').select('*').eq('id', 1).maybeSingle()).then(v => v && settings.set(v)).catch(() => {});
  }
  async function confirm(e) {
    now = Date.now();
    if (!e.isTrusted || !open || !ask || $me?.role !== 'admin' || actionBlock(live, { method, source, now, lang })) return;
    const before = st; put({ ...before, state: 'busy' });
    let r;
    try { r = steps || undo ? await runSteps(steps ? { ...block, op: { ...op, items: op.items.map(x => (hand[x.code] ? { ...x, hand: true } : x)) } } : block, rpc, before.results || [], results => put({ ...before, state: 'busy', results })) : await runAction(msg ? { ...live, op: { ...op, send: inApp } } : live, { method, source }, rpc, setPrice); }
    catch (x) { r = { state: 'error', error: x }; }
    if (r.results) r.results = r.results.map(x => (x.error ? { ...x, error: errMsg(x.error) } : x));
    const at = new Date().toLocaleTimeString('fr-FR', { timeZone: 'Africa/Algiers', hour: '2-digit', minute: '2-digit' });
    put({ ...before, ...r, error: r.error ? errMsg(r.error) : '', at, method, source });
    if (r.results?.some(x => x.ok)) { liveTick.update(n => n + 1); if (killing || gone) purgeCancelledR2({ force: true }); if (r.state !== 'done') assistant.noteAction(block, r.results.map(x => `${x.code} ${x.ok ? 'DONE' : 'REFUSED: ' + x.error}`).join('; ')); }
    if (r.state === 'done') { if (!steps) liveTick.update(n => n + 1); assistant.noteAction(block, msg ? `SENT in the app to ${inApp.length} client(s) at ${at}` : 'CONFIRMED by the manager and recorded at ' + at); toast(msg ? T('أُرسلت', 'Envoyé') : gone ? T('مُسحت', 'Effacée') : T('تم التسجيل', 'Enregistré')); if (r.drawer) await openSmartDrawer(r.drawer, block.request); assistant.loadBoard(); }
  }
  function cancel() { put({ state: 'cancelled' }); assistant.noteAction(block, 'CANCELLED by the manager, nothing recorded'); }
</script>

<svelte:window on:focus={refresh} />
<section class="act" bind:this={el} class:ok={st.state === 'done'} class:off={st.state === 'cancelled'}>
  <div class="k">{steps ? T(STEPS[op.step][0], STEPS[op.step][1]) : W(TITLE[kind])}{#if block.code}{' '}{block.code}{/if}{#if kind === 'client_price' || kind === 'order_copies'}{' · '}<bdi>{op.service_name || op.file}</bdi>{/if}</div>
  <div class="who"><bdi>{msg && op.lines.length > 1 ? T(`${op.lines.length} زبائن`, `${op.lines.length} clients`) : steps && op.items.length > 1 ? T(ordersText(op.items.length), `${op.items.length} commandes`) : block.name || '—'}</bdi>{#if block.job}<small>{W(JOBS[block.job]) || block.job}</small>{/if}</div>
  {#if block.amount != null}<div class="amt"><span class="nw"><bdi>{M(block.amount)}</bdi></span><small>= <bdi>{formatValue(block.amount * 100, 'n')}</bdi> {T('سنتيم', 'centimes')}</small></div>
  {:else if kind === 'order_length'}<div class="amt"><span class="nw"><bdi>{formatValue(op.meters[1], 'm', lang)}</bdi></span><small>{T('كان', 'avant')} <bdi>{formatValue(op.meters[0], 'm', lang)}</bdi></small></div>
  {:else if op.copies}<div class="amt"><span class="nw"><bdi>×{op.copies[1]}</bdi></span><small>{T('كان', 'avant')} <bdi>×{op.copies[0]}</bdi></small></div>
  {:else if op.time}<div class="amt"><span class="nw"><bdi>{op.time}</bdi></span><small>{op.which === 'out' ? T('خروج', 'sortie') : T('دخول', 'entrée')} · {D(op.day)}</small></div>
  {:else if kind === 'order_service'}<div class="iss"><bdi>{op.from}</bdi> {lang === 'fr' ? '→' : '←'} <b><bdi>{op.to}</bdi></b></div>
  {:else if kind === 'worker_note'}<div class="iss">{op.label}</div>{#if block.note}<div class="iss" dir="auto">{block.note}</div>{/if}
  {:else if block.note && !steps}<div class="iss" dir="auto">{block.note}</div>{/if}
  {#if live.before != null && live.after != null && WAS[kind]}<div class="ba"><span>{W(WAS[kind])}</span><bdi>{M(live.before)}</bdi><i>{lang === 'fr' ? '→' : '←'}</i><b><bdi>{M(live.after)}</bdi></b></div>{/if}
  {#if op.time}<div class="ba"><span>{T('المسجّل الآن', 'Actuellement')}</span><bdi>{op.before?.in ?? '؟'} - {op.before?.out ?? '…'}</bdi><i>{lang === 'fr' ? '→' : '←'}</i><b><bdi>{op.after?.in ?? '؟'} - {op.after?.out ?? '…'}</bdi></b></div>{/if}
  {#if kind === 'worker_note'}<div class="ba"><span>{op.note === 'reward' ? T('الهدية', 'Cadeau') : T('المدة', 'Durée')}</span><b><bdi>{op.minutes}</bdi> {T('دقيقة', 'min')} · {D(op.day)}</b></div>{#if op.note === 'reward' && op.label}<div class="ba"><span>{T('السبب', 'Motif')}</span><b>{op.label}</b></div>{/if}{/if}
  {#if kind === 'order_service' && op.meters}<div class="ba"><span>{T('الحساب', 'Calcul')}</span><bdi>{formatValue(op.meters, 'm', lang)} × {M(op.per_meter)}</bdi></div>{/if}
  {#if kind === 'order_service' && op.material}<div class="warn">{T('هذه الخدمة لها عدة أنواع مادة. اختر النوع من صفحة الطلبية.', 'Ce service a plusieurs matières. Choisissez-la sur la page de la commande.')}</div>{/if}
  {#if kind === 'advance_void'}<div class="ba"><span>{T('تسبيق يوم', 'Avance du')}</span><b><bdi>{D(op.day)}</bdi></b></div>{/if}
  {#if op.designer}<div class="ba"><span>{T('المصمّم', 'Designer')}</span><b><bdi>{op.designer.name}</bdi></b></div>{/if}
  {#if back}<div class="ba"><span>{op.items.length > 1 ? T('تصبح دينًا على أصحابها', 'Deviennent dues, en tout') : T('يصبح دينًا على الزبون', 'Devient dû par le client')}</span><b><bdi>{M(owed)}</bdi></b></div>{/if}
  {#if undo || plain || unpaid || ['release', 'undo_delivery'].includes(op.step)}<div class="ba"><span>{T('السبب', 'Motif')}</span><b dir="auto">{block.note}</b></div>{/if}
  {#if kind === 'expense_fix' || (kind === 'advance_void' && op.from)}<div class="ba"><span>{T('يرجع إلى', 'Retourne dans')}</span><b><bdi>{live.accounts.find(a => a.code === op.from)?.label || op.from}</bdi></b></div>{/if}
  {#if undo}<ul class="rows">{#each op.items as x (x.key)}{@const r = res[x.key]}<li class:good={r?.ok} class:bad={r && !r.ok}>
    <b><bdi>{M(x.amount)}</bdi></b><span class="sp">{x.at ? D(x.at.slice(0, 10)) : T('سُجّلت عند التسليم', 'enregistré à la remise')}</span><small>{W(x.method && x.method !== 'cash' && x.place === 'none' ? [`${W(METHODS[x.method]) || x.method}، الصندوق لا يتغيّر`, `${W(METHODS[x.method]) || x.method}, caisse inchangée`] : PLACE[x.place] || PLACE.none)}</small>
    {#if r}<small class={r.ok ? 'g' : 'e'}>{r.ok ? '✓ ' + T('أُلغيت', 'Annulé') : r.lost ? T('انقطع الاتصال', 'Connexion coupée') : r.error}</small>{/if}
  </li>{/each}</ul>{/if}
  {#if killing}<div class="ba"><span>{op.by === 'client' ? T('بطلب من الزبون', 'À la demande du client') : T('من الورشة', 'Par l’atelier')}</span><b dir="auto">{block.note}</b></div>{/if}
  {#if steps}<ul class="rows">{#each op.items as x (x.code)}{@const r = res[x.code]}<li class:good={r?.ok} class:bad={r && !r.ok}>
    <b><bdi>MD{x.code}</bdi></b>{#if op.items.length > 1}<bdi class="nm">{x.name}</bdi>{/if}<span class="sp"><bdi>{M(x.new_amount ?? x.amount)}</bdi></span>
    {#if x.length_cm}<small>{T('الطول', 'Longueur')} <bdi>{formatValue(x.length_cm / 100, 'm', lang)}</bdi></small>{/if}
    {#if x.direct}<small class="w">{T('ملف الزبون يُطبع كما هو، بلا تصميم', 'Le fichier du client est imprimé tel quel, sans design')}{#if x.with_designer}{T('، وتُسحب من المصمّم', ', et repris au designer')}{/if}</small>{/if}
    {#if x.machine_name}<small>{T('الآلة', 'Machine')} <bdi>{x.machine_name}</bdi></small>{/if}
    {#if op.step === 'queue'}<small>{T('الأولوية', 'Priorité')} {[T('عادي', 'normale'), T('مهم', 'importante'), T('عاجل', 'urgente')][x.priority]}</small>{/if}
    {#if gone}<small>{W(ST[x.status]) || x.status}{#if x.meters}{' · '}{T('طُبع منها', 'imprimés')} <bdi>{formatValue(x.meters, 'm', lang)}</bdi>{/if}</small>
      {#if x.printing}<small class="w">{T('الآلة تطبعها الآن', 'La machine l’imprime en ce moment')}</small>{/if}
      {#if x.paid}<small class="w">{T('مدفوع منها', 'Déjà payé')} <bdi>{M(x.paid)}</bdi>{x.driver ? T('، يُمسح من حساب السائق', ', effacé du compte du livreur') : x.drawer ? T('، يخرج من صندوق اليوم', ', sort de la caisse du jour') : T('، يُمسح من مدفوعات الزبون، والصندوق لا يتغيّر', ', effacé des paiements du client, caisse inchangée')}</small>{/if}
      {#if x.tracking}<small class="w">{T('الطرد', 'Le colis')} <bdi>{x.tracking}</bdi> {T('يبقى عند شركة التوصيل، والبرنامج لن يتابع ماله', 'reste chez le transporteur, son argent ne sera plus suivi')}</small>{/if}
      {#if x.goods}<small>{T('ترجع إلى المخزون', 'Retour en stock')} <bdi>{x.goods}</bdi></small>{/if}{/if}
    {#if back}
      <small>{x.do === 'restore' ? T('كانت ملغاة، ترجع مسلَّمة', 'Était annulée, revient livrée') : x.do === 'deliver' ? T('جاهزة، تُسجَّل مسلَّمة', 'Prête, passe à livrée') : `${W(ST[x.status]) || x.status}${T('، كانت مسجّلة مدفوعة', ', était notée payée')}`}{#if x.per_meter}{' · '}<bdi>{+(+x.meters).toFixed(3)} {T('م', 'm')}</bdi> × <bdi>{M(x.per_meter)}</bdi>{/if}</small>
      {#if x.do === 'unpay'}<small class:w={x.drawer || x.driver}><bdi>{M(x.paid)}</bdi> {x.drawer ? T('تخرج من صندوق اليوم', 'sortent de la caisse du jour') : x.driver ? T('تُنقص من حساب السائق', 'retirés du compte du livreur') : T('لم تدخل صندوق اليوم، فلا يتغيّر', 'hors de la caisse du jour : inchangée')}</small>
      {:else if x.paid}<small>{T('مدفوع منها', 'Déjà payé')} <bdi>{M(x.paid)}</bdi></small>{/if}
      {#if x.no_credit}<small class="w">{T('هذا الزبون غير مسموح له بالدين عادةً', 'Ce client n’a normalement pas droit au crédit')}</small>{/if}
      {#if x.was_sent}<small>{T('كانت للتوصيل، تُسجَّل استلامًا من الورشة بلا ثمن توصيل', 'Prévue en livraison : enregistrée retirée à l’atelier, sans frais')}</small>{/if}{/if}
    {#if x.debt && (!back || (op.items.length > 1 && x.debt !== x.amount))}<small class="w">{back ? T('دين', 'Dette') : T('يبقى عليه دين', 'Reste en dette')} <bdi>{M(x.debt)}</bdi></small>{/if}
    {#if x.fee}<small class="w">{T('على الزبون ثمن المطبوع', 'À la charge du client')} <bdi>{M(x.fee)}</bdi></small>{/if}
    {#if r}<small class={r.ok ? 'g' : 'e'}>{r.ok ? '✓ ' + T('تمت', 'Fait') : r.lost ? T('انقطع الاتصال', 'Connexion coupée') : r.error}</small>{/if}
    {#if short(r) && st.state !== 'busy'}<button class="wa" on:click={e => { hand = { ...hand, [x.code]: true }; confirm(e); }}>{T('مطبوعة فعليًا، أكّد يدويًا', 'Imprimée en réalité, certifier')}</button>{/if}
  </li>{/each}</ul>{/if}
  {#if msg}
    {#if op.lines.length === 1}{#if open && st.state !== 'retry'}<textarea dir="auto" rows="5" maxlength="1000" bind:value={text} aria-label={T('نص الرسالة', 'Texte du message')}></textarea>{:else}<div class="iss" dir="auto">{text}</div>{/if}{/if}
    {#if reachErr}<div class="warn bad" role="alert">{reachErr}<button class="go" on:click={loadReach}>{T('أعد المحاولة', 'Réessayer')}</button></div>
    {:else if !reach}<div class="ba"><span>{T('أبحث عن طريقة الوصول إلى كل زبون…', 'Recherche du moyen de contact…')}</span></div>
    {:else}<ul class="rows">{#each people as p (p.client)}<li class:good={seen[p.client] || (p.app && st.state === 'done')}>
      <bdi class="nm">{p.name}</bdi><span class="sp">{#if p.app}{st.state === 'done' ? '✓ ' + T('أُرسلت إلى التطبيق', 'Envoyé dans l’app') : T('في التطبيق', 'Dans l’app')}{:else if !p.wa}{T('بلا رقم صحيح', 'Pas de numéro valide')}{/if}</span>
      {#if p.wa && (!p.app || (people.length === 1 && st.state !== 'done')) && !stop && st.state !== 'cancelled' && p.body.trim()}<a class="wa" class:on={seen[p.client]} href={waLink(p.wa, p.body.trim())} target="_blank" rel="noopener noreferrer" on:click={() => opened(p)}>{seen[p.client] ? '✓ ' : ''}{T('واتساب', 'WhatsApp')}</a>{/if}
      {#if op.lines.length > 1}<small class="tx" dir="auto">{p.body}</small>{/if}
    </li>{/each}</ul>
    {#if byWa.length && st.state !== 'cancelled'}<div class="ba"><span>{T('من ليس عنده التطبيق: اضغط «واتساب»، الرسالة مكتوبة، وبقي أن تضغط إرسال.', 'Sans l’app : touchez « WhatsApp », le texte est prêt, il reste à envoyer.')}</span></div>{/if}{/if}
  {/if}
  {#if gone && st.state !== 'done' && st.state !== 'cancelled'}<div class="warn bad">{T('تُمسح كلها من البرنامج ومن تطبيق الزبون، ولا يمكن إرجاعها.', 'Elle disparaît du programme et de l’application du client, sans retour possible.')}</div>{/if}
  {#if back && open}<div class="ba"><span>{revived ? T('يصل الزبون في التطبيق أن طلبيته الملغاة سُلّمت، مع سعرها.', 'Le client voit dans l’app que sa commande annulée est livrée, avec son prix.') : T('لا يُمسح شيء: تبقى الدفعة في السجل ملغاة مع السبب.', 'Rien n’est effacé : le paiement reste dans l’historique, annulé, avec son motif.')}</span></div>{/if}
  {#if TELL[kind]}<div class="ba"><span>{W(TELL[kind])}</span></div>{/if}
  {#if block.kind === 'expense'}<div class="ba"><span>{T('الفئة', 'Catégorie')}</span><b>{W(CATEGORIES[block.category])}</b></div>{/if}
  {#if open && money && !plain}
    {#if block.kind !== 'expense'}<div class="pick" role="group" aria-label={T('طريقة الدفع', 'Moyen de paiement')}>{#each Object.keys(METHODS) as k}<button class:on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{W(METHODS[k])}</button>{/each}</div>{/if}
    {#if needSource}<div class="pick" role="group" aria-label={T('من أين خرج المال', 'Source de l’argent')}>{#each live.accounts as a}<button class:on={source === a.code} aria-pressed={source === a.code} on:click={() => (source = a.code)}><bdi>{a.label}</bdi> <small><bdi>{M(a.balance)}</bdi></small></button>{/each}</div>{/if}
  {/if}
  {#if block.check && open}<div class="warn">{T('راجع المبلغ: هو بالدينار، وليس بالسنتيم.', 'Vérifiez le montant : il est en dinars, pas en centimes.')}</div>{/if}
  {#if stop}<div class="warn">{stop}{#if drawer}<button class="go" on:click={toCash}>{T('افتح الصندوق', 'Ouvrir la caisse')}</button>{/if}</div>{/if}
  {#if st.state === 'done'}<div class="res">✓ {msg ? T('أُرسلت في التطبيق على', 'Envoyé dans l’app à') : gone ? T('مُسحت على', 'Effacée à') : T('تم التسجيل على', 'Enregistré à')} <bdi>{st.at}</bdi>{#if money && !plain}{' · '}{W(METHODS[st.method])}{/if}</div>
  {:else if st.state === 'cancelled'}<div class="res">{msg ? T('أُلغيت.', 'Annulé.') : st.results?.some(x => x.ok) ? (gone ? T('توقفت هنا. ما مُسح لا يرجع.', 'Arrêté ici. Ce qui est effacé ne revient pas.') : T('توقفت هنا. ما تم بقي مسجّلًا.', 'Arrêté ici. Ce qui est fait reste enregistré.')) : (gone ? T('لم يُمسح شيء.', 'Rien n’a été effacé.') : T('أُلغيت. لم يُسجَّل شيء.', 'Annulé. Rien n’a été enregistré.'))}</div>
  {:else if st.state === 'unsure'}<div class="warn">{T('انقطع الاتصال ولا أعرف هل سُجّلت العملية. اسألني عن الحالة الآن قبل أن تعيدها.', 'Connexion coupée : demandez-moi l’état actuel avant de recommencer.')}</div>
  {:else}
    {#if st.state === 'retry'}<div class="warn">{T('انقطع الاتصال. اضغط من جديد: لن تُسجَّل العملية مرتين.', 'Connexion coupée. Réessayez : l’opération ne sera pas enregistrée deux fois.')}</div>{:else if st.state === 'part'}<div class="warn">{T('بعضها لم يمر، والسبب مكتوب أمامه.', 'Certaines n’ont pas pu passer, voir la raison.')}</div>{:else if st.state === 'error' && st.error}<div class="warn bad" role="alert">{st.error}</div>{/if}
    <div class="btns">{#if ask}<button class="yes" class:red={gone} disabled={st.state === 'busy' || !!stop || (msg && inApp.some(x => !x.body.trim()))} on:click={confirm}>{st.state === 'busy' ? (msg ? T('جارٍ الإرسال…', 'Envoi…') : gone ? T('جارٍ المسح…', 'Effacement…') : T('جارٍ التسجيل…', 'Enregistrement…')) : gone && st.state !== 'part' ? T('تأكيد المسح', 'Confirmer l’effacement') : killing ? T('تأكيد إلغاء الطلبية', 'Confirmer l’annulation') : msg && people.length > 1 ? T(`تأكيد (${inApp.length} في التطبيق)`, `Confirmer (${inApp.length} dans l’app)`) : st.state === 'part' ? T('أعد الباقي', 'Réessayer le reste') : T('تأكيد', 'Confirmer')}</button>{/if}<button class="no" disabled={st.state === 'busy'} on:click={cancel}>{killing || undo || gone || back ? T('رجوع', 'Retour') : T('إلغاء', 'Annuler')}</button></div>
  {/if}
</section>

<style>
  .act { scroll-margin: 14px; border-radius: 24px; padding: 20px 22px; background: #0A2816C7; border: 1px solid #26F06899; box-shadow: 0 0 40px #26F0682E, inset 0 0 26px #26F06814; transition: opacity .3s; } .act.off { opacity: .6; box-shadow: none; } .act.ok { border-color: #26F068; background: #0C3A1ECC; }
  .k { color: #9FCDB0; font-size: 15px; } .who { font-size: 23px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; } .who small { font-size: 15px; font-weight: 600; color: #9FCDB0; margin-inline-start: 12px; } .amt { font-size: 38px; font-weight: 700; line-height: 1.25; font-variant-numeric: tabular-nums; color: #7DFFAE; } .nw { white-space: nowrap; } .amt small { display: inline-block; font-size: 14.5px; font-weight: 500; color: #9FCDB0; margin-inline-start: 12px; white-space: nowrap; } .iss { font-size: 18px; margin-top: 6px; }
  .ba { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin-top: 8px; font-size: 16.5px; font-variant-numeric: tabular-nums; } .ba span { color: #BFE8CD; } .ba i { font-style: normal; color: #9FCDB0; }
  .pick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; } .pick button { min-height: 44px; padding: 4px 16px; border-radius: 22px; border: 1px solid #96F0B94D; color: #D5F5E0; font-weight: 600; } .pick button.on { background: #26F06829; border-color: #26F068; color: #fff; } .pick small { color: #9FCDB0; font-weight: 500; }
  .warn { margin-top: 14px; border: 1px solid #FFC84680; color: #FFE6A6; border-radius: 14px; padding: 9px 14px; font-size: 15px; } .go { display: block; min-height: 44px; margin-top: 10px; padding: 0 18px; border-radius: 22px; border: 1px solid #FFC84699; color: #FFE6A6; font-weight: 700; } .warn.bad { border-color: #FF695F99; color: #FFD9D5; } .res { margin-top: 14px; font-size: 17px; font-weight: 700; color: #7DFFAE; } .off .res { color: #D5F5E0; }
  .btns { display: flex; gap: 10px; margin-top: 18px; } .yes { min-height: 54px; flex: 1; max-width: 260px; border-radius: 27px; background: #26F068; color: #02140A; font-size: 18px; font-weight: 700; } .yes.red { background: #FF5A4F; color: #1A0302; } .yes:hover:not(:disabled) { filter: brightness(1.12); } .yes:disabled { opacity: .4; } .no { min-height: 54px; padding: 0 24px; border-radius: 27px; border: 1px solid #96F0B94D; color: #D5F5E0; font-weight: 600; } .no:hover { background: #96F0B91A; }
  .rows { list-style: none; margin: 14px 0 0; padding: 0; max-height: 46vh; overflow-y: auto; } .rows li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 10px 0; border-top: 1px solid #96F0B92E; font-size: 16.5px; font-variant-numeric: tabular-nums; } .rows .nm { overflow-wrap: anywhere; font-weight: 600; } .rows .sp { margin-inline-start: auto; color: #BFE8CD; } .rows small { flex-basis: 100%; font-size: 14.5px; color: #9FCDB0; } .rows small.w { color: #FFE6A6; } .rows small.e { color: #FFB9B3; } .rows small.g { color: #7DFFAE; font-weight: 700; } .rows .tx { white-space: pre-line; line-height: 1.6; }
  .wa { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 22px; border: 1px solid #26F068; color: #D5F5E0; font-weight: 700; text-decoration: none; } .wa:hover { background: #26F06829; } .wa.on { border-color: #96F0B94D; color: #7DFFAE; }
  textarea { width: 100%; box-sizing: border-box; margin-top: 12px; padding: 12px 14px; border-radius: 16px; border: 1px solid #96F0B94D; background: #04140A99; color: #EAFBF0; font: inherit; font-size: 17px; line-height: 1.6; resize: vertical; } textarea:focus { outline: 2px solid #26F068; border-color: transparent; }
</style>
