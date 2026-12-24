<script>
  // Dessins plein écran de l'assistant : journée d'un employé, mois, équipe, dettes, comparaison. Les valeurs viennent du serveur.
  import { formatValue, tr, clockHours, dayName } from '../lib/assistant.js';
  export let block;
  export let lang = 'ar';
  export let unit = ''; // unité du titre : le mois s'ouvre en argent si la question portait sur le salaire
  export let ask = () => {};
  const T = (ar, fr) => tr(lang, ar, fr);
  const n = v => formatValue(v, 'n');
  const m1 = v => n(Math.round(v * 10) / 10);
  let sel = null, money = /دج|DA/.test(unit);

  // Axe des heures commun, élargi si quelqu'un vient plus tôt ou part plus tard.
  const span = (list, now) => { const t = list.flatMap(p => p.segs.flatMap(s => ends(s, now))); return [Math.min(8, ...t.map(Math.floor)) - 1, Math.max(18, ...t.map(Math.ceil)) + 1]; };
  const ends = (s, now) => { const a = clockHours(s.in ?? s.out), b = clockHours(s.out ?? now ?? s.in); return [a, b < a ? 24 : b]; };
  $: rows = block.type === 'day' ? [block] : block.type === 'lanes' ? block.people : [];
  $: [h0, h1] = rows.length ? span(rows, block.now) : [7, 21];
  $: X = h => (h - h0) / (h1 - h0) * 100;
  $: hours = Array.from({ length: Math.floor((h1 - h0) / 2) }, (_, i) => Math.ceil(h0 / 2) * 2 + (h0 % 2 ? 0 : 2) + i * 2).filter(h => h < h1);
  $: dots = (seen => (block.entries || []).map(e => { const h = clockHours(e.in), k = Math.round(h * 5); seen[k] = (seen[k] || 0) + 1; return { x: X(h), y: Math.min(3, seen[k] - 1) * 10, t: `${e.day} · ${e.in}`, on: e.day === block.day }; }).filter(d => d.x >= 0 && d.x <= 100))({});
  $: duration = h => { const m = Math.round(h * 60); return T(`${Math.floor(m / 60)} سا و${m % 60} د`, `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`); };

  $: val = d => money ? d.amount || 0 : d.hours;
  $: top = block.type === 'month' ? Math.max(1, ...block.days.map(val)) : 1;
  $: best = block.type === 'month' ? block.days.findIndex(d => val(d) === top) : -1;
  $: cur = block.type === 'month' ? block.days[sel ?? best] : null;

  $: ballSize = block.type === 'bubbles' ? 88 / Math.max(1, block.items.reduce((s, i) => s + Math.sqrt(i.value), 0)) : 0;
  $: pick = block.type === 'bubbles' ? block.items[sel ?? 0] : null;
  $: far = block.type === 'versus' ? Math.max(1, ...block.items.flatMap(i => [i.a, i.b])) : 1;
  $: tone = d => d < 0 ? '#FF9C93' : '#3BE07C';
</script>

