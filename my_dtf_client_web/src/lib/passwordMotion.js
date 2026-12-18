// Deterministic, credential-independent geometry for the web-only password animation.
const clamp = n => Math.max(0,Math.min(1,n));
const ease = n => { n=clamp(n); return n*n*(3-2*n); };
const lerp = (a,b,t) => a+(b-a)*t;
const range = (t,a,b) => ease((t-a)/(b-a));
const TAU = Math.PI*2;
const N=15;
export function arcPoint(cx,midY,length,half,u) {
  const a = Math.max(.0001,half);
  const theta = (2*u-1)*a, r=length/(2*a);
  return [cx+r*Math.sin(theta),midY+r*(Math.cos(theta)-1)];
}
function line(ctx, points, color, width, alpha=1) {
  if(!points.length||alpha<=0)return;
  ctx.save();ctx.globalAlpha=clamp(alpha);ctx.strokeStyle=color;ctx.lineWidth=width;
  ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.stroke();ctx.restore();
}
function dot(ctx,x,y,r,alpha=1) {
  if(alpha<=0)return;
  ctx.save();ctx.globalAlpha=clamp(alpha);ctx.fillStyle='#f5faf6';
  ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.restore();
}
function rect(ctx,x,y,w,h,r,fill,alpha=1) {
  if(alpha<=0)return;
  ctx.save();ctx.globalAlpha=clamp(alpha);ctx.fillStyle=fill;ctx.beginPath();
  ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fill();ctx.restore();
}
function arcLine(ctx,geometry,color,width,alpha=1){
  const pts=Array.from({length:81},(_,i)=>arcPoint(...geometry,i/80));
  line(ctx,pts,color,width,alpha);
}
export function drawFrame(ctx,kind,t,b,p) {
  t=clamp(t);
  const {x,y,w,h,cardX,cardY,cardW,cardH,width,height}=b;
  const cx=x+w/2, bottom=y+h-2, dotR=Math.max(2.5,Math.min(4.8,w*.013));
  const stroke=Math.max(2.5,Math.min(4,w*.011));
  if(kind==='success'){
    const curl=range(t,.12,.48), sag=range(t,0,.15), fade=range(t,.04,.22);
    const R=Math.max(28,Math.min(w*.23,cardH*.19,90));
    const cy=Math.max(cardY+R+12,Math.min(cardY+cardH-R-12,cardY+cardH*.46));
    const half=lerp(.001,Math.PI,curl)+.62*sag*(1-curl);
    const midY=lerp(bottom+sag*Math.min(38,w*.12),cy+R,curl);
    const length=lerp(w-4,TAU*R,curl);
    const geometry=[cx,midY,length,half];
    // Cover the old form progressively, leaving only the moving elastic and its dots.
    rect(ctx,cardX,cardY,cardW,cardH,p.radius,p.card,fade);
    rect(ctx,x,y,w,h,p.inputRadius,p.field,1-fade);
    const expand=range(t,.77,1), opacity=1-range(t,.91,1);
    if(t<.77){
      arcLine(ctx,geometry,p.accent,stroke);
      for(let i=0;i<N;i++){
        const u=.08+i*.84/(N-1);
        const [px,py]=arcPoint(...geometry,u);
        const turn=range(t,.47,.65);
        const angle=(u*TAU-Math.PI/2)+turn*1.9;
        const innerX=cx+Math.cos(angle)*R*.76,innerY=cy+Math.sin(angle)*R*.76;
        const enter=range(t,.0,.12), orbit=range(t,.43,.58);
        const alpha=1-range(t,.55+i*.004,.68+i*.004);
        dot(ctx,lerp(x+12+i*Math.min(10,(w-24)/(N-1)),lerp(px,innerX,orbit),enter),lerp(y+h/2,lerp(py-5*(1-curl),innerY,orbit),enter),dotR,alpha);
      }
    } else {
      const far=Math.hypot(Math.max(cx,width-cx),Math.max(cy,height-cy))+8;
      const radius=lerp(R,far,expand);
      ctx.save();ctx.globalAlpha=opacity;ctx.strokeStyle=p.accent;ctx.lineWidth=stroke;
      ctx.beginPath();ctx.arc(cx,cy,radius,0,TAU);ctx.stroke();ctx.restore();
      // Fade the form to the existing application's background during the expanding ring.
      rect(ctx,cardX,cardY,cardW,cardH,p.radius,'#0b120e',expand);
      ctx.save();ctx.globalAlpha=opacity;ctx.strokeStyle=p.accent;ctx.lineWidth=stroke;
      ctx.beginPath();ctx.arc(cx,cy,radius,0,TAU);ctx.stroke();ctx.restore();
    }
    const check=range(t,.57,.73), checkFade=1-range(t,.78,.91);
    if(check>0){
      const a=[cx-R*.4,cy],m=[cx-R*.12,cy+R*.29],z=[cx+R*.43,cy-R*.37];
      const f=check*2;
      const pts=f<1?[a,[lerp(a[0],m[0],f),lerp(a[1],m[1],f)]]:[a,m,[lerp(m[0],z[0],f-1),lerp(m[1],z[1],f-1)]];
      line(ctx,pts,'#fff',Math.max(4,R*.1),checkFade);
    }
  }else{
    const pull=range(t,0,.22), launch=range(t,.22,.4);
    const settle=range(t,.4,.72);
    const sag=Math.min(52,w*.16)*(pull-1.22*launch)*(1-settle);
    rect(ctx,x,y,w,h,p.inputRadius,p.field);
    const path=Array.from({length:81},(_,i)=>{const u=i/80;return[x+2+(w-4)*u,bottom+Math.sin(Math.PI*u)*sag];});
    line(ctx,path,'#f87171',stroke,1-range(t,.72,1));
    for(let i=0;i<N;i++){
      const u=.07+i*.86/(N-1), px=x+2+(w-4)*u;
      if(t<.25)dot(ctx,px,lerp(y+h/2,bottom+Math.sin(Math.PI*u)*sag-5,pull),dotR);
      else {
        const f=clamp((t-.25)/.75), speed=.8+Math.sin(i*2.4)*.2;
        const dx=(u-.5)*w*.95*f, dy=-Math.min(220,height*.35)*Math.sin(Math.PI*f)*speed+Math.min(150,height*.24)*f*f;
        dot(ctx,px+dx,bottom+Math.sin(Math.PI*u)*Math.min(52,w*.16)-5+dy,dotR,1-range(f,.67,1));
      }
    }
  }
}
