<script>
  import { t as _t, lang } from '../lib/i18n.js';
  import { afterUpdate, onMount } from 'svelte';
  import { messages, orders, settings, toast } from '../lib/store.js';
  import { sendMessage, markChatRead, loadSections } from '../lib/api.js';
  import { errMsg } from '../lib/sb.js';
  import { dt } from '../lib/fmt.js';
  import { DONE } from '../lib/state.js';
  import { PIC } from '../lib/scene.js';
  import { contacts, waLink } from '../lib/support.js';
  import { view } from '../lib/view.js';
  import Ic from '../components/Ic.svelte';
  export let param = '';
  const ASK = [_t('أين وصلت طلبيتي؟'), _t('أريد تعديل التصميم'), _t('استفسار عن الأسعار'), _t('لدي مشكلة في الطلبية')];
  let text = '', orderId = '', busy = false, box, wa = [], count = -1;
  try { orderId = sessionStorage.getItem('chatOrder') || ''; sessionStorage.removeItem('chatOrder'); } catch (_) {}
  onMount(() => { contacts().then(v => (wa = v)).catch(() => {}); });
  let last = ''; $: unread = $messages.filter(x => x.from_staff && !x.read_by_client).map(x => x.id).join(',');
  $: if (unread && unread !== last) { last = unread; void markChatRead(); } else if (!unread) last = '';
  afterUpdate(() => { if (box && count !== $messages.length) { count = $messages.length; box.scrollTop = box.scrollHeight; } });
  $: codes = Object.fromEntries($orders.map(o => [o.id, o.code]));
  $: choices = [...$orders.filter(o => !DONE.includes(o.status)), ...$orders.filter(o => DONE.includes(o.status)).slice(0, 12)];
  $: if (orderId && !choices.some(o => o.id === orderId) && codes[orderId]) choices = [$orders.find(o => o.id === orderId), ...choices];
  async function send(body = text) { if (!body.trim() || busy) return; busy = true; try { await sendMessage(body.trim(), orderId || null); if (body === text) text = ''; await loadSections(['messages']); } catch (e) { toast(errMsg(e), true); } busy = false; }
  $: phone = String($settings?.workshop_phone || ''); $: open = $settings?.is_open !== false;
