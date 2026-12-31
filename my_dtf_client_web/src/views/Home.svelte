<script>
  // Première page : le film imprimé, le service, son prix, et deux façons de commander.
  import { shortName, filmWidth } from '../lib/serviceName.js';
  import { t as _t } from '../lib/i18n.js';
  import { me, settings, services, myPrices, specialFor } from '../lib/store.js';
  import { view } from '../lib/view.js';
  import { service, incoming, go } from '../lib/shell.js';
  import { HERO, ROLL, PIC, PRO, sceneOf } from '../lib/scene.js';
  import { draftInfo, dropDraft } from '../lib/draft.js';
  import { READY_ACCEPT } from '../lib/fileFormats.js';
  import { da, num, cm } from '../lib/fmt.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import MissingFiles from '../components/MissingFiles.svelte';
  import Ic from '../components/Ic.svelte';
  export let param = '';
  const TEXT = { dtf: _t('للملابس'), uv: _t('للأسطح الصلبة'), tpu: _t('بارز ثلاثي الأبعاد'), sub: _t('للقمصان الرياضية') };
  $: list = ($services || []).filter(v => v.active);
  $: cur = list.find(v => v.id === $service) || list[0] || { id: 'dtf', name: 'DTF' };
  $: scene = sceneOf(cur);
  $: special = specialFor($myPrices, cur.id, $me);
  $: price = special ?? (cur.id === 'dtf' ? $settings?.price_per_meter ?? cur.price_per_meter : cur.price_per_meter);
  $: tiers = special != null ? [] : ((cur.id === 'dtf' ? $settings?.price_tiers : cur.price_tiers) || []).slice().sort((a, b) => a.min_m - b.min_m);
  $: wide0 = filmWidth(cur, $settings?.film_width_cm);
  $: about = (/auto|stick/i.test(cur.id + cur.name) ? _t('ملصقات') : TEXT[scene]) + (wide0 ? _t('، عرض ') + cm(wide0) : '');
  $: name = shortName(cur); $: fs = $view.wide ? (name.length > 9 ? 84 : name.length > 6 ? 104 : name.length > 3 ? 132 : 178) : (name.length > 9 ? 38 : name.length > 5 ? 46 : 56);
  let ready, photos, film;
  const pick = kind => e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) { incoming.set({ files, kind }); go('#/new' + (kind === 'ready' ? '/ready' : '')); } };
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tilt(e) { if (still || !film || !$view.wide) return; film.style.transform = `translate(${(e.clientX / $view.w - .5) * -26}px, ${(e.clientY / $view.h - .5) * -14}px) scale(1.02)`; }
  async function drop() { if (await liquidConfirm(_t('تحذف الطلبية المحفوظة وملفاتها من هذا الجهاز؟'), { danger: true, label: _t('احذف') })) dropDraft($me.id); }
