// Bounds in raster coordinates; preserve quiet zones and aspect ratio.
export function inkBounds(data,width,height,pad){
 let l=width,r=-1,t=height,b=-1;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const k=4*(y*width+x);if(data[k+3]>0&&Math.min(data[k],data[k+1],data[k+2])<245){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}}
 if(r<0)return null;
 return {left:Math.max(0,l-pad),top:Math.max(0,t-pad),right:Math.min(width,r+1+pad),bottom:Math.min(height,b+1+pad)};
}
export function labelPlacement(w,h){if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('Invalid bounds');const s=Math.min(94/w,144/h);return {width:w*s,height:h*s,x:(100-w*s)/2,y:(150-h*s)/2};}
