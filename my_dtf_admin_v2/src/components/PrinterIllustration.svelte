<script>
 export let printing=false;
 export let service='dtf';
</script>
<svg class="printer-art" viewBox="0 0 150 95" role="img" aria-label="رسم توضيحي لآلة طباعة صناعية">
 <ellipse cx="74" cy="87" rx="65" ry="5" fill="#020906" opacity=".7"/>
 <path d="M20 49h12v35H19zM116 49h12v35h-12z" fill="#33473e" stroke="#789184" stroke-width=".7"/>
 <path d="M24 78h100v5H24z" fill="#263b31"/>
 <path d="M14 81h25v6H14zM110 81h24v6h-24z" fill="#0b100e" stroke="#52675b"/>
 <path d="M8 19 20 9h111l11 10v33H8z" fill="#263a34" stroke="#90a69a" stroke-width="1"/>
 <path d="M20 9h111l11 10H8z" fill="#52665d"/>
 <rect x="13" y="22" width="124" height="28" rx="3" fill="#14201b" stroke="#60796c"/>
 <rect x="32" y="25" width="86" height="15" rx="2" fill="#080e0c" stroke="#536d5f"/>
 <path d="M37 28h76v4H37z" fill="#52665b"/>
 <rect x="16" y="27" width="12" height="16" rx="2" fill="#2fa463"/>
 <rect x="18" y="29" width="8" height="6" rx="1" fill="#b3ebc7"/>
 <circle cx="21" cy="39" r="1.5" fill="#d4f9e0"/>
 <rect x="122" y="27" width="11" height="12" rx="1" fill="#344b40"/>
 <path d="M124 31h7m-7 4h7" stroke="#8da89a"/>
 <rect x="13" y="44" width="124" height="9" rx="2" fill="#45594e" stroke="#72897b"/>
 <path d="M30 51h91l-8 24H37z" fill="#d5e3dc" stroke="#89a49a"/>
 {#if printing}
 <path d="M33 54h85l-3 8-80-2z" fill={service==='uvtpu'||service==='uvdtf'?'#8773be':'#2fa463'}/>
 <path d="m36 62 25-5 19 11 23-8 12 6-3 7H39z" fill="#4c8c9b"/>
 <path d="m45 64 20 8h-21zM82 64l12 7 11-6z" fill="#d2ae50"/>
 {/if}
 <path d="M28 75h96" stroke="#9aada3" stroke-width="4" stroke-linecap="round"/>
 <circle cx="11" cy="15" r="3" fill={printing?'#5ce392':'#748b7c'}/>
 <path d="M11 18v-3" stroke="#7da38a"/>
</svg>
<style>.printer-art{width:100%;height:auto;display:block;filter:drop-shadow(0 4px 4px #0005)}</style>