</script>
<svelte:window on:pointermove={tilt} />
<div class="home" class:wide={$view.wide}>
  <div class="film" aria-hidden="true"><div class="par" bind:this={film}>
    {#if $view.wide}{#each Object.entries(HERO) as [k, src] (k)}{#if k === scene || k === 'dtf'}<img {src} alt="" draggable="false" class:on={k === scene} />{/if}{/each}
    {:else}{#key scene}<img class="on in" src={ROLL[scene]} alt="" draggable="false" />{/key}{/if}</div><i></i></div>
  <section class="main in">
    <h1 dir="ltr" style="font-size:{fs / 16}rem">{name}</h1>
    <p class="price"><span>{about}</span><span><b>{num(Math.round(price ?? 0))}</b> {_t`دج للمتر`}</span></p>
    {#if special != null}<p class="note">{_t`سعر خاص بك`}</p>{:else if tiers.length}<p class="note">{#each tiers as t, i}<span>{_t`من ${num(t.min_m)} م: ${da(t.price)}`}{i < tiers.length - 1 ? _t('،') : ''}</span>{/each}</p>{/if}
    {#if list.length > 1}<div class="chips vs" role="group" aria-label={_t`نوع الطباعة`}>{#each list as v (v.id)}<button class="b tag" dir="ltr" class:on={v.id === cur.id} aria-pressed={v.id === cur.id} on:click={() => service.set(v.id)}>{shortName(v)}</button>{/each}</div>{/if}
    <div class="ways">
      <button class="b go way" on:click={() => ready.click()}><span class="obj"><img src={PIC.ready} alt="" draggable="false" /></span><span class="tx"><b>{_t`ملف جاهز`}</b><small>{_t`إلى الآلة مباشرة`}</small></span></button>
      <button class="b sun way" on:click={() => photos.click()}><span class="obj two"><img src={PIC.photos} alt="" draggable="false" /></span><span class="tx"><b>{_t`صور للتصميم`}</b><small>{_t`المصمم يجهزها لك`}</small></span></button>
    </div>
    {#if $view.wide}<p class="hint">{_t`أو اسحب ملفاتك وأفلتها في أي مكان من الصفحة`}</p>{/if}
    <input bind:this={ready} type="file" multiple hidden accept={READY_ACCEPT} on:change={pick('ready')} /><input bind:this={photos} type="file" multiple hidden accept={READY_ACCEPT} on:change={pick('design')} />
  </section>
  <div class="more">
    <MissingFiles />
    {#if $settings?.is_open === false}<p class="g dim shut"><i></i><span><b>{_t`الورشة مغلقة حالياً`}</b>{$settings.open_note || _t('يمكنك إرسال طلبيتك، وتُعالج عند الفتح')}</span></p>{/if}
    {#if $draftInfo}<div class="g dim kept in"><span class="pic" aria-hidden="true"><Ic n="print" size={28} /></span><span class="t"><b>{_t`طلبيتك محفوظة`}</b><small>{$draftInfo.count === 1 ? _t('ملف واحد') : $draftInfo.count === 2 ? _t('ملفان') : _t`${num($draftInfo.count)} ملفات`}{$draftInfo.total ? _t('، ') + da($draftInfo.total) : ''}</small></span><button class="b go" on:click={() => go('#/new/draft')}>{_t`أكمل`}</button><button class="b del" aria-label={_t`احذف الطلبية المحفوظة`} on:click={drop}><Ic n="x" size={20} w={2.6} /></button></div>{/if}
    <a class="g b pro" href={PRO} target="_blank" rel="noopener"><img src={PIC.objets} alt="" /><span>{_t`الطباعة على المنتجات`}</span><Ic n="out" /></a>
  </div>
</div>
<style>
  .home { position: absolute; inset: 0; }
  .film, .par { position: absolute; inset: 0; } .par { transition: transform .9s cubic-bezier(.2,.8,.2,1); }
  .film i { position: absolute; inset: 0; background: linear-gradient(to left, rgba(2,10,5,.9) 6%, rgba(2,10,5,.72) 30%, rgba(2,10,5,.2) 48%, transparent 58%), linear-gradient(to top, rgba(2,10,5,.72), transparent 30%); }
  .film img { position: absolute; left: -9.8%; top: 0; width: 110%; height: 100%; object-fit: cover; object-position: 50% 24%; opacity: 0; transform: scale(1.08); transition: opacity .7s, transform 1.3s cubic-bezier(.2,1,.3,1); } .film img.on { opacity: 1; transform: none; }
  .main { position: absolute; right: 4.5rem; bottom: 2.75rem; width: 40rem; }
  h1 { margin: 0; font-weight: 800; line-height: 1; letter-spacing: -.03em; text-align: end; } :global([dir=rtl]) h1 { text-align: right; } :global([dir=ltr]) h1 { text-align: left; }
  .price { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; margin: 1.125rem 0 0; font-size: 1.375rem; color: #D2E6D7; } .price b { font-size: 2.375rem; color: #fff; } .price span:last-child { white-space: nowrap; }
  .note { margin: .125rem 0 0; font-size: 1.0625rem; color: #8CFFA6; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0 .375rem; } .note span { white-space: nowrap; }
  .chips { display: flex; justify-content: space-between; gap: .5rem; margin-top: 1.25rem; overflow: auto hidden; } .chips .tag { flex: 1 1 auto; justify-content: center; height: 3.375rem; padding: 0 1.5rem; border-radius: 1.6875rem; font-size: 1.0625rem; }
  .ways { display: flex; gap: .875rem; margin-top: 4.625rem; } .way { position: relative; flex: 1 1 0; height: 13.375rem; border-radius: 3.375rem; text-align: start; }
  .obj { position: absolute; inset-inline-end: .875rem; top: -3.5rem; transition: transform .7s cubic-bezier(.25,1.6,.4,1); } .obj img { display: block; width: 10.75rem; filter: drop-shadow(0 16px 16px rgba(0,30,8,.5)); animation: lFloat 5s ease-in-out infinite; } .obj.two { inset-inline-end: .5rem; top: -3.125rem; } .two img { width: 13rem; filter: drop-shadow(0 16px 16px rgba(110,60,0,.45)); animation-delay: -2.4s; }
  .way:hover .obj { transform: translateY(-14px) rotate(-3deg) scale(1.04); }
  .tx { position: absolute; inset-inline: 1.75rem .75rem; bottom: 1.25rem; } .tx b { display: block; font-size: 1.8125rem; line-height: 1.35; } .tx small { font-size: 1.0625rem; }
  .hint { margin: 1.125rem 0 0; text-align: center; font-size: 1.0625rem; color: #D2E6D7; }
  .more { position: absolute; left: 1.75rem; bottom: 1.75rem; width: 28.75rem; display: grid; gap: .875rem; }
  .pro { display: flex; align-items: center; gap: 1rem; height: 4.75rem; padding-inline: .5625rem 1.625rem; border-radius: 2.375rem; font-size: 1.1875rem; font-weight: 600; color: #fff; } .pro img { width: 3.625rem; height: 3.625rem; border-radius: 1.8125rem; object-fit: cover; } .pro span { flex: 1; } :global([dir=ltr]) .pro > :global(svg) { transform: scaleX(-1); }
  .kept { display: flex; align-items: center; gap: .75rem; height: 5.75rem; padding-inline: .75rem .375rem; border-radius: 2.875rem; } .pic { flex: none; display: grid; place-items: center; width: 4.25rem; height: 4.25rem; border-radius: 2.125rem; background: linear-gradient(120deg, #DCE9E0, #fff 50%, #D5E4DA); color: #0B7F17; }
  .t { flex: 1; min-width: 0; line-height: 1.45; } .t b { display: block; font-size: 1.1875rem; white-space: nowrap; } .t small { font-size: .9375rem; color: #D2E6D7; } .kept .go { flex: none; height: 3.75rem; padding: 0 1.5rem; border-radius: 1.875rem; font-size: 1.125rem; font-weight: 700; } .del { flex: none; width: 2.5rem; height: 3.75rem; display: grid; place-items: center; color: #D2E6D7; }
  .shut { display: flex; align-items: center; gap: .875rem; margin: 0; padding: 1rem 1.5rem; border-radius: 2.125rem; font-size: .9375rem; color: #D2E6D7; } .shut b { display: block; font-size: 1.125rem; color: #fff; } .shut i { flex: none; width: .875rem; height: .875rem; border-radius: .4375rem; background: #FFB74D; }

  .home:not(.wide) { overflow-y: auto; scrollbar-width: none; display: flex; flex-direction: column; padding-top: calc(5.5rem + env(safe-area-inset-top)); }
  .home:not(.wide) .film { position: absolute; inset: 0 0 auto; height: 52.75rem; max-height: 100%; } .home:not(.wide) .film img { left: 0; width: 100%; object-position: 50% 0; } .home:not(.wide) .film i { display: none; }
  .home:not(.wide) .main, .home:not(.wide) .more { position: relative; inset: auto; width: 100%; padding-inline: max(1rem, calc(50% - 17.5rem)); }
  .home:not(.wide) .main { margin-top: auto; padding-top: 5.5rem; background: linear-gradient(transparent, rgba(2,10,5,.55) 5rem, rgba(3,14,8,.9) 11rem, #04100A 17rem); }
  .home:not(.wide) .price { margin-top: .5rem; font-size: 1rem; } .home:not(.wide) .price b { font-size: 1.75rem; } .home:not(.wide) .note { justify-content: flex-start; font-size: .8125rem; }
  .home:not(.wide) .chips { justify-content: flex-start; margin: .75rem -1rem 0; padding-inline: 1rem; } .home:not(.wide) .chips .tag { flex: none; height: 2.875rem; padding: 0 1.125rem; border-radius: 1.4375rem; font-size: .9375rem; }
  .home:not(.wide) .ways { gap: .625rem; margin-top: 3.125rem; } .home:not(.wide) .way { height: 11.125rem; border-radius: 2.5rem; } .home:not(.wide) .obj { top: -2.5rem; inset-inline-end: .375rem; } .home:not(.wide) .obj img { width: 7.875rem; } .home:not(.wide) .two img { width: 9.5rem; } .home:not(.wide) .tx { inset-inline: 1.25rem .375rem; bottom: 1rem; } .home:not(.wide) .tx b { font-size: 1.3125rem; } .home:not(.wide) .tx small { font-size: .875rem; } :global([dir=ltr]) .home:not(.wide) .tx { inset-inline: 1.125rem .5rem; } :global([dir=ltr]) .home:not(.wide) .tx b { font-size: .96875rem; white-space: nowrap; } :global([dir=ltr]) .home:not(.wide) .tx small { font-size: .78125rem; }
  .home:not(.wide) .more { gap: .625rem; padding-block: .75rem calc(6.875rem + env(safe-area-inset-bottom)); background: #04100A; } .home:not(.wide) .kept { height: 4.75rem; } .home:not(.wide) .kept .pic { width: 3.5rem; height: 3.5rem; } .home:not(.wide) .kept .t b { font-size: 1.0625rem; } .home:not(.wide) .kept .go { height: 3.125rem; padding: 0 1.25rem; font-size: 1.0625rem; } .home:not(.wide) .pro { height: 4rem; border-radius: 2rem; font-size: 1.0625rem; } .home:not(.wide) .pro img { width: 3rem; height: 3rem; }
</style>
