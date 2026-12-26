<script>
  // Le film qui sort de la machine. La position suit les relevés : entre deux relevés le film glisse vers le dernier connu, jamais plus loin.
  import FilmView from './FilmView.svelte';
  export let film = null; export let files = {}; export let pct = null; export let run = false; export let dark = false; export let mini = false; export let planned = null; export let key = '';
  let w = 0, h = 0, ms = 0, last = null, at = 0, lastKey = null;
  $: side = mini ? 0 : w > 560 ? 62 : 44; $: right = mini ? 0 : 42; $: headY = mini ? 34 : Math.round(h * .3); $: half = mini ? 6 : 36;
  $: width = film?.width || 58; $: s = Math.max(1, (w - side - right) / width);
  $: long = film?.length || (planned > 0 ? planned * 100 : 100); $: H = long * s; $: pos = pct == null ? 0 : pct / 100;
  $: glide(pos, key);
  function glide(p, k) {
    const t = performance.now(), wait = t - at;
    if (p === last && k === lastKey) return;
    ms = last == null || k !== lastKey || p < last ? 0 : Math.min(15000, Math.max(600, wait)); last = p; lastKey = k; at = t;
  }
  $: slide = `transform:translateY(${(pos * H).toFixed(1)}px);transition-duration:${run ? ms : Math.min(ms, 600)}ms`;
  // Seules les pièces proches de la fenêtre sont dessinées (planches de 1500 pièces).
  $: near = Math.floor((H - headY - pos * H) / s / 20) * 20; $: from = near - 60; $: to = near + h / s + 60;
  // Règle en mètres de la machine, comptés depuis le début de l'impression.
  $: real = planned > 0 ? planned * 100 : long; $: k = H / real; $: step = k >= 4 ? 10 : k >= 2 ? 20 : 50;
  $: a = Math.max(0, Math.floor((pos * real - (h - headY) / k - 40) / step)); $: b = Math.min(Math.floor(real / step), Math.ceil((pos * real + headY / k + 40) / step));
  $: ticks = mini || !w ? [] : Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) * step);
