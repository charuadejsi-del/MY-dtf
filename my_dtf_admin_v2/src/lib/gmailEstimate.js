import {nest} from './nest.js';
export function estimateGmail(width,height,quantity,settings){
 const w=Number(width),h=Number(height),q=Number(quantity),W=Number(settings?.film_width_cm),g=Number(settings?.gap_cm);
 if(!settings||typeof settings.allow_rotation!=='boolean'||!Number.isFinite(W)||W<=0||!Number.isFinite(g)||g<0||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>10000||h>10000||!Number.isInteger(q)||q<1||q>1000)return null;
 try{const p=nest([{id:'gmail',width_cm:w,height_cm:h,quantity:q}],W,g,settings.allow_rotation);return p.error||!Number.isFinite(p.length)||p.length<=0||p.length>10000000?null:{length:p.length,fill:p.fill,width:W,gap:g,rotation:settings.allow_rotation};}catch{return null;}
}
