<script>
  // Lignes de lecture à côté de l'anneau. Une ligne choisie s'allume aussi dans le dessin.
  import { TONES } from '../lib/assistantScenes.js';
  import { tr } from '../lib/assistant.js';
  export let view;
  export let lang = 'ar';
  export let title = '';
  export let money = false;
  export let pick = () => {}; // (index) choisi dans le dessin
  export let go = null; // ligne d'accueil : ouvre une commande ou une question
  export let setMoney = () => {};
  export let ask = () => {};
  let all = false;
  $: rows = all ? view.rows : view.rows.slice(0, 9);
  const hit = r => r.i !== undefined && r.i >= 0 ? pick(r.i) : go?.(r);
</script>

{#if title}<h4>{title}</h4>{/if}
{#if view.toggle}<div class="sw"><button class:on={!money} aria-pressed={!money} on:click={() => setMoney(false)}>{tr(lang, 'الساعات', 'Heures')}</button><button class:on={money} aria-pressed={money} on:click={() => setMoney(true)}>{tr(lang, 'الأجر', 'Salaire')}</button></div>{/if}
<div class:dense={view.rows.length > 6}>
  {#each rows as r, k (r.n + k)}
    <svelte:element this={r.i >= 0 || (go && (r.q || r.order)) ? 'button' : 'div'} class="row" class:on={r.on} style="animation-delay:{.16 + k * .05}s" on:click={() => hit(r)} role={r.i >= 0 || (go && (r.q || r.order)) ? undefined : 'presentation'}>
      <i style="background:{TONES[r.c]};box-shadow:0 0 12px {TONES[r.c]}"></i><span class="n"><bdi>{r.n}</bdi></span>{#if r.s}<span class="s"><bdi dir={/[\u0600-\u06ff]/.test(r.s) && !/\d/.test(r.s) ? 'auto' : 'ltr'}>{r.s}</bdi></span>{/if}<b style={r.tint ? `color:${TONES[r.c]}` : ''}><bdi>{r.v}</bdi></b>
    </svelte:element>
  {/each}
</div>
{#if view.rows.length > 9}<button class="more" on:click={() => (all = !all)}>{all ? tr(lang, 'عرض أقل', 'Réduire') : `${tr(lang, 'عرض الكل', 'Tout afficher')} (${view.rows.length})`}</button>{/if}
{#each view.notes as t}<div class="note" style={t.c ? `color:${TONES[t.c]}` : ''}>{t.t}{#each t.names || [] as a, i}<bdi class="nm">{a}</bdi>{i < t.names.length - 1 ? tr(lang, '، ', ', ') : ''}{/each}</div>{/each}
{#if view.cta}<button class="cta" on:click={() => ask(view.cta.q)}>{view.cta.t}</button>{/if}

<style>
  h4 { font-size: 16px; font-weight: 600; color: #BFE8CD; margin: 0 12px 6px; }
  .row { width: 100%; min-height: 46px; display: flex; align-items: center; gap: 12px; padding: 5px 12px; border-radius: 14px; color: #F0FFF5; text-align: start; font-size: 16px; animation: rise .6s cubic-bezier(.16,1,.3,1) backwards; } .dense .row { min-height: 41px; } button.row { transition: background .2s; } button.row:hover { background: #26F06817; } .row.on { background: #26F0681F; } .row.on .n { font-weight: 700; }
  .row i { flex: none; width: 9px; height: 9px; border-radius: 50%; } .n { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .s { color: #BFE8CD; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .row b { font-size: 18px; min-width: 54px; text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; } .s { font-variant-numeric: tabular-nums; }
  .sw { display: inline-flex; padding: 4px; border-radius: 24px; border: 1px solid #96F0B94D; margin-bottom: 12px; } .sw button { min-height: 40px; padding: 0 20px; border-radius: 20px; font-weight: 600; color: #BFE8CD; } .sw .on { background: #26F068; color: #02140A; }
  .note { margin-top: 12px; padding: 0 12px; font-size: 16.5px; line-height: 1.6; color: #D5F5E0; } .nm { color: #D5F5E0; } .more { min-height: 40px; padding: 0 12px; color: #9BFFC4; font-weight: 600; font-size: 14.5px; }
  .cta { min-height: 50px; margin: 14px 12px 0; padding: 0 24px; border-radius: 25px; border: 1px solid #FFC846; color: #FFC846; font-size: 17px; font-weight: 700; box-shadow: 0 0 24px #FFBE3273; } .cta:hover { background: #FFC8461F; }
  @keyframes rise { from { transform: translateY(22px); opacity: 0; } } @media (prefers-reduced-motion: reduce) { .row { animation: none; } }
</style>
