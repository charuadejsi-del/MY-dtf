<script>
  // Impression sur objets : attente d'accord, designer, impression, montage, prêt. Un clic ouvre la commande.
  import { onDestroy } from 'svelte';
  import { viewRpc, signedUrls, errMsg } from '../lib/sb.js';
  import { num, dur, minsSince } from '../lib/fmt.js';
  import { confirmationsTick } from '../lib/operationSync.js';
  import { STAGES, stageOf, counts, firstStage, level, route } from '../lib/objectBoard.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from './Icon.svelte';
  import ObjectDrawer from './ObjectDrawer.svelte';
  export let brief = false;
  const light = lightMotion();
  let rows = null, urls = {}, err = '', n = 0, f = null, open = null, gone = false; onDestroy(() => (gone = true));
  async function load() {
    const s = ++n;
    try {
      const r = await viewRpc('dtf_object_board'); if (s !== n || gone) return; rows = r; err = ''; if (f === null && r.length) f = firstStage(r);
      const need = r.flatMap(o => o.mockups).filter(p => !urls[p]); if (need.length) { const u = await signedUrls(need); if (!gone) urls = { ...urls, ...u }; }
    } catch (e) { if (s === n && !gone) err = errMsg(e); }
  }
  $: $confirmationsTick, load();
  $: all = rows || []; $: cnt = counts(all); $: at = f ?? 0; $: list = all.filter(o => stageOf(o) === at); $: shown = brief ? list.slice(0, 8) : list; $: cur = open && all.find(o => o.id === open);
  const done = e => { open = null; f = e.detail; load(); };
