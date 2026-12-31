import { t as _t } from './i18n.js';
// All geometry is local and independent of the password or session.
const clamp=n=>Math.max(0,Math.min(1,n));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
const step=(t,a,b)=>ease((t-a)/(b-a));
const TAU=2*Math.PI;
const N=16;
export function arcPoint(cx,midY,length,half,u){
 const a=Math.max(.0001,half),theta=(2*u-1)*a,r=length/(2*a);
 return [cx+r*Math.sin(theta),midY+r*(Math.cos(theta)-1)];
}
function stroke(ctx,pts,color,w,alpha=1,glow=0){
 if(alpha<=0||!pts.length)return;
 ctx.save();ctx.globalAlpha=clamp(alpha);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.lineJoin='round';
 if(glow){ctx.shadowColor=color;ctx.shadowBlur=glow}
 ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);ctx.stroke();ctx.restore();
}
function ball(ctx,x,y,r,alpha=1,color='#effaf3'){
 if(alpha<=0||r<=0)return;ctx.save();ctx.globalAlpha=clamp(alpha);ctx.fillStyle=color;
 ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.restore();
}
function box(ctx,x,y,w,h,r,color,alpha=1){
 if(alpha<=0||w<=0||h<=0)return;ctx.save();ctx.globalAlpha=clamp(alpha);ctx.fillStyle=color;ctx.beginPath();
 ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fill();ctx.restore();
}
function ring(ctx,cx,cy,r,color,w,alpha=1,glow=0){
 if(alpha<=0||r<=0)return;ctx.save();ctx.globalAlpha=clamp(alpha);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.shadowColor=color;ctx.shadowBlur=glow;
 ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.stroke();ctx.restore();
}
export function successLayout(b){
 const R=Math.max(26,Math.min(b.w*.26,b.cardH*.21,98,b.width*.30,b.height*.20));
 const cx=b.x+b.w/2;
 // Center in the space above the actual submit button, not inside the input.
 const top=Math.max(0,b.cardY),bottom=Math.min(b.height,b.buttonY??b.cardY+b.cardH*.83);
 const cy=Math.max(R+10,Math.min(b.height-R-10,top+(bottom-top)*.53));
 return {cx,cy,R,sw:Math.max(2.6,Math.min(4.8,b.w*.013))};
}
function check(ctx,cx,cy,R,amount,alpha=1){
 const a=[cx-R*.39,cy+R*.015],m=[cx-R*.12,cy+R*.28],z=[cx+R*.43,cy-R*.36];
 const f=clamp(amount)*2;
 const pts=f<1?[a,[mix(a[0],m[0],f),mix(a[1],m[1],f)]]:[a,m,[mix(m[0],z[0],f-1),mix(m[1],z[1],f-1)]];
 stroke(ctx,pts,'#f5fff8',Math.max(4,R*.09),alpha,4);
}
export function drawFrame(ctx,kind,t,b,p){
 t=clamp(t);const {x,y,w,h,height}=b,base=y+h-2;
 const {cx,cy,R,sw}=successLayout(b);
 const r=Math.max(2.2,Math.min(4.5,w*.012));
 if(kind==='success'){
   const curl=step(t,.12,.61),drop=step(t,0,.18),lift=step(t,.13,.64);
   const half=mix(.001,Math.PI,curl)+.3*drop*(1-curl);
   const geom=[cx,mix(base+Math.min(22,w*.065)*drop,cy+R,lift),mix(w-4,TAU*R,curl),half];
   const pts=Array.from({length:101},(_,i)=>arcPoint(...geom,i/100));
   box(ctx,x,y,w,h,p.inputRadius,p.field,1-step(t,0,.18));
   stroke(ctx,pts,p.accent,sw,1,8*curl);
   const join=step(t,0,.16);
   for(let i=0;i<N;i++){
     const u=.05+i*.9/(N-1),[px,py]=arcPoint(...geom,u);
     // The beads move along the same elastic before converging onto its leading edge.
     const travel=step(t,.57,.76),a=u*TAU+travel*2.4;
     const fade=1-step(t,.66+i*.004,.82+i*.004);
     ball(ctx,mix(x+12+i*Math.min(10,(w-24)/(N-1)),mix(px,cx+Math.sin(a)*R*.95,travel),join),
       mix(y+h/2,mix(py-4*(1-curl),cy-Math.cos(a)*R*.95,travel),join),r*(1-.3*travel),fade);
   }
   if(t>.66){
     const shine=step(t,.66,.90),alpha=1-step(t,.89,1);
     const trail=Array.from({length:26},(_,i)=>{const a=-Math.PI/2+shine*TAU-(25-i)*.024;return[cx+Math.cos(a)*R,cy+Math.sin(a)*R]});
     stroke(ctx,trail,'#e2ffeb',sw+1,alpha,10);
   }
   if(t>.69)check(ctx,cx,cy,R,step(t,.69,.91));
 }else{
   const pull=step(t,0,.23),release=step(t,.23,.37),rest=step(t,.37,.75);
   const A=Math.min(47,w*.16),sag=A*(pull-1.20*release)*(1-rest);
   box(ctx,x,y,w,h,p.inputRadius,p.field,1-step(t,.15,.29)+step(t,.40,.71));
   const pts=Array.from({length:81},(_,i)=>{const u=i/80;return[x+2+(w-4)*u,base+Math.sin(Math.PI*u)*sag]});
   stroke(ctx,pts,'#fb7185',sw,1-step(t,.75,1),5);
   for(let i=0;i<N;i++){
     const u=.06+i*.88/(N-1),px=x+2+(w-4)*u;
     if(t<.26)ball(ctx,mix(x+12+i*Math.min(10,(w-24)/(N-1)),px,pull),mix(y+h/2,base+Math.sin(Math.PI*u)*sag-5,pull),r);
     else{
       const f=clamp((t-.26)/.74),speed=.83+.17*Math.sin(i*2.3);
       // Continuous release position, upward impulse and ballistic gravity.
       const launchSag=A*(1-1.20*step(.26,.23,.37));
       const dx=(u-.5)*w*1.4*f,dy=-Math.min(370,height*.58)*speed*f+Math.min(440,height*.73)*f*f;
       ball(ctx,px+dx,base+Math.sin(Math.PI*u)*launchSag-5+dy,r*(1-.2*f),1-step(f,.65,1));
     }
   }
 }
}
export function drawHold(ctx,b,p,breath=0){
 const {cx,cy,R,sw}=successLayout(b);
 ctx.fillStyle=p.bg;ctx.fillRect(0,0,b.width,b.height);
 box(ctx,b.cardX,b.cardY,b.cardW,b.cardH,p.radius,p.card);
 // The accepted-password button is deliberately not an access-granted message.
 if(b.buttonW>0&&b.buttonH>0){
   box(ctx,b.buttonX,b.buttonY,b.buttonW,b.buttonH,Math.min(14,b.buttonH/3),p.brand);
   ctx.save();ctx.fillStyle=p.ink;ctx.font='700 '+Math.max(12,Math.min(16,b.buttonH*.34))+'px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.fillText(_t('تم التحقق من كلمة السر'),b.buttonX+b.buttonW/2,b.buttonY+b.buttonH/2,b.buttonW-10);ctx.restore();
 }
 ring(ctx,cx,cy,R,p.accent,sw,1,7);check(ctx,cx,cy,R,1);
 if(breath>0)ring(ctx,cx,cy,R+breath*8,p.accent,1.4,.22*(1-breath));
}
export function revealRadius(b,t){
 const {cx,cy,R}=successLayout(b);
 const far=Math.hypot(Math.max(cx,b.width-cx),Math.max(cy,b.height-cy))+12;
 return mix(R,far,ease(t));
}
export function drawReveal(ctx,t,b,p){
 const {cx,cy,sw}=successLayout(b),r=revealRadius(b,t);
 drawHold(ctx,b,p);
 // An actual transparent hole reveals the real next Svelte view, never a screenshot.
 ctx.save();ctx.globalCompositeOperation='destination-out';ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.fill();ctx.restore();
 ring(ctx,cx,cy,r,p.accent,sw*(1-.45*t),1-step(t,.73,1),8);
}
