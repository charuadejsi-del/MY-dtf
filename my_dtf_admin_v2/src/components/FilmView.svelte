<script>
  // Film à l'échelle : chaque copie à sa place, avec l'image quand elle existe, sinon le contour et la taille.
  export let film; export let files = {}; // id -> { url, k }
  export let mode = 'pic'; export let sel = null; export let s = 10; // s = pixels par centimètre
  export let from = 0; export let to = Infinity; export let rulers = true; export let cap = Infinity; export let dark = false;
  let bad = {};
  $: W = film.width * s; $: H = Math.min(film.length, cap) * s;
  $: seen = film.placements.filter(p => p.y + p.h >= from && p.y <= Math.min(to, cap)).slice(0, 3000);
  const step = px => (px >= 4 ? 10 : px >= 1.6 ? 20 : 50);
  const ticks = (end, st, a = 0, b = Infinity) => { const o = []; for (let v = 0; v < end - st * .35; v += st) if (v >= a - st && v <= b + st) o.push(v); o.push(+end.toFixed(1)); return o; };
  $: st = step(s);
  const n1 = v => +(+v).toFixed(1);
</script>
<div class="fv" dir="ltr" class:rulers style="--s:{s}px">
  {#if rulers}<div class="rx" aria-hidden="true" style="width:{W}px">{#each ticks(film.width, st) as v, i (v)}<i class:end={v === n1(film.width)} style="left:{v * s}px"><b>{v}</b></i>{/each}</div>{/if}
  <div class="row2">
    {#if rulers}<div class="ry" aria-hidden="true" style="height:{H}px">{#each ticks(film.length, st, from, to) as v (v)}<i class:end={v === n1(film.length)} style="top:{v * s}px"><b>{v}</b></i>{/each}</div>{/if}
    <div class="film" class:dark style="width:{W}px;height:{H}px">
      {#each seen as p (p.id + '|' + p.x + '|' + p.y)}{@const f = files[p.id]}{@const w = p.w * s}{@const h = p.h * s}
        <div class="c" class:dim={sel && sel !== p.id} style="left:{p.x * s}px;top:{p.y * s}px;width:{w}px;height:{h}px">
          {#if mode === 'pic' && f?.url && !bad[f.url]}<img src={f.url} alt="" draggable="false" decoding="async" on:error={() => (bad = { ...bad, [f.url]: true })} style="width:{p.rot ? h : w}px;height:{p.rot ? w : h}px;transform:translate(-50%,-50%) rotate({p.rot ? 90 : 0}deg)"/>
          {:else}<span class="box" class:tall={h > 760} style="font-size:{Math.max(11, Math.min(32, Math.min(w, h * 1.6) / 9))}px">{#if w > 96 && h > 30}{n1(p.w)} × {n1(p.h)} cm{:else if w > 26 && h > 18}{n1(p.w)}{/if}</span>{/if}
        </div>{/each}
    </div>
  </div>
</div>
<style>
  .fv { width: max-content; } .row2 { display: flex; }
  .rx { position: relative; height: 32px; margin-left: 48px; } .ry { position: relative; width: 48px; flex: none; }
  i { position: absolute; font-style: normal; } i b { position: absolute; font-size: 13px; font-weight: 400; color: #A6B7AD; white-space: nowrap; }
  .rx i { bottom: 0; height: 11px; border-left: 1px solid #5F7568; } .rx b { bottom: 11px; left: 0; transform: translateX(-50%); } .ry i { right: 0; width: 11px; border-top: 1px solid #5F7568; } .ry b { right: 16px; top: -10px; }
  i.end { border-color: #8FF0BC; } i.end b { color: #8FF0BC; font-weight: 600; }
  .film { position: relative; flex: none; overflow: hidden; border-radius: 4px; background: linear-gradient(115deg, #fff0 40%, #ffffffa6 47%, #fff0 55%), linear-gradient(90deg, #D9E4DE, #F6FAF8 12%, #EEF4F1 60%, #D3DED8); box-shadow: 0 22px 50px #0009, inset 0 0 0 1px #fff; }
  .film.dark { background: linear-gradient(100deg, #223029, #17211C 40%, #26352D); box-shadow: 0 22px 50px #0009, inset 0 0 0 1px #ffffff38; } .dark .box { color: #C9F7DC; border-color: #5CC98A; }
  .c { position: absolute; transition: opacity .25s; } .c.dim { opacity: .16; } img { position: absolute; left: 50%; top: 50%; max-width: none; object-fit: contain; }
  .box { display: grid; place-items: center; width: 100%; height: 100%; border: 1.5px dashed #1B6E44; border-radius: 5px; background: #35A86B24; color: #0F422B; font-weight: 700; white-space: nowrap; overflow: hidden; }
  .tall { place-items: start center; padding-top: 220px; }
  @media (prefers-reduced-motion: reduce) { .c { transition: none; } }
</style>
