<script>
  import { t as _t } from '../lib/i18n.js';
 import {fusionJobs,dismissFusion,fusionFraction} from '../lib/liquidFusion.js';
 import {liquidSurface} from '../lib/liquidPhysics.js';
 let expanded=false;
 $: active=$fusionJobs.filter(j=>j.state==='active');
 $: current=active[0]||$fusionJobs[0];
 $: fraction=current?fusionFraction(current):null;
 $: if(!current)expanded=false;
 const title=j=>j.label?j.label:j.kind==='upload'?_t('رفع الملفات'):j.kind==='download'?_t('تنزيل الملفات'):_t('تأكيد الطلبية');
 const status=j=>j.state==='success'?_t('تمت العملية بنجاح'):j.state==='error'?_t('تعذّرت العملية'):j.state==='handoff'?_t('أُرسل إلى مدير التنزيلات في المتصفح'):fusionFraction(j)===1?_t('جارٍ التحقق النهائي…'):j.kind==='download'?_t('جارٍ التنزيل / التحضير…'):j.kind==='confirm'?(j.label?_t('جارٍ التنفيذ…'):_t('جارٍ تأكيد الطلبية…')):_t('جارٍ رفع الملفات…');
 const mb=n=>(n/1048576).toFixed(1)+' MB';