<div class="scene" style="--half:{lang === 'fr' ? '-50%' : '50%'};--org:{lang === 'fr' ? 'left' : 'right'};--to:{lang === 'fr' ? '90deg' : '270deg'}">
{#if block.type === 'day'}
  {#if block.segs.length}
    <div class="day">
      {#if block.segs[0].in}<div class="ball" data-slot="ball" style="inset-inline-start:calc({X(clockHours(block.segs[0].in))}% - 36px)"></div>{/if}
      {#if block.segs.at(-1).out}<div class="out" style="inset-inline-start:{X(ends(block.segs.at(-1))[1])}%"><b dir="ltr">{block.segs.at(-1).out}</b><small>{T('خرج', 'Sortie')}</small></div>
      {:else if block.now}<div class="out" style="inset-inline-start:{X(clockHours(block.now))}%"><b>{T('مازال هنا', 'Encore là')}</b></div>{/if}
      <div class="track">{#each block.segs as s}{@const e = ends(s, block.now)}<div class="fill" class:live={!s.out && block.now} class:odd={!s.in || (!s.out && !block.now)} style="inset-inline-start:{X(e[0])}%;width:{Math.max(1.5, X(e[1]) - X(e[0]))}%">{#if block.segs.length === 1 && s.out && block.hours > 0}<bdi>{duration(block.hours)}</bdi>{/if}</div>{/each}</div>
      {#if dots.length > 2}<div class="dots">{#each dots as d}<i class:on={d.on} title={d.t} style="inset-inline-start:{d.x}%;top:{d.y}px"></i>{/each}</div>{/if}
      <div class="axis">{#each hours as h}<span style="inset-inline-start:{X(h)}%"><bdi dir="ltr">{String(h).padStart(2, '0')}:00</bdi></span>{/each}</div>
    </div>
    <div class="notes">{#if block.usual_in && dots.length > 2}<span>{T('كل نقطة هي دخوله في يوم من الشهر، والمعتاد', 'Chaque point est son entrée un jour du mois, d’habitude')} <b dir="ltr">{block.usual_in}</b></span>{/if}
      {#if block.longest}<span class="hi">{T('أطول يوم له هذا الشهر', 'Sa plus longue journée du mois')}</span>{/if}
      {#if block.status === 'needs_review'}<span class="wa">{T('بصمة ناقصة، تحتاج مراجعة', 'Pointage incomplet, à vérifier')}</span>{/if}</div>
  {:else}<div class="notes big">{T('لم يبصم في هذا اليوم', 'Aucun pointage ce jour-là')}{#if block.last_day}{T('، ', ', ')}{T('آخر بصمة', 'dernier pointage')} <bdi dir="ltr">{block.last_day}</bdi>{/if}</div>{/if}

{:else if block.type === 'month'}
  <div class="top"><span class="avg">{#if !money}<i></i>{T('معدّل اليوم', 'Moyenne par jour')} <bdi>{formatValue(block.avg_hours, 'h', lang)}</bdi>{/if}{#if block.days.some(d => d.review)}<em>{T('الأصفر يحتاج مراجعة', 'En jaune : à vérifier')}</em>{/if}</span>
    {#if block.days.some(d => d.amount > 0)}<div class="sw"><button class:on={!money} on:click={() => (money = false)}>{T('الساعات', 'Heures')}</button><button class:on={money} on:click={() => (money = true)}>{T('الأجر', 'Salaire')}</button></div>{/if}</div>
  <div class="bars" class:many={block.days.length > 16}>
    {#if !money}<div class="line" style="bottom:{block.avg_hours / top * 165 + 28}px"></div>{/if}
    {#each block.days as d, i}<button class:on={i === (sel ?? best)} class:none={!val(d)} class:rev={d.review} aria-label={d.day} on:click={() => (sel = i)}>
      {#if i === best}<span class="ball sm" data-slot="ball"></span>{/if}<i style="height:{val(d) ? Math.max(6, val(d) / top * 165) : 9}px;animation-delay:{i * 22}ms"></i><small>{+d.day.slice(8)}</small></button>{/each}
  </div>
  <div class="notes big"><span><b>{dayName(cur.day, lang)}</b>: {#if cur.hours > 0}<bdi>{duration(cur.hours)}</bdi>{#if cur.in}{T('، من', ', de')} <bdi dir="ltr">{cur.in}</bdi> {T('إلى', 'à')} <bdi dir="ltr">{cur.out ?? '—'}</bdi>{/if}{#if cur.amount != null}{T('، ', ', ')}<bdi>{formatValue(cur.amount, 'da', lang)}</bdi>{/if}{:else}{T('لم يبصم', 'pas de pointage')}{/if}</span>{#if cur.review}<span class="wa">{T('يحتاج مراجعة', 'À vérifier')}</span>{/if}</div>

{:else if block.type === 'lanes'}
  <div class="lanes">{#each block.people as p, k}<div class="lane"><b class="nm"><bdi>{p.name}</bdi></b>
    <span class="tr">{#each p.segs as s, j}{@const e = ends(s, block.now)}<span class="fill" class:live={!s.out && block.now} class:odd={!s.in || (!s.out && !block.now) || p.status === 'needs_review'} style="inset-inline-start:{X(e[0])}%;width:{Math.max(2, X(e[1]) - X(e[0]))}%;animation-delay:{k * 55}ms">{#if p.segs.length === 1}<bdi dir="ltr">{s.in ?? '?'}</bdi><bdi dir="ltr">{s.out ?? (block.now ? T('هنا', 'là') : '?')}</bdi>{/if}</span>{/each}</span>
    <bdi class="hr">{p.hours > 0 ? formatValue(Math.round(p.hours * 10) / 10, 'h', lang) : '—'}</bdi></div>{/each}</div>
  {#if block.absent.length}<div class="notes"><span><b class="wa">{block.absent.length > 1 ? block.absent.length + ' ' : ''}{block.absent.length > 1 ? T('لم يبصموا:', 'sans pointage :') : T('لم يبصم:', 'Pas pointé :')}</b> {#each block.absent as a, i}<bdi>{a}</bdi>{i < block.absent.length - 1 ? T('، ', ', ') : ''}{/each}</span></div>{/if}

{:else if block.type === 'bubbles'}
  <div class="balls">{#each block.items as b, i}{@const w = Math.min(34, Math.max(3.4, Math.sqrt(b.value) * ballSize))}<button class:on={i === (sel ?? 0)} class:in={w > 11} class:mid={w <= 19} aria-label="{b.label} {b.value}" on:click={() => (sel = i)} style="width:{w}%;animation-delay:{i * 90}ms"><b dir="ltr">{n(b.value)}</b><span><bdi>{b.label}</bdi></span></button>{/each}</div>
  <div class="pick"><div class="grow"><b><bdi>{pick.label}</bdi>: <bdi>{formatValue(pick.value, 'da', lang)}</bdi></b><small>{Math.round(pick.value / block.total * 100)}% {T('من كل الديون', 'du total des dettes')}</small></div>
    <button class="gold" on:click={() => ask(T(`اكتب رسالة تذكير بالدين لـ ${pick.label}`, `Écris un message de rappel de dette pour ${pick.label}`))}>{T('اكتب له رسالة تذكير', 'Écrire un rappel')}</button></div>
  <div class="notes">{#if block.others}<span>{T(`وهناك ${block.others} زبائن آخرين عليهم`, `Et ${block.others} autres clients doivent`)} <bdi>{formatValue(block.others_total, 'da', lang)}</bdi></span>{/if}{#if block.at_carrier > 0}<span>{T('عند Yalidine، وليس دينًا:', 'Chez Yalidine, pas une dette :')} <bdi>{formatValue(block.at_carrier, 'da', lang)}</bdi></span>{/if}</div>

{:else if block.type === 'versus'}
  <div class="vs">{#each block.items as m}<div class="mach"><b class="nm"><bdi>{m.label}</bdi></b>
    <span class="two"><span><i class="old" style="width:{Math.max(.6, m.a / far * 100)}%"></i><small>{dayName(block.a, lang)} <bdi dir="ltr">{m1(m.a)}</bdi></small></span><span><i class="new" style="width:{Math.max(.6, m.b / far * 100)}%;background:{tone(m.diff)}"></i><strong>{dayName(block.b, lang)} <bdi dir="ltr">{m1(m.b)}</bdi></strong></span></span>
    <b class="df" style="color:{tone(m.diff)}"><bdi dir="ltr">{m.diff > 0 ? '+' : ''}{m1(m.diff)}</bdi> <small>{T('م', 'm')}</small></b></div>{/each}</div>
{/if}
</div>

<style>
  .day { position: relative; padding-top: 78px; font-variant-numeric: tabular-nums; } .ball { position: absolute; top: 2px; width: 72px; height: 72px; } .ball.sm { position: static; width: 46px; height: 46px; margin-bottom: 3px; flex: none; align-self: center; }
  .out { position: absolute; top: 18px; transform: translateX(var(--half)); text-align: center; white-space: nowrap; } .out b { display: block; font-size: 25px; line-height: 1.1; } .out small { font-size: 14px; color: #BFDCCA; }
  .track { position: relative; height: 88px; border-radius: 26px; background: #0C2617; overflow: hidden; } .fill { position: absolute; top: 0; bottom: 0; border-radius: 26px; background: linear-gradient(var(--to), #7DFFAE, #23B95B 45%, #0F7A38); color: #03170A; font-weight: 700; font-size: 23px; display: flex; align-items: center; justify-content: center; white-space: nowrap; transform-origin: var(--org); animation: wide 1.1s .2s cubic-bezier(.16,1,.3,1) backwards; }
  .fill.odd { background: #FFD56B; } .fill.live::after { content: ''; position: absolute; inset-inline-end: 0; top: 0; bottom: 0; width: 8px; background: #fff; border-radius: 4px; animation: pulse 1.4s ease-in-out infinite; }
  .dots { position: relative; height: 42px; margin-top: 12px; } .dots i { position: absolute; width: 9px; height: 9px; border-radius: 50%; background: #BFDCCA99; transform: translateX(var(--half)); } .dots i.on { background: #7DFFAE; }
  .axis { position: relative; height: 24px; margin-top: 6px; font-size: 14px; color: #BFDCCA; } .axis span { position: absolute; transform: translateX(var(--half)); }
  .notes { display: flex; flex-wrap: wrap; gap: 6px 36px; margin-top: 14px; font-size: 17px; line-height: 1.7; color: #D3EBDC; } .notes:empty { display: none; } .notes.big { font-size: 20px; color: #F2FBF5; } .hi { color: #7DFFAE; font-weight: 600; } .wa { color: #FFD56B; font-weight: 600; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; min-height: 44px; } .avg { display: flex; align-items: center; gap: 9px; font-size: 16px; } .avg em { font-style: normal; color: #FFD56B; margin-inline-start: 14px; } .avg i { width: 34px; border-top: 2px dashed #F2FBF599; }
  .sw { display: flex; background: #0C2617; border-radius: 22px; padding: 4px; } .sw button { min-height: 38px; padding: 0 18px; border-radius: 19px; font-weight: 600; color: #BFDCCA; } .sw .on { background: #F4FCF7; color: #06130B; }
  .bars { position: relative; display: flex; align-items: flex-end; gap: 7px; height: 246px; } .bars button { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; padding: 0; } .bars i { display: block; border-radius: 9px; background: #1C6B39; transform-origin: bottom; animation: tall .8s cubic-bezier(.16,1,.3,1) backwards; } .bars button:hover i { background: #2A8C4E; } .bars .on i { background: linear-gradient(#7DFFAE, #1FAF55) !important; } .bars .rev i { background: #8A6B1C; } .bars .none i { background: transparent; border: 1px solid #BFDCCA73; } .bars small { height: 28px; padding-top: 6px; text-align: center; font-size: 14px; color: #D3EBDC; } .bars .on small { color: #7DFFAE; font-weight: 700; }
  .line { position: absolute; left: 0; right: 0; border-top: 2px dashed #F2FBF573; z-index: 1; pointer-events: none; }
  .lanes { display: grid; gap: 9px; } .lane { display: grid; grid-template-columns: minmax(120px, 210px) minmax(0, 1fr) 74px; align-items: center; gap: 16px; } .nm { font-size: 16.5px; overflow: hidden; text-overflow: ellipsis; } .hr { font-size: 16.5px; font-weight: 700; text-align: end; white-space: nowrap; }
  .tr { position: relative; display: block; height: 42px; border-radius: 14px; background: #0C2617; overflow: hidden; } .tr .fill { border-radius: 14px; background: #35B565; font-size: 14.5px; justify-content: space-between; padding: 0 11px; } .tr .fill.odd { background: #FFD56B; }
  .balls { display: flex; align-items: flex-end; justify-content: space-between; gap: 1%; border-bottom: 2px solid #FFD56B59; max-width: 800px; min-height: 90px; } .balls button { position: relative; flex: none; aspect-ratio: 1; padding: 0; border-radius: 50%; background: radial-gradient(circle at 34% 24%, #FFFBEA 0 4%, #FFE59A 16%, #F2B82E 55%, #9A6500 100%); color: #241A00; display: flex; flex-direction: column; align-items: center; justify-content: center; overflow: hidden; animation: drop .9s cubic-bezier(.4,0,.6,1) backwards; } .balls button.on { box-shadow: 0 0 0 4px #06130B, 0 0 0 8px #FFF3C9; } .balls b, .balls span { display: none; } .balls .in b { display: block; font-size: clamp(19px, 3.3cqi, 44px); line-height: 1.2; } .balls .in span { display: block; font-size: 14.5px; font-weight: 600; max-width: 84%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; } .balls .in.mid b { font-size: clamp(13px, 1.6cqi, 20px); } .balls .in.mid span { font-size: 12.5px; }
  .pick { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; max-width: 980px; margin-top: 18px; } .pick b { display: block; font-size: 25px; line-height: 1.4; } .pick small { font-size: 16px; color: #BFDCCA; } .gold { min-height: 50px; padding: 0 25px; border-radius: 25px; background: #FFD56B; color: #241A00; font-weight: 700; font-size: 16.5px; } .gold:hover { background: #FFE296; }
  .vs { display: grid; gap: 26px; } .mach { display: grid; grid-template-columns: minmax(120px, 190px) minmax(0, 1fr) 130px; gap: 18px; align-items: center; } .mach .nm { font-size: 19px; } .two { display: grid; gap: 6px; } .two > span { padding-inline-end: var(--tail, 210px); display: flex; align-items: center; gap: 12px; white-space: nowrap; } .two i { flex: none; border-radius: 12px; transform-origin: var(--org); animation: wide 1s cubic-bezier(.16,1,.3,1) backwards; } .old { height: 20px; background: #BFDCCA66; border-radius: 8px !important; } .new { height: 44px; animation-delay: .25s !important; } .two small { font-size: 14.5px; color: #BFDCCA; } .two strong { font-size: 17px; } .df { font-size: 29px; text-align: end; white-space: nowrap; } .df small { font-size: 16px; }
  @keyframes wide { from { transform: scaleX(0); } } @keyframes tall { from { transform: scaleY(0); } } @keyframes pulse { 50% { opacity: .25; } } @keyframes drop { 0% { transform: translateY(-420px); } 62% { transform: translateY(0); } 78% { transform: translateY(-20px); } 100% { transform: none; } }
  @media (max-width: 900px) { .lane { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; } .lane .tr { grid-column: 1 / -1; grid-row: 2; height: 36px; } .bars { height: 240px; gap: 5px; } .ball.sm { width: 34px; height: 34px; } .two > span { --tail: 140px; } .two small { font-size: 13px; } .bars.many { gap: 2px; } .bars.many small { font-size: 10px; } .bars i { border-radius: 5px; } .mach { grid-template-columns: minmax(0, 1fr) auto; gap: 6px 12px; } .two { grid-column: 1 / -1; grid-row: 2; } .two strong { font-size: 14px; } .new { height: 34px; } .track { height: 72px; } .fill { font-size: 19px; } .axis { font-size: 12px; } .notes { font-size: 15.5px; } .notes.big { font-size: 17px; } .balls .in.mid b, .balls .in.mid span { display: none; } .balls .in b { font-size: 18px; } .balls .in span { font-size: 12px; } .pick b { font-size: 20px; } }
  @media (prefers-reduced-motion: reduce) { .fill, .bars i, .balls button, .two i, .fill.live::after { animation: none !important; } }
</style>
