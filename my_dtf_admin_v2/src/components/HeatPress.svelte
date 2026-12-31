<script>
  // Presse à chaud dessinée : l'article sous le plateau, le plateau descend quand une quantité est enregistrée.
  import { lightMotion } from '../lib/lightMotion.js';
  export let kind = 'flat'; export let screen = ''; export let on = false; export let hit = false; export let label = 'مكبس حراري';
  const light = lightMotion();
</script>
<div class="hp" class:hit class:light class:off={!on}><svg viewBox="0 0 640 390" preserveAspectRatio="xMidYMax meet" role="img" aria-label={label}>
  <defs><linearGradient id="hpm" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5C7467"/><stop offset=".5" stop-color="#33463B"/><stop offset="1" stop-color="#1B2721"/></linearGradient><linearGradient id="hps" x1="0" x2="1"><stop offset="0" stop-color="#1C2822"/><stop offset=".35" stop-color="#6E877A"/><stop offset=".6" stop-color="#3A4E43"/><stop offset="1" stop-color="#18221D"/></linearGradient><linearGradient id="hph" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#7A3411"/><stop offset="1" stop-color="#FF9A4D"/></linearGradient><radialGradient id="hpg"><stop offset="0" stop-color="#FF8A3C" stop-opacity=".55"/><stop offset="1" stop-color="#FF8A3C" stop-opacity="0"/></radialGradient><linearGradient id="hpw" x1="0" x2="1"><stop offset="0" stop-color="#B9C6BF"/><stop offset=".3" stop-color="#fff"/><stop offset=".7" stop-color="#E9F0EC"/><stop offset="1" stop-color="#A7B5AD"/></linearGradient><linearGradient id="hpd" x1="0" x2="1"><stop offset="0" stop-color="#1A211E"/><stop offset=".35" stop-color="#46524C"/><stop offset="1" stop-color="#151B18"/></linearGradient>
    <g id="hpa"><rect x="-26" y="-22" width="52" height="44" rx="9" fill="#2FA463"/><path d="M-14 8l9-14 8 10 5-6 8 10z" fill="#fff"/><circle cx="12" cy="-10" r="5" fill="#FFD66B"/></g></defs>
  <ellipse cx="320" cy="368" rx="250" ry="13" opacity=".45"/><rect x="286" y="30" width="68" height="300" rx="14" fill="url(#hps)"/>
  <rect x="110" y="318" width="420" height="44" rx="16" fill="url(#hpm)"/><rect x="110" y="318" width="420" height="4" rx="2" fill="#8FA89B" opacity=".7"/><rect x="140" y="360" width="46" height="10" rx="4" fill="#101814"/><rect x="454" y="360" width="46" height="10" rx="4" fill="#101814"/>
  <rect x="226" y="329" width="188" height="24" rx="8" fill="#06100B" stroke="#2F6B4A"/><text x="320" y="346" text-anchor="middle">{screen}</text><circle cx="438" cy="341" r="6" fill={on ? '#5CC98A' : '#E0A33A'}/><circle cx="202" cy="341" r="6" fill="#33463B"/>
  <rect x="176" y="302" width="288" height="16" rx="7" fill="#2C3B33"/>{#if on}<ellipse class="glow" cx="320" cy="262" rx="190" ry="90" fill="url(#hpg)"/>{/if}
  <g transform="translate(320 302)">
    {#if kind === 'mug'}<path d="M46 -84h18a22 22 0 0 1 0 52h-18" fill="none" stroke="#D5DFDA" stroke-width="13"/><path d="M-52 -108h104v92a16 16 0 0 1-16 16h-72a16 16 0 0 1-16-16z" fill="url(#hpw)"/><ellipse cy="-108" rx="52" ry="9" fill="#C3CFC9"/><ellipse cy="-107" rx="43" ry="6" fill="#7F8F87"/><use href="#hpa" x="-4" y="-52"/>
    {:else if kind === 'shirt'}<path d="M-34 -112c10 12 58 12 68 0l44 20-14 34-20-7v65h-88v-65l-20 7-14-34z" fill="url(#hpd)" stroke="#5E6C65"/><path d="M-22 -110c8 13 36 13 44 0" fill="none" stroke="#5E6C65" stroke-width="4"/><use href="#hpa" y="-52"/>
    {:else if kind === 'cap'}<path d="M-56 -26c0-52 30-74 56-74s56 22 56 74z" fill="url(#hpd)" stroke="#5E6C65"/><path d="M-60 -30h120c26 4 38 14 40 26-40-10-120-12-160-4z" fill="#28322D"/><circle cy="-101" r="6" fill="#5E6C65"/><use href="#hpa" y="-56"/>
    {:else if kind === 'bag'}<path d="M-24 -84c0-38 48-38 48 0" fill="none" stroke="#CDBF9E" stroke-width="8"/><path d="M-50 -88h100l6 88h-112z" fill="#E4D9BE"/><use href="#hpa" y="-42"/>
    {:else if kind === 'book'}<rect x="-44" y="-108" width="92" height="108" rx="7" fill="#EDF3EF"/><rect x="-50" y="-110" width="92" height="110" rx="8" fill="url(#hpd)" stroke="#5E6C65"/><path d="M-36 -110v110" stroke="#5E6C65" stroke-width="3"/><path d="M26 -110v110" stroke="#2FA463" stroke-width="5"/><use href="#hpa" x="-5" y="-56"/>
    {:else}<rect x="-66" y="-84" width="132" height="84" rx="10" fill="url(#hpw)"/><use href="#hpa" y="-42"/>{/if}
  </g>
  <g class="plat"><rect x="304" y="60" width="32" height="70" rx="6" fill="url(#hps)"/><rect x="164" y="126" width="312" height="46" rx="15" fill="url(#hpm)"/><rect x="164" y="126" width="312" height="4" rx="2" fill="#A9C0B4" opacity=".8"/><rect x="182" y="172" width="276" height="13" rx="4" fill={on ? 'url(#hph)' : '#2A342F'}/><path d="M476 146h62c16 0 22-8 28-22l14-34" fill="none" stroke="#33463B" stroke-width="17" stroke-linecap="round"/><circle cx="582" cy="84" r="17" fill="#2FA463"/><circle cx="577" cy="79" r="5" fill="#A8E2BF"/></g>
  <rect x="270" y="22" width="100" height="42" rx="15" fill="url(#hpm)"/>
  <g class="steam" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"><path d="M168 240c-14-16 14-24 0-42"/><path d="M196 226c-12-14 12-22 0-38"/><path d="M474 240c-14-16 14-24 0-42"/><path d="M446 226c-12-14 12-22 0-38"/></g>
</svg></div>
<style>
  .hp { position: relative; height: 100%; min-height: inherit; border-radius: 26px; overflow: hidden; border: 1px solid #24372B; background: radial-gradient(420px 260px at 50% 60%, #1D3A2A, #0B1610); } .off { background: radial-gradient(420px 260px at 50% 60%, #18241D, #0B1610); } svg { position: absolute; inset: 0; width: 100%; height: 100%; } text { font: 700 15px ui-monospace, Consolas, monospace; fill: #8FF0BC; }
  .plat { transform: translateY(-34px); transition: transform .34s cubic-bezier(.3, 1.3, .5, 1); } .hit .plat { transform: none; } .steam { opacity: 0; } .hit .steam { animation: steam 1.1s ease-out .2s; } .glow { animation: glow 2.6s ease-in-out infinite alternate; } .light .glow { animation: none; }
  @keyframes steam { 0% { opacity: 0; transform: translateY(8px); } 35% { opacity: .5; } 100% { opacity: 0; transform: translateY(-46px); } } @keyframes glow { from { opacity: .55; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .plat { transition: none; } .glow, .hit .steam { animation: none; } }
</style>