</script>
<div class="rl" class:mini class:run dir="ltr" aria-hidden="true" bind:clientWidth={w} bind:clientHeight={h} style="--y:{headY}px">
  {#if w}
    {#if !mini}<div class="ru" style="width:{side - 6}px"><div class="mv" style="top:{headY - H}px;height:{H}px;{slide}">{#each ticks as v (v)}<i style="bottom:{v * k - 9}px"><b>{v && v % 100 === 0 ? v / 100 + ' m' : v}</b><u class:big={v % 50 === 0}></u></i>{/each}</div></div>{/if}
    <div class="fl" class:dark style="left:{side}px;width:{width * s}px">
      {#if film}<div class="mv" style="top:{headY - H}px;height:{H}px;{slide}"><FilmView {film} {files} {s} {from} {to} rulers={false} {dark}/></div>{/if}
      <div class="veil"></div><div class="sh"></div>{#if !mini}<div class="gloss"></div>{/if}
    </div>
    {#if !mini}<div class="ro t" style="left:{side - 20}px;width:{width * s + 40}px"></div><div class="ro d" style="left:{side - 20}px;width:{width * s + 40}px"></div>{/if}
    <div class="hd" style="top:{headY - half}px;left:{mini ? 0 : side - 44}px;width:{width * s + (mini ? 0 : 64)}px"><s></s><em style="left:{mini ? 0 : 44}px;width:{width * s}px"></em>
      <div class="go" style="--w:{Math.max(0, width * s - (mini ? 46 : 100))}px;left:{mini ? 0 : 28}px"><span class="cr">{#if !mini}<u></u><u></u><u></u><u></u><q></q>{/if}</span></div></div>
  {/if}
</div>
<style>
  .rl { position: relative; overflow: hidden; height: clamp(340px, calc(100vh - 510px), 700px); border-radius: 26px; background: radial-gradient(520px 380px at 50% var(--y), var(--gl, #ffffff0d), transparent 72%), linear-gradient(180deg, #0A130E, #101C16 45%, #080F0B); box-shadow: inset 0 0 0 1px #ffffff14; }
  .run { --gl: #8B6CFF57; } .mini { height: 112px; border-radius: 16px; }
  .mv { position: absolute; left: 0; will-change: transform; transition: transform 0ms linear; }
  .ru { position: absolute; left: 0; top: 0; bottom: 0; overflow: hidden; -webkit-mask: linear-gradient(180deg, transparent 40px, #000 60px); mask: linear-gradient(180deg, transparent 40px, #000 60px); } .ru .mv { right: 0; }
  .ru i { position: absolute; right: 0; height: 18px; display: flex; align-items: center; gap: 6px; font-style: normal; } .ru b { font-size: 13px; font-weight: 400; color: #C3D1C9; white-space: nowrap; } .ru u { width: 8px; height: 2px; background: #8A9B91; } .ru u.big { width: 14px; }
  .fl { position: absolute; top: 0; bottom: 0; overflow: hidden; background: linear-gradient(100deg, #D5E1DB, #F8FBF9 38%, #E9F0EC 62%, #D3DFD9); } .fl.dark { background: linear-gradient(100deg, #223029, #17211C 40%, #26352D); }
  .fl :global(.film) { border-radius: 0; box-shadow: none; background: none; }
  .veil { position: absolute; left: 0; right: 0; top: 0; height: var(--y); background: linear-gradient(180deg, #D6E2DBF2, #F0F6F3DB); } .dark .veil { background: linear-gradient(180deg, #17211CF2, #1D2923DB); }
  .sh { position: absolute; left: 0; right: 0; top: var(--y); height: 110px; background: linear-gradient(180deg, #060E0A8c, transparent); } .mini .sh { height: 34px; } .gloss { position: absolute; inset: 0; background: linear-gradient(105deg, transparent 30%, #ffffff3d 42%, #ffffff0a 50%, transparent 62%); } .dark .gloss { opacity: .35; }
  .ro { position: absolute; height: 46px; border-radius: 12px; background: repeating-linear-gradient(180deg, #ffffff0d 0 1px, transparent 1px 12px), linear-gradient(180deg, #0B1410, #5E7268 34%, #A9BDB2 46%, #42544B 66%, #0A120E); } .ro.t { top: -12px; box-shadow: 0 16px 26px #0008; } .ro.d { bottom: -12px; box-shadow: 0 -16px 26px #0007; }
  .hd { position: absolute; height: 74px; border-radius: 22px; background: linear-gradient(180deg, #34463D, #1A2620 40%, #0D1511); box-shadow: inset 0 1px 0 #ffffff47, 0 22px 36px -8px #000b; } .mini .hd { height: 12px; border-radius: 0; box-shadow: none; }
  .hd s { position: absolute; left: 24px; right: 24px; top: 34px; height: 8px; border-radius: 8px; background: linear-gradient(180deg, #060B08, #51635A); } .mini .hd s { display: none; }
  .hd em { position: absolute; bottom: -3px; height: 5px; border-radius: 5px; background: #ffffff24; } .run .hd em { background: linear-gradient(90deg, #8B6CFF, #D9CCFF, #8B6CFF); box-shadow: 0 0 22px 4px #9678ffbf; } .mini .hd em { bottom: -2px; height: 3px; }
  .go { position: absolute; top: 5px; } .cr { position: relative; display: flex; justify-content: center; gap: 6px; width: 132px; height: 69px; padding-top: 14px; border-radius: 16px; background: linear-gradient(180deg, #F1F6F3, #B9C8C0 55%, #7F9288); box-shadow: 0 12px 22px #0009, inset 0 1px 0 #fff; } .mini .go { top: -7px; } .mini .cr { width: 46px; height: 24px; padding: 0; border-radius: 8px; box-shadow: 0 4px 10px #0008; }
  .cr u { width: 18px; height: 26px; border-radius: 6px; background: linear-gradient(180deg, #27C3F3, #0787B4); } .cr u:nth-child(2) { background: linear-gradient(180deg, #FF5FA8, #C01463); } .cr u:nth-child(3) { background: linear-gradient(180deg, #FFE05A, #DDA800); } .cr u:nth-child(4) { background: linear-gradient(180deg, #4A524E, #0B0F0D); }
  .cr q { position: absolute; left: 18px; right: 18px; bottom: 9px; height: 6px; border-radius: 6px; background: #5D6B64; } .cr q::before { content: none; } .cr q::after { content: none; } .run .cr q { background: #EDE6FF; box-shadow: 0 0 18px 6px #9678fff2; }
  .cr { animation: sweep 1.15s cubic-bezier(.45, .05, .55, .95) infinite alternate paused; } .run .cr { animation-play-state: running; }
  @keyframes sweep { from { transform: translateX(0); } to { transform: translateX(var(--w)); } }
</style>