</script>
<div class="chat" class:wide={$view.wide}>
  <aside><img class="cov" src={PIC.machine} alt="" draggable="false" /><i aria-hidden="true"></i>
    <div><p class:shut={!open}>{open ? _t('الورشة تعمل الآن') : $settings?.open_note || _t('الورشة مغلقة حالياً')}</p><h2><bdi>{$settings?.workshop_address || $settings?.workshop_name || 'debieb Graphic'}</bdi></h2>
      <div class="ways">{#each wa as c (c.id)}<a class="b go" href={waLink(c)} target="_blank" rel="noopener noreferrer">{wa.length > 1 ? (lang === 'fr' ? c.label_fr : c.label_ar) || _t('واتساب') : _t('واتساب')}</a>{/each}{#if phone}<a class="b w" dir="ltr" href="tel:{phone}">{phone}</a>{/if}</div></div></aside>
  {#if !$view.wide}<a class="g dim b bk" href="#/" aria-label={_t`رجوع`}><Ic n="back" /></a>{/if}
  <section><h1>{_t`الورشة`}</h1>
    <div class="vs msgs" bind:this={box} role="log" aria-label={_t`الرسائل`}><span class="push"></span>
      {#each $messages as x (x.id)}<div class="m" class:me={!x.from_staff}>{#if x.order_id && codes[x.order_id]}<a dir="ltr" href={'#/order/' + x.order_id}>MD {codes[x.order_id]}</a>{/if}<p><bdi>{x.body}</bdi></p><small>{dt(x.created_at)}</small></div>
      {:else}<div class="m"><p>{_t`مرحباً، كيف نساعدك؟`}</p></div>{/each}</div>
    <div class="asks vs">{#each ASK as t}<button class="b tag" disabled={busy} on:click={() => send(t)}>{t}</button>{/each}</div>
    <div class="g dim say">{#if choices.length}<select class="raw" aria-label={_t`ربط الرسالة بطلبية`} bind:value={orderId}><option value="">{_t`بدون طلبية`}</option>{#each choices as o (o.id)}<option value={o.id}>MD {o.code}</option>{/each}</select>{/if}
      <input class="raw" aria-label={_t`اكتب رسالتك`} placeholder={_t`اكتب رسالتك`} maxlength="2000" bind:value={text} on:keydown={e => { if (e.key === 'Enter' && !e.isComposing) send(); }} /><button class="b go" aria-label={_t`إرسال`} disabled={busy || !text.trim()} on:click={() => send()}><Ic n="up" size={26} w={2.8} /></button></div>
  </section>
</div>
<style>
  aside { position: absolute; left: 1.75rem; top: 6.75rem; bottom: 1.75rem; width: 35rem; border-radius: 3.5rem; overflow: hidden; box-shadow: 0 30px 80px rgba(0,0,0,.5); } aside i { position: absolute; inset: 0; border-radius: 3.5rem; background: linear-gradient(to top, rgba(2,12,6,.96) 20%, rgba(2,12,6,.6) 38%, transparent 56%); box-shadow: inset 1.5px 1.5px 1px -1px rgba(255,255,255,.7), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.4); } aside > div { position: absolute; inset: auto 2rem 1.875rem; } aside p { margin: 0; font-size: 1.125rem; font-weight: 600; color: #8CFFA6; } aside .shut { color: #FFD24D; } h2 { margin: .125rem 0 1.125rem; font-size: 2rem; font-weight: 800; line-height: 1.35; }
  .ways { display: flex; flex-wrap: wrap; gap: .625rem; } .ways a { flex: 1; display: grid; place-items: center; min-height: 4rem; padding: 0 1.125rem; border-radius: 2rem; color: #fff; font-size: 1.125rem; font-weight: 700; text-align: center; white-space: nowrap; } .ways .w { background: #fff; color: #04331A; }
  section { position: absolute; right: 4.5rem; left: 40.5rem; top: 7rem; bottom: 1.75rem; display: flex; flex-direction: column; } h1 { margin: 0; font-size: 4rem; font-weight: 800; line-height: 1.2; }
  .msgs { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: .75rem; padding: .75rem 2px 1.25rem; } .push { margin-top: auto; } .m { align-self: flex-end; max-width: 66%; padding: .875rem 1.5rem; border-radius: 2rem; border-start-end-radius: .625rem; background: rgba(255,255,255,.16); font-size: 1.1875rem; box-shadow: inset 1.5px 1.5px 1px -1px rgba(255,255,255,.5); } .m.me { align-self: flex-start; border-start-end-radius: 2rem; border-start-start-radius: .625rem; background: #0B7F17; } .m p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; } .m a { display: inline-block; font-size: .9375rem; font-weight: 700; color: #A9F7BC; } .m small { display: block; font-size: .8125rem; color: #D2E6D7; }
  .asks { display: flex; gap: .5rem; margin-bottom: .875rem; overflow: auto hidden; flex: none; } .asks .tag { flex: none; height: 3.125rem; border-radius: 1.5625rem; }
  .say { flex: none; display: flex; align-items: center; gap: .625rem; height: 5rem; padding-inline: .875rem .5625rem; border-radius: 2.5rem; } .say input { flex: 1; min-width: 0; height: 3.75rem; font-size: 1.25rem; } .say input:focus-visible { outline: 0; } .say:focus-within { box-shadow: 0 0 0 3px #7DF09A; } .lq .say select, .say select { flex: none; width: 9.375rem; height: 3.125rem; padding: 0 1rem; border: 0; border-radius: 1.5625rem; background: rgba(255,255,255,.14); color: #fff; font-size: 1rem; } .say .go { flex: none; display: grid; place-items: center; width: 3.875rem; height: 3.875rem; border-radius: 1.9375rem; }
  .chat:not(.wide) { position: absolute; inset: 0; display: flex; flex-direction: column; padding: calc(.875rem + env(safe-area-inset-top)) .875rem calc(.75rem + env(safe-area-inset-bottom)); max-width: 38.75rem; margin-inline: auto; } .chat:not(.wide) aside { position: relative; inset: auto; flex: none; width: 100%; height: 10.625rem; border-radius: 2.375rem; } .chat:not(.wide) aside i { border-radius: 2.375rem; background: linear-gradient(to top, rgba(2,12,6,.96) 30%, rgba(2,12,6,.3)); } .chat:not(.wide) aside > div { inset: auto 1.125rem 1rem; } .chat:not(.wide) aside p { padding-inline-start: 3.25rem; font-size: .875rem; } .chat:not(.wide) h2 { margin: 0 0 .5rem; font-size: 1.3125rem; } .chat:not(.wide) .ways { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin-inline: -1.125rem; padding-inline: 1.125rem; } .chat:not(.wide) .ways a { min-height: 3rem; font-size: .9375rem; }
  .bk { position: absolute; z-index: 3; top: calc(1.5rem + env(safe-area-inset-top)); inset-inline-start: 1.5rem; display: grid; place-items: center; width: 2.875rem; height: 2.875rem; border-radius: 1.4375rem; color: #fff; } :global([dir=ltr]) .bk > :global(svg) { transform: scaleX(-1); }
  .chat:not(.wide) section { position: static; flex: 1; min-height: 0; } .chat:not(.wide) h1 { display: none; } .chat:not(.wide) .m { max-width: 82%; padding: .75rem 1.125rem; border-radius: 1.625rem; font-size: 1rem; } .chat:not(.wide) .asks { margin: 0 -.875rem .625rem; padding: 0 .875rem; } .chat:not(.wide) .asks .tag { height: 2.75rem; font-size: .875rem; } .chat:not(.wide) .say { height: 4.125rem; border-radius: 2.0625rem; } .chat:not(.wide) .say input { height: 3.125rem; font-size: 16px; } .chat:not(.wide) .say select { width: 6.75rem; height: 2.875rem; font-size: .875rem; } .chat:not(.wide) .say .go { width: 3.125rem; height: 3.125rem; }
</style>
