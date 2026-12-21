// One transient, presentation-only overlay. It never gates or inspects authorization.
import {drawHold,drawReveal} from './passwordMotion.js';
let current;
export function finishPasswordReveal(){current?.reveal();}
export function cancelPasswordReveal(){current?.stop();}
export function holdPasswordReveal(canvas,ctx,b,p){
 cancelPasswordReveal();
 let raf,timeout,ended=false,revealing=false,start=performance.now();
 const stop=()=>{
   if(ended)return;ended=true;cancelAnimationFrame(raf);clearTimeout(timeout);
   document.removeEventListener('visibilitychange',visibility);window.removeEventListener('resize',stop);
   canvas.remove();if(current?.stop===stop)current=undefined;
 };
 const visibility=()=>{if(document.hidden)stop()};
 const paint=fn=>{ctx.clearRect(0,0,b.width,b.height);fn()};
 const hold=now=>{if(ended||revealing)return;try{paint(()=>drawHold(ctx,b,p,((now-start)%1150)/1150));raf=requestAnimationFrame(hold)}catch{stop()}};
 const reveal=()=>{
   if(ended||revealing)return;revealing=true;cancelAnimationFrame(raf);clearTimeout(timeout);
   const at=performance.now(),duration=540;
   const frame=now=>{if(ended)return;try{const t=Math.min(1,(now-at)/duration);paint(()=>drawReveal(ctx,t,b,p));if(t<1)raf=requestAnimationFrame(frame);else stop()}catch{stop()}};
   raf=requestAnimationFrame(frame);timeout=setTimeout(stop,duration+250);
 };
 current={reveal,stop};document.addEventListener('visibilitychange',visibility);window.addEventListener('resize',stop,{once:true});
 timeout=setTimeout(reveal,2600);hold(start);
}
