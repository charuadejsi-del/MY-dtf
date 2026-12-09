import * as THREE from 'three';
// Smooth reference garment, sewn shoulder panels and sleeves joined to the armholes.
export function gridGeometry(nx,ny,point){
 const positions=[],uv=[],indices=[];
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){positions.push(...point(i/nx,j/ny));uv.push(i/nx,j/ny);}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const n=j*(nx+1)+i;indices.push(n,n+1,n+nx+1,n+1,n+nx+2,n+nx+1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
const width=v=>.65+.028*smooth((v-.45)/.55)-.048*Math.sin(Math.PI*v);
const armBottom=.58,armTop=1;
function armDepth(v){const t=(v-armBottom)/(armTop-armBottom)*2-1;return  .228*Math.sqrt(Math.max(0,1-t*t));}
export function torsoPoint(back,u,v){
 const p=2*u-1,abs=Math.abs(p),sign=back?-1:1;
 const x=sign*p*width(v);
 const shoulder=.125*smooth((abs-.35)/.65);
 const neck=(back?.085:.255)*Math.sqrt(Math.max(0,1-(p/.35)**2));
 const y=-.98+v*1.93-(shoulder+neck)*v**8+.012*Math.cos(p*4+1)*(1-v)**3;
 const middle=.285+.055*Math.sin(v*Math.PI)+.012*v;
 const curve=Math.pow(Math.max(0,1-p*p),.37);
 const fold=(.013*Math.sin(p*15+v*5)+.008*Math.cos(p*23-v*8)+.009*Math.sin(p*8-v*13))*curve*(.25+.75*(1-v));
 const z=sign*(armDepth(v)*(1-curve)+(middle+fold)*curve);
 return [x,y,z];
}
// The sleeve root is sampled directly from the exact two body edge curves.
// Cuff is an angled, open ellipse; the connection is not a separate floating tube.
export function sleevePoint(sign,u,v){
 const t=(u-.5)*2*Math.PI;
 const rootV=armBottom+(armTop-armBottom)*(Math.sin(t)+1)/2;
 const back=Math.cos(t)<0;
 const edge=torsoPoint(back,sign*(back?-1:1)>0?1:0,rootV);
 const r=.205+.007*Math.cos(t*3);
 const cuff=[sign*(.99+.10*Math.sin(t)),.26+.89*r*Math.sin(t),r*Math.cos(t)];
 const blend=smooth(v),linear=v;
 return [edge[0]+(cuff[0]-edge[0])*linear+sign*.025*Math.sin(Math.PI*v),edge[1]+(cuff[1]-edge[1])*blend-.04*Math.sin(Math.PI*v),edge[2]+(cuff[2]-edge[2])*linear+.012*Math.sin(t*5+v*5)*Math.sin(Math.PI*v)];
}
export function garmentGeometry(){
 const front=gridGeometry(64,64,(u,v)=>torsoPoint(false,u,v));
 const back=gridGeometry(64,64,(u,v)=>torsoPoint(true,u,v));
 const left_sleeve=gridGeometry(64,32,(u,v)=>sleevePoint(-1,u,v));
 const right_sleeve=gridGeometry(64,32,(u,v)=>sleevePoint(1,u,v));
 const shoulders=[0,1].map(side=>gridGeometry(32,8,(u,v)=>{
  const a=side===0?u*.325:.675+u*.325;
  const f=torsoPoint(false,a,1),b=torsoPoint(true,1-a,1);
  return f.map((n,i)=>n+(b[i]-n)*v+(i===1?.012*Math.sin(v*Math.PI):0));
 }));
 // Round ribbed collar: wide sewn band follows the real neckline.
 const neckBands=[false,true].map(b=>gridGeometry(48,5,(u,v)=>torsoPoint(b,.325+u*.35,1-v*.027)));
 return {front,back,left_sleeve,right_sleeve,shoulders,neckBands};
}
