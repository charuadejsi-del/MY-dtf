import * as THREE from 'three';
export function gridGeometry(nx,ny,point){
 const positions=[],uv=[],indices=[];
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){positions.push(...point(i/nx,j/ny));uv.push(i/nx,j/ny);}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const n=j*(nx+1)+i;indices.push(n,n+1,n+nx+1,n+1,n+nx+2,n+nx+1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
export function torsoPoint(back,u,v){
 const p=2*u-1;const x=(back?-1:1)*p*(.61+.06*v+.018*Math.cos(v*6));
 const cut=Math.pow(Math.max(0,1-Math.abs(p)/.39),1.2)*(back?.085:.23);
 const y=-.90+v*1.80-cut*Math.pow(v,9)+.012*Math.cos(p*5)*(1-v);
 const curve=Math.pow(Math.max(0,1-p*p),.56);
 const folds=(.016*Math.sin(18*p+v*4)+.011*Math.sin(27*p-v*7))*(.3+.7*(1-v));
 const z=(back?-1:1)*curve*(.17+.06*Math.sin(v*Math.PI)+folds+.014*Math.sin(v*16+p*9));
 return [x,y,z];
}
export function sleevePoint(sign,u,v){
 const t=(u-.5)*2*Math.PI,ax=.61+.52*v,ay=.64-.30*v;
 const r=.255-.039*v+.012*Math.sin(t*5+v*7);
 return [sign*(ax+.50*r*Math.sin(t)),ay+.866*r*Math.sin(t),r*Math.cos(t)];
}
export function garmentGeometry(){
 const front=gridGeometry(48,48,(u,v)=>torsoPoint(false,u,v));
 const back=gridGeometry(48,48,(u,v)=>torsoPoint(true,u,v));
 const left_sleeve=gridGeometry(36,20,(u,v)=>sleevePoint(-1,u,v));
 const right_sleeve=gridGeometry(36,20,(u,v)=>sleevePoint(1,u,v));
 const shoulders=[0,1].map(side=>gridGeometry(16,4,(u,v)=>{
  const a=side===0?u*.305:.695+u*.305;const f=torsoPoint(false,a,1),b=torsoPoint(true,1-a,1);return f.map((n,i)=>n+(b[i]-n)*v);
 }));
 return {front,back,left_sleeve,right_sleeve,shoulders};
}
