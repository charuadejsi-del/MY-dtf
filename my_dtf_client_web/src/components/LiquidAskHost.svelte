<script>
 import {onMount} from 'svelte';
 import LiquidConfirm from './LiquidConfirm.svelte';
 import {liquidAsk,registerLiquidAskHost} from '../lib/liquidAsk.js';
 onMount(()=>{registerLiquidAskHost(true);return()=>registerLiquidAskHost(false);});
 const close=ok=>$liquidAsk?.done(ok);
</script>
{#if $liquidAsk}
 {#key $liquidAsk}
 <div class="lq-ask-back" role="presentation" on:click|self={()=>close(false)} on:keydown={e=>{if(e.key==='Escape')close(false);}}>
  <div class="lq-ask" class:danger={$liquidAsk.danger} role="alertdialog" aria-modal="true" aria-label={$liquidAsk.question} dir="rtl">
   <span class="lq-drop" aria-hidden="true"></span>
   <p>{$liquidAsk.question}</p>
   <LiquidConfirm autoOpen danger={$liquidAsk.danger} label={$liquidAsk.label} question="" onCancel={()=>close(false)} onConfirm={async()=>{close(true);return true;}}/>
  </div>
 </div>
 {/key}
{/if}
<style>
 .lq-ask-back{position:fixed;inset:0;z-index:120;display:grid;place-items:center;padding:16px;background:#020604a8;animation:lq-fade .22s ease both}
 @supports(backdrop-filter:blur(6px)){.lq-ask-back{backdrop-filter:blur(6px)}}
 .lq-ask{position:relative;width:min(420px,100%);padding:22px 18px 16px;border-radius:28px;border:1px solid #5CC98A66;background:linear-gradient(150deg,#1d3628f5,#08100bf5);box-shadow:0 18px 50px #000a,inset 0 1px 0 #ffffff25,0 0 24px #2FA46325;color:#eef4f0;text-align:center;animation:lq-pop .42s cubic-bezier(.18,.82,.25,1.12) both;overflow:hidden}
 .lq-ask.danger{border-color:#F05A5A77;box-shadow:0 18px 50px #000a,inset 0 1px 0 #ffffff20,0 0 24px #F05A5A25}
 .lq-ask p{margin:4px 0 14px;font-size:15px;line-height:1.6;font-weight:600}
 .lq-drop{display:block;width:44px;height:44px;margin:0 auto 6px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:radial-gradient(circle at 35% 30%,#A8E2BF,#2FA463 55%,#16502f);box-shadow:0 0 18px #2FA46370,inset 0 -4px 8px #0005;animation:lq-wobble 2.4s ease-in-out infinite}
 .lq-ask.danger .lq-drop{background:radial-gradient(circle at 35% 30%,#ffb7bd,#d8495a 55%,#6e2632);box-shadow:0 0 18px #F05A5A60,inset 0 -4px 8px #0005}
 @keyframes lq-fade{from{opacity:0}to{opacity:1}}
 @keyframes lq-pop{0%{opacity:0;transform:translateY(14px) scale(.9)}100%{opacity:1;transform:none}}
 @keyframes lq-wobble{0%,100%{border-radius:50% 50% 50% 50%/60% 60% 40% 40%;transform:translateY(0)}50%{border-radius:46% 54% 44% 56%/56% 52% 48% 44%;transform:translateY(-3px)}}
 @media(prefers-reduced-motion:reduce){.lq-ask-back,.lq-ask,.lq-drop{animation:none!important}}
</style>