</script>
<section class="ob" class:light aria-label="الطباعة على المنتجات">
  <div class="ti">الطباعة على المنتجات<small>{!rows ? '' : cnt[0] ? `${num(cnt[0])} تنتظر تأكيدك` : all.length ? 'كل الطلبيات مؤكدة' : 'لا توجد طلبيات بعد'}</small></div>
  {#if err}<div class="notice bad small" role="alert">{err} <button class="btn quiet sm" on:click={load}>إعادة المحاولة</button></div>{/if}
  <div class="ch" role="group" aria-label="مراحل طلبيات المنتجات">{#each STAGES as t, i}{#if i}<span class="pi" class:run={cnt[i - 1]} aria-hidden="true"></span>{/if}<button type="button" class="tk" class:f={cnt[i] && i} class:h={cnt[i] && !i} aria-pressed={all.length ? at === i : undefined} on:click={() => (f = i)}><i style="height:{level(cnt[i])}%"><svg viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10Q25 0 50 10T100 10T150 10T200 10T250 10T300 10T350 10T400 10V40H0z"/></svg></i><span>{t.t}<b>{num(cnt[i])}</b></span><small>{t.s}</small></button>{/each}</div>
  {#if shown.length}<div class="gd">{#each shown as o (o.id)}{@const r = route(o)}<button type="button" class="cd" on:click={() => (open = o.id)}>
      <span class="im">{#if urls[o.mockups[0]]}<img src={urls[o.mockups[0]]} alt="{o.product_name}، {o.client_name}" loading="lazy" decoding="async"/>{/if}<b dir="ltr">MD {o.code}</b><em>منذ {dur(minsSince(stageOf(o) ? o.moved_at : o.created_at))}</em></span>
      <span class="bd"><b>{o.product_name} {o.color_name} × {num(o.quantity)}</b><span dir="auto">{o.client_name || ''}</span><span>{o.supply === 'customer' ? 'المنتج من الزبون' : 'المنتج من الورشة'}</span><span class="rt" class:d={r.d}><Icon name={r.icon} size={18}/>{r.t}</span></span></button>{/each}</div>
    {#if list.length > shown.length}<a class="btn quiet" href="#objects">عرض كل الطلبيات ({num(list.length)})</a>{/if}
  {:else if rows && (all.length || !brief)}<div class="em">{STAGES[at].none}</div>{:else if !rows && !err && !brief}<div class="spinner"></div>{/if}
</section>
{#if cur}<ObjectDrawer o={cur} {urls} on:close={() => (open = null)} on:done={done} on:change={load}/>{/if}
<style>
  .ob { container-type: inline-size; display: flex; flex-direction: column; gap: 12px; } button { text-align: inherit; } button:focus-visible { outline: 2px solid #7FE3AB; outline-offset: 2px; }
  .ti { display: flex; align-items: center; gap: 10px; min-height: 30px; font-size: 15px; font-weight: 700; } .ti::before { content: ''; width: 4px; height: 20px; border-radius: 4px; background: var(--accent); } .ti small { margin-inline-start: auto; font-size: 13.5px; font-weight: 500; color: var(--muted); }
  .ch { display: flex; align-items: stretch; } .tk { --s: #16241C; --w: #1A2D22; --e: #24382C; position: relative; overflow: hidden; flex: 1 1 0; min-width: 0; min-height: 96px; border: 1px solid var(--e); border-radius: 16px; background: #101914; padding: 12px 13px; display: flex; flex-direction: column; justify-content: space-between; transition: transform .35s cubic-bezier(.34, 1.56, .64, 1), box-shadow .25s; } .tk:active { transform: scale(.97); } .tk:hover { filter: brightness(1.1); } .tk.f { --s: #1C5B3A; --w: #267A4E; --e: #2F5140; } .tk.h { --s: #6E5312; --w: #94701A; --e: #8D743E; } .tk[aria-pressed=true] { box-shadow: 0 0 0 2px #7FE3AB; }
  .tk > i { position: absolute; inset: auto 0 0 0; background: var(--s); transition: height .9s cubic-bezier(.3, 1.3, .5, 1); } .tk svg { position: absolute; left: 0; top: -9px; width: 200%; height: 10px; fill: var(--w); animation: dr 8s linear infinite; } .light svg { animation: none; } .tk > span { position: relative; display: flex; align-items: center; gap: 9px; font-weight: 600; } .tk b { margin-inline-start: auto; font-size: 27px; font-weight: 600; line-height: 1; } .tk small { position: relative; font-size: 12.5px; color: #D3DFD8; } @keyframes dr { to { transform: translateX(-50%); } }
  .pi { flex: none; width: 18px; height: 14px; align-self: center; background: #24372B; position: relative; } .pi::after { content: ''; position: absolute; inset: 4px 0; background: repeating-linear-gradient(90deg, #5CC98A 0 6px, #12241A 6px 12px); opacity: .3; } .pi.run::after { opacity: 1; }
  .gd { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(210px, calc((100% - 36px) / 4)), 1fr)); gap: 12px; } .cd { border: 1px solid var(--line); border-radius: 18px; overflow: hidden; background: linear-gradient(180deg, #131C17, #101914); display: flex; flex-direction: column; transition: transform .35s cubic-bezier(.34, 1.56, .64, 1), border-color .2s; } .cd:hover { transform: translateY(-3px); border-color: #3A7554; }
  .im { position: relative; aspect-ratio: 1.18; background: #1D3328; } img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .im b, .im em { position: absolute; top: 10px; padding: 2px 10px; border-radius: 10px; background: #0B120EE6; font-style: normal; } .im b { right: 10px; font-size: 14px; } .im em { left: 10px; font-size: 12.5px; color: #D3DFD8; }
  .bd { flex: 1; padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 3px; } .bd > b { font-size: 16px; font-weight: 600; } .bd > span { font-size: 14px; color: var(--muted); } .bd > .rt { display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 7px 10px; border-radius: 11px; background: #34D39918; color: #7CE8BB; font-size: 13.5px; font-weight: 600; } .bd > .rt.d { background: #A78BFA20; color: #CDBDFF; } .em { padding: 26px; border: 1px solid var(--line); border-radius: 16px; background: #121B16; text-align: center; color: var(--muted); }
  @container (max-width: 760px) { .ch { overflow-x: auto; padding: 3px; margin: -3px; scrollbar-width: none; } .tk { flex: 0 0 148px; } .gd { grid-template-columns: minmax(0, 1fr); } .cd { flex-direction: row; } .im { flex: none; width: 128px; aspect-ratio: auto; min-height: 128px; } .im em { display: none; } .im b { top: 8px; right: 8px; padding: 1px 8px; font-size: 12.5px; } }
  @media (prefers-reduced-motion: reduce) { svg { animation: none; } }
</style>
