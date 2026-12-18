// Liquid physics is purely visual: no network, persistence, or business state.
export const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
export function springStep(state,target,dt,stiffness=280,damping=29){
 let {x,v}=state;let remain=clamp(dt,0,.05);
 while(remain>0){const h=Math.min(remain,1/120);v+=(stiffness*(target-x)-damping*v)*h;x+=v*h;remain-=h;}
 return {x,v};
}
export function settled(s,t){return Math.abs(s.x-t)<.0008&&Math.abs(s.v)<.008}
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function driver(draw,initial,{stiffness=280,damping=29}={}){
 let state={x:initial,v:0},target=initial,frame=0,last=0,dead=false;
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 function snap(){cancelAnimationFrame(frame);frame=0;last=0;state={x:target,v:0};draw(state,target,false)}
 function animate(now){frame=0;if(dead)return;if(document.hidden||media.matches){snap();return}state=springStep(state,target,last?(now-last)/1000:1/60,stiffness,damping);last=now;
  if(settled(state,target)){snap();return}draw(state,target,true);frame=requestAnimationFrame(animate);
 }
 function visibility(){if(document.hidden||media.matches)snap()}
 document.addEventListener('visibilitychange',visibility);media.addEventListener?.('change',visibility);
 draw(state,target,false);
 return {set(next){if(!Number.isFinite(next)||next===target)return;target=next;if(document.hidden||media.matches){snap();return}if(!frame){last=0;frame=requestAnimationFrame(animate)}},destroy(){dead=true;cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',visibility);media.removeEventListener?.('change',visibility)}};
}
/** Spring-sampled keyframes, composited by the browser instead of a per-frame DOM loop. */
export function dockFrames(from,to,velocity=0){
 let s={x:from,v:velocity};const out=[{x:s.x,stretch:clamp(Math.abs(s.v)*.037,0,.34)}];
 for(let i=0;i<120;i++){s=springStep(s,to,1/60);out.push({x:s.x,stretch:clamp(Math.abs(s.v)*.037,0,.34)});if(settled(s,to))break}
 out.push({x:to,stretch:0});return out;
}
export function createDockController(node,initial){
 const lens=node.querySelector('.liquid-nav-indicator');
 const ident=Math.random().toString(36).slice(2,8);console.log('DOCK TRACE init',ident,initial,node.getBoundingClientRect().width);
 let target=initial,animations=[],generation=0;
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 const sign=()=>getComputedStyle(node).direction==='rtl'?-1:1;
 const position=(x,dir)=>'translate3d('+dir*x*100+'%,0,0)';
 const scale=s=>'scale('+(1+s)+','+(1-s*.48)+')';
 node.style.setProperty('transition','none','important');
 lens.style.setProperty('transition','none','important');
 function cancel(){generation++;for(const a of animations)a.cancel();animations=[];node.dataset.moving='false'}
 function snap(){cancel();node.style.transform=position(target,sign());lens.style.transform=scale(0)}
 snap();
 function visibility(){if(document.hidden||media.matches)snap()}
 document.addEventListener('visibilitychange',visibility);media.addEventListener?.('change',visibility);
 return {update(next){
  console.log('DOCK TRACE update',ident,next,target,typeof next);
  if(!Number.isFinite(next)||next===target)return;
  const dir=sign(),width=node.getBoundingClientRect().width,old=target;
  let from=old;
  if(width>0&&animations.length){try{from=new DOMMatrix(getComputedStyle(node).transform).m41/(dir*width)}catch{}}
  target=next;cancel();
  node.style.transform=position(next,dir);lens.style.transform=scale(0);
  console.log('DOCK TRACE gate',ident,JSON.stringify({width,from,next,hidden:document.hidden,reduced:media.matches,animate:typeof node.animate,lensAnimate:typeof lens.animate}));
  if(media.matches||document.hidden||!width||!node.animate||!lens.animate)return;
  const frames=dockFrames(from,next),duration=(frames.length-1)*1000/60;
  const options={duration,easing:'linear',fill:'none'};
  try{
   const a=node.animate(frames.map(f=>({transform:position(f.x,dir)})),options);
   const b=lens.animate(frames.map(f=>({transform:scale(f.stretch),borderRadius:(28+f.stretch*23)+'px / '+(28-f.stretch*14)+'px'})),options);
   animations=[a,b];node.dataset.moving='true';const token=generation;console.log('DOCK TRACE started',ident,duration,a.playState,b.playState);
   a.onfinish=()=>{console.log('DOCK TRACE finish',ident,token,generation);if(token===generation)snap()};
  }catch(e){console.log('DOCK TRACE error',ident,e.name,e.message);snap()}
 },destroy(){console.log('DOCK TRACE destroy',ident);cancel();document.removeEventListener('visibilitychange',visibility);media.removeEventListener?.('change',visibility);node.style.removeProperty('transform');node.style.removeProperty('transition');lens.style.removeProperty('transform');lens.style.removeProperty('transition')}};
}
/** Equal-height lobes, with a neck that narrows smoothly before detaching. */
export function splitGeometry(value){
 const t=clamp(value),gap=22*t,w=(320-gap)/2,h=52,r=26;
 const x=8,y=8,m=168;
 const capsule=(l,width)=>'M'+(l+r)+' '+y+' H'+(l+width-r)+' A26 26 0 0 1 '+(l+width-r)+' '+(y+h)+' H'+(l+r)+' A26 26 0 0 1 '+(l+r)+' '+y+' Z';
 if(t<.001)return {left:capsule(x,320),right:'',bridge:'',red:0};
 const right=x+w+gap,neck=Math.max(0,24*(1-t/.78));
 const bridge=neck>0?'M'+(x+w-r)+' '+(y+26-neck)+' C'+(m-12)+' '+(y+26-neck)+' '+(m-8)+' '+(y+26-neck*.65)+' '+m+' '+(y+26-neck*.65)+' S'+(m+12)+' '+(y+26-neck)+' '+(right+r)+' '+(y+26-neck)+' L'+(right+r)+' '+(y+26+neck)+' C'+(m+12)+' '+(y+26+neck)+' '+(m+8)+' '+(y+26+neck*.65)+' '+m+' '+(y+26+neck*.65)+' S'+(m-12)+' '+(y+26+neck)+' '+(x+w-r)+' '+(y+26+neck)+' Z':'';
 return {left:capsule(x,w),right:capsule(right,w),bridge,red:clamp((t-.16)/.66)};
}
export function springSplit(node,split){
 const l=node.querySelector('[data-lobe="left"]'),r=node.querySelector('[data-lobe="right"]'),b=node.querySelector('[data-neck]'),red=node.querySelector('[data-red]');
 const rtl=getComputedStyle(node).direction==='rtl';
 const motion=driver(({x})=>{const g=splitGeometry(x);l.setAttribute('d',g.left);r.setAttribute('d',g.right);b.setAttribute('d',g.bridge);red.setAttribute('d',rtl?g.right:g.left);red.setAttribute('opacity',String(g.red));},split?1:0,{stiffness:195,damping:22});
 return {update(value){motion.set(value?1:0)},destroy(){motion.destroy()}};
}
/** Clip the actual liquid surface to a circle. Values are acknowledged progress, never simulated bytes. */
export function waterPath(level,time,phase=0){
 const p=clamp(level),y=110-p*110;
 if(p===0)return 'M0 110 H110 V110 H0 Z';
 if(p===1)return 'M0 0 H110 V110 H0 Z';
 const amp=Math.min(5,p*110,(1-p)*110),points=[];
 for(let x=0;x<=110;x+=5){points.push(x+' '+(y+amp*Math.sin(x*.071+time*2.9+phase)+amp*.28*Math.sin(x*.13-time*1.8)).toFixed(2))}
 return 'M'+points.join(' L')+' L110 110 L0 110 Z';
}
export function liquidSurface(node,options){
 const rear=node.querySelector('[data-water="rear"]'),front=node.querySelector('[data-water="front"]');
 let opt=options,raf=0,last=0,phase=0,level=options.level??.22,dead=false;
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 const draw=()=>{rear.setAttribute('d',waterPath(level,phase,1.9));front.setAttribute('d',waterPath(level,phase,0))};
 function stop(){cancelAnimationFrame(raf);raf=0;last=0;}
 function step(now){raf=0;if(dead||document.hidden||media.matches){level=opt.level??.22;draw();return}const dt=last?Math.min(.05,(now-last)/1000):1/60;last=now;phase+=dt;const target=opt.level??.22;level+= (target-level)*(1-Math.exp(-dt*11));if(Math.abs(target-level)<.001)level=target;draw();if(opt.active||level!==target)raf=requestAnimationFrame(step);}
 function refresh(){stop();if(document.hidden||media.matches||!opt.active){level=opt.level??.22;draw();return}raf=requestAnimationFrame(step)}
 document.addEventListener('visibilitychange',refresh);media.addEventListener?.('change',refresh);draw();refresh();
 return {update(next){opt=next;refresh()},destroy(){dead=true;stop();document.removeEventListener('visibilitychange',refresh);media.removeEventListener?.('change',refresh)}};
}
