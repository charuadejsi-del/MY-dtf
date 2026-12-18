<script>
 import {onDestroy,tick} from 'svelte';
 import {drawFrame} from '../lib/passwordMotion.js';
 import {holdPasswordReveal,cancelPasswordReveal} from '../lib/passwordReveal.js';
 let root,field,active=false,cleanup,destroyed=false;
 onDestroy(()=>{destroyed=true;cleanup?.()});
 // A diagnostic status contains no credentials, only a local rendering outcome.
 function status(value){if(root)root.dataset.motionState=value;return value}
 export async function play(kind){
   await tick();
   if(destroyed||!root||!field)return status('unmounted');
   if(document.hidden)return status('hidden');
   if(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return status('reduced');
   cleanup?.();cancelPasswordReveal();
   const card=root.closest('.auth'),input=field.querySelector('input');
   if(!card||!input)return status('missing-field');
   // Blur first, then allow the mobile keyboard/layout to settle before measuring.
   if(document.activeElement===input){
     input.blur();
     await new Promise(resolve=>{let raf;const timeout=setTimeout(()=>{cancelAnimationFrame(raf);resolve()},100);raf=requestAnimationFrame(()=>{clearTimeout(timeout);resolve()})});
   }
   if(destroyed||document.hidden||!root.isConnected)return status('unmounted');
   const r=input.getBoundingClientRect(),b=card.getBoundingClientRect();
   if(r.width<20||r.height<10||b.width<20)return status('invalid-layout');
   const button=card.querySelector('form button:not([type="button"]),button.btn.lg.block');
   const q=button?.getBoundingClientRect();
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)return status('no-canvas');
   const width=window.innerWidth,height=window.innerHeight,dpr=Math.min(window.devicePixelRatio||1,2);
   canvas.width=Math.ceil(width*dpr);canvas.height=Math.ceil(height*dpr);
   Object.assign(canvas.style,{position:'fixed',inset:'0',width:width+'px',height:height+'px',pointerEvents:'none',zIndex:'1000',display:'block'});
   canvas.setAttribute('aria-hidden','true');canvas.dataset.passwordMotion='v3';
   const c=getComputedStyle(card),f=getComputedStyle(input),v=(n,d)=>c.getPropertyValue(n).trim()||d;
   const palette={card:v('--card','#121b16'),bg:v('--bg','#0b120e'),field:f.backgroundColor==='rgba(0, 0, 0, 0)'?v('--bg2','#0d1711'):f.backgroundColor,
     accent:v('--accent2','#5cc98a'),brand:v('--accent','#2fa463'),ink:v('--accent-ink','#04140b'),
     radius:parseFloat(c.borderTopLeftRadius)||16,inputRadius:parseFloat(f.borderTopLeftRadius)||10};
   const bounds={x:r.left,y:r.top,w:r.width,h:r.height,cardX:b.left,cardY:b.top,cardW:b.width,cardH:b.height,width,height,
     buttonX:q?.left??0,buttonY:q?.top??b.bottom-45,buttonW:q?.width??0,buttonH:q?.height??0};
   ctx.setTransform(dpr,0,0,dpr,0,0);document.body.appendChild(canvas);
   active=true;status('running');
   // Fade the real form elements, not an opaque rectangle over their pixels. Keep the CTA alive.
   const fades=[];
   if(kind==='success'){
     for(const el of card.querySelectorAll('img,h1,p,label,input,.seg,.grid,button')){
       if(el===button||root.contains(el)||el.closest('.seg,.grid')&& !el.matches('.seg,.grid'))continue;
       if(el.animate)fades.push(el.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-5px)'}],{duration:360,delay:90,fill:'forwards',easing:'ease-out'}));
     }
   }
   const duration=kind==='success'?1130:1050;
   return new Promise(resolve=>{
     let raf,deadline,done=false;const start=performance.now();
     const stop=(handoff=false,outcome='cancelled')=>{
       if(done)return;done=true;cancelAnimationFrame(raf);clearTimeout(deadline);
       document.removeEventListener('visibilitychange',visibility);window.removeEventListener('resize',resize);
       active=false;cleanup=undefined;
       if(handoff&&!destroyed){try{holdPasswordReveal(canvas,ctx,bounds,palette)}catch{canvas.remove()}}
       else{canvas.remove()}
       for(const a of fades)a.cancel();
       status(outcome);resolve(outcome);
     };
     const visibility=()=>{if(document.hidden)stop()};
     const resize=()=>{if(Math.abs(window.innerWidth-width)>4)stop(false,'resized')};
     const frame=now=>{
       try{const t=Math.min(1,(now-start)/duration);ctx.clearRect(0,0,width,height);drawFrame(ctx,kind,t,bounds,palette);canvas.dataset.motionProgress=String(t);
       if(t<1)raf=requestAnimationFrame(frame);else stop(kind==='success','completed')}
       catch{stop(false,'render-error')}
     };
     cleanup=()=>stop();document.addEventListener('visibilitychange',visibility);window.addEventListener('resize',resize,{once:true});
     deadline=setTimeout(()=>stop(false,'timeout'),duration+400);frame(start);
   });
 }
</script>
<div class="password-motion" bind:this={root} class:active><div class="field" bind:this={field}><slot /></div></div>
<style>
 .password-motion{position:relative}
 .field{width:100%}
 .active .field{opacity:0;pointer-events:none}
 @media(prefers-reduced-motion:reduce){.active .field{opacity:1;pointer-events:auto}}
</style>