</script>
{#if current}
 <aside class="fusion-island" class:expanded class:counting={current.state==='active'&&fraction!==null} aria-label={_t`حالة العمليات`}>
  <button class="fusion-summary" type="button" aria-expanded={expanded} on:click={()=>expanded=!expanded}>
   <span class="fusion-orb" class:unknown={fraction===null&&current.state==='active'} class:complete={current.state==='success'} class:failed={current.state==='error'} style:--level={((fraction??0)*100)+'%'} aria-hidden="true">
    <span class="fusion-water"></span><span class="fusion-glyph">{current.state==='success'?'✓':current.state==='error'?'!':current.kind==='download'?'↓':current.kind==='confirm'?'✓':'↑'}</span>
   </span>
   <span class="fusion-copy"><b>{title(current)}{active.length>1?' · '+active.length:''}</b><small aria-live="polite">{status(current)}</small></span>
   {#if fraction!==null&&current.state==='active'}<span class="fusion-num">{Math.floor(fraction*100)}%</span>{/if}
   <span aria-hidden="true">{expanded?'⌃':'⌄'}</span>
  </button>
  {#if expanded}
   <div class="fusion-details">
    <div class="fusion-hero" aria-hidden="true">
     <div class="fusion-tank" class:unknown={fraction===null&&current.state==='active'} class:complete={current.state==='success'} class:failed={current.state==='error'} class:still={current.state!=='active'} style:--level={((fraction??0)*100)+'%'}>
      <svg class="fusion-surface" viewBox="0 0 110 110" use:liquidSurface={{level:current.state==='success'?1:current.state==='error'?0:fraction,active:current.state==='active'}} aria-hidden="true"><path data-water="rear" fill="#A8E2BF" opacity=".48"/><path data-water="front" fill="#2FA463"/></svg>
      <div class="fusion-specular"></div>
      <span class="fusion-tank-label">{current.state==='success'?'✓':current.state==='error'?'!':current.state==='handoff'?'↗':fraction===null?(current.kind==='download'?'↓':'…'):Math.floor(fraction*100)+'%'}</span>
     </div>
    </div>
    {#each $fusionJobs as j (j.id)}
     <div class="fusion-job">
      <div class="fusion-line"><b>{title(j)}</b><small>{status(j)}</small></div>
      {#if j.state==='active'&&fusionFraction(j)!==null}
       <div class="fusion-progress" role="progressbar" aria-label={title(j)} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.floor(fusionFraction(j)*100)}><span style:width={(fusionFraction(j)*100)+'%'}></span></div>
       <small dir="ltr">{mb(j.bytes)} / {mb(j.total)}</small>
      {:else if j.state==='active'}<div class="fusion-progress indeterminate" role="progressbar" aria-label={title(j)}><span></span></div>
      {:else}<button type="button" class="fusion-dismiss" on:click={()=>dismissFusion(j.id)}>{_t`إغلاق`}</button>{/if}
     </div>
    {/each}
   </div>
  {:else if current.state!=='active'}<button class="fusion-close" type="button" aria-label={_t`إغلاق`} on:click={()=>dismissFusion(current.id)}>×</button>{/if}
 </aside>
{/if}
<style>
 .fusion-island{position:fixed;z-index:95;top:calc(64px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);width:min(365px,calc(100vw - 24px));border:1px solid #5CC98A66;border-radius:34px;background:linear-gradient(145deg,#203a2cf5,#080e0bf5);box-shadow:0 10px 34px #0008,0 1px 0 #ffffff25 inset,0 0 18px #2FA46320;color:#eef4f0;overflow:hidden;animation:island-in .36s cubic-bezier(.18,.82,.25,1.08);transition:border-radius .25s}
 .fusion-island.expanded{border-radius:24px}
 @supports(backdrop-filter:blur(12px)){.fusion-island{backdrop-filter:blur(14px) saturate(135%)}}
 .fusion-summary{border:0;background:none;color:inherit;width:100%;display:flex;align-items:center;text-align:start;gap:10px;padding:7px 11px;cursor:pointer;min-height:54px}
 .fusion-copy{min-width:0;flex:1;display:flex;flex-direction:column;line-height:1.35}.fusion-copy b{font-size:13px}.fusion-copy small,.fusion-job small{font-size:11px;color:#b3c8ba}
 .fusion-num{color:#A8E2BF;font-weight:700;direction:ltr;font-variant-numeric:tabular-nums}
 .fusion-orb{position:relative;flex:none;display:grid;place-items:center;overflow:hidden;width:39px;height:39px;border:1px solid #5CC98A99;border-radius:50%;background:#0b1a11;box-shadow:0 0 10px #2FA46355,inset 0 1px 2px #ffffff33}
 .fusion-water{position:absolute;bottom:-4px;left:-25%;width:150%;height:calc(var(--level) + 4px);background:linear-gradient(#72dba0,#197340);border-radius:45% 45% 0 0;transition:height .45s cubic-bezier(.22,.75,.2,1);animation:wave 2s ease-in-out infinite alternate}
 .fusion-orb.unknown .fusion-water{height:32%;animation:wave .9s ease-in-out infinite alternate}
 .fusion-orb.complete .fusion-water{height:110%}.fusion-orb.failed{border-color:#F05A5A;background:#5b252c}.fusion-orb.failed .fusion-water{display:none}
 .fusion-glyph{position:relative;font-size:23px;font-weight:700;text-shadow:0 1px 3px #0008}
 .fusion-orb.complete .fusion-water,.fusion-orb.failed .fusion-water{animation:none}
 .fusion-hero{display:grid;place-items:center;padding:10px 0 15px}
 .fusion-tank{position:relative;display:grid;place-items:center;width:100px;height:100px;border:1px solid #A8E2BF9a;border-radius:50%;background:#0b1710;isolation:isolate;overflow:hidden;box-shadow:0 0 0 5px #2FA46315,0 0 26px #2FA46350,inset 0 1px 3px #ffffff25;animation:tank-in .4s cubic-bezier(.18,.8,.28,1.08)}
 .fusion-fluid{position:absolute;inset:auto 0 0;height:var(--level);background:linear-gradient(#47bd79,#1a6b3e);transition:height .45s cubic-bezier(.2,.8,.2,1);z-index:-1}
 .fusion-wave{position:absolute;width:180%;height:25px;left:-40%;top:-12px;border-radius:44% 56% 48% 52%;background:#5CC98A;animation:glass-wave 2s ease-in-out infinite alternate}
 .fusion-wave.rear{background:#A8E2BF77;top:-17px;animation-duration:2.7s;animation-direction:alternate-reverse}
 .fusion-tank.unknown .fusion-fluid{height:28%}.fusion-tank.complete .fusion-fluid{height:110%}.fusion-tank.still .fusion-wave{animation:none}
 .fusion-tank.failed{border-color:#F05A5A;background:#4b222a;box-shadow:0 0 22px #F05A5A35}.fusion-tank.failed .fusion-fluid{display:none}
 .fusion-specular{position:absolute;inset:5px;border-radius:inherit;background:radial-gradient(ellipse at 28% 14%,#ffffff29,transparent 44%);border-top:1px solid #ffffff32;pointer-events:none}
 .fusion-tank-label{font-size:25px;line-height:1;font-weight:750;color:#f0fff5;text-shadow:0 2px 8px #000a;direction:ltr;font-variant-numeric:tabular-nums}
 @keyframes glass-wave{from{transform:translateX(-12%) rotate(-4deg)}to{transform:translateX(12%) rotate(4deg)}}@keyframes tank-in{from{transform:scale(.75);opacity:.5}to{transform:none;opacity:1}}
 .fusion-details{padding:0 13px 11px;max-height:45vh;overflow:auto}.fusion-job{border-top:1px solid #ffffff18;padding:9px 0;display:grid;gap:5px}.fusion-line{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:12px}
 .fusion-progress{height:8px;border-radius:10px;background:#293b31;overflow:hidden;direction:ltr}.fusion-progress span{display:block;height:100%;border-radius:10px;background:linear-gradient(90deg,#197340,#5CC98A,#A8E2BF);transition:width .4s ease;box-shadow:0 0 8px #5CC98A88}
 .fusion-progress.indeterminate span{width:35%;animation:slide 1.5s ease-in-out infinite alternate}.fusion-dismiss{font-size:12px;color:#A8E2BF;text-align:start}
 .fusion-close{position:absolute;left:4px;top:1px;width:24px;height:24px;line-height:20px;border-radius:50%;background:#18291f;color:#eef4f0}
 .fusion-island:has(.fusion-close) .fusion-summary{padding-left:25px}
 @keyframes wave{from{transform:translateX(-5%) rotate(-5deg)}to{transform:translateX(5%) rotate(5deg)}}@keyframes slide{from{transform:translateX(0)}to{transform:translateX(185%)}}@keyframes island-in{from{opacity:0;transform:translate(-50%,-9px) scale(.86)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
 @media(prefers-reduced-motion:reduce){.fusion-island,.fusion-water,.fusion-progress span,.fusion-tank,.fusion-fluid,.fusion-wave{animation:none!important;transition:none!important}}
 .fusion-tank{width:126px;height:126px;border-radius:50%;box-shadow:0 0 0 6px #2FA46312,0 0 30px #2FA46340,inset 0 2px 4px #ffffff38}
 .fusion-surface{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
 .fusion-tank.failed .fusion-surface{display:none}
 .fusion-specular{background:radial-gradient(ellipse at 26% 10%,#ffffff49,transparent 43%),radial-gradient(ellipse at 75% 95%,#A8E2BF2a,transparent 36%);border-top:1px solid #ffffff55}
 .fusion-tank-label{font-size:29px}
 .fusion-island.expanded .fusion-details{animation:details-in .34s cubic-bezier(.2,.8,.2,1) both}
 @keyframes details-in{from{opacity:0;transform:translateY(-7px) scale(.97)}to{opacity:1;transform:none}}
 @media(prefers-reduced-motion:reduce){.fusion-island.expanded .fusion-details{animation:none!important}}
 /* Téléphone : pastille compacte au centre, qui ne masque plus les lignes du récapitulatif. */
 @media(max-width:640px){
  .fusion-island:not(.expanded){width:auto;max-width:min(230px,calc(100vw - 24px));top:calc(58px + env(safe-area-inset-top,0px))}
  .fusion-island:not(.expanded) .fusion-summary{min-height:40px;padding:4px 10px;gap:8px}
  .fusion-island.counting:not(.expanded) .fusion-copy small{display:none}
  .fusion-island:not(.expanded) .fusion-copy b{font-size:12px;white-space:nowrap}
  .fusion-island:not(.expanded) .fusion-orb{width:30px;height:30px}
  .fusion-island:not(.expanded) .fusion-glyph{font-size:17px}
 }
</style>
