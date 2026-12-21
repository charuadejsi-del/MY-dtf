// Physical coordinates are centimetres relative to the centre of a print zone.
// Size chart is illustrative until the workshop supplies measured garment dimensions.
export const zones={
 front:{panel:'front',x:.5,y:.36,w:.78,h:.57},
 heart:{panel:'front',x:.68,y:.29,w:.22,h:.22},
 back:{panel:'back',x:.5,y:.37,w:.78,h:.65},
 neck:{panel:'back',x:.5,y:.13,w:.29,h:.15},
 left_sleeve:{panel:'left_sleeve',x:.5,y:.54,w:.50,h:.62},
 right_sleeve:{panel:'right_sleeve',x:.5,y:.54,w:.50,h:.62}
};
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const positive=v=>{const n=Number(String(v??'').replace(',','.'));return Number.isFinite(n)&&n>0?n:null};
const number=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
export function dimensions(size){
 const s=String(size??'').trim().toUpperCase();
 const chest=({XS:46,S:48,M:52,L:55,XL:59,XXL:63,'2XL':63,'3XL':67})[s]||52;
 return {chest,height:70+(chest-52)*.3,sleeveWidth:40+(chest-52)*.3,sleeveHeight:25+(chest-52)*.2};
}
export function layout(d,size,ratio=1){
 const z=zones[d.zone];if(!z)return null;
 const m=dimensions(size),sleeve=z.panel.includes('sleeve'),W=sleeve?m.sleeveWidth:m.chest,H=sleeve?m.sleeveHeight:m.height;
 ratio=positive(ratio)||1;
 const width=positive(d.width_cm)||((positive(d.height_cm)||0)*ratio)||Math.min(22,W*z.w*.8);
 const height=positive(d.height_cm)||width/ratio;
 const x=clamp(number(d.x),-15,15),y=clamp(number(d.y),-15,15),angle=clamp(number(d.rotation),-180,180)*Math.PI/180;
 const rw=Math.abs(width*Math.cos(angle))+Math.abs(height*Math.sin(angle));
 const rh=Math.abs(width*Math.sin(angle))+Math.abs(height*Math.cos(angle));
 return {panel:z.panel,cx:z.x+x/W,cy:z.y+y/H,w:width/W,h:height/H,W,H,width,height,angle,
 outside:Math.abs(x)+rw/2>W*z.w/2+.01||Math.abs(y)+rh/2>H*z.h/2+.01,
 estimated:!positive(d.width_cm)||!positive(d.height_cm)};
}
export function shirtColor(value){
 const s=String(value||'').trim().toLowerCase();
 if(/^#[0-9a-f]{6}$/.test(s))return s;
 return ({'white':'#f2f2ed','blanc':'#f2f2ed','أبيض':'#f2f2ed','ابيض':'#f2f2ed','black':'#17191b','noir':'#17191b','أسود':'#17191b','اسود':'#17191b','beige':'#d7c6a8','bage':'#d7c6a8','بيج':'#d7c6a8','red':'#ae3033','rouge':'#ae3033','أحمر':'#ae3033','احمر':'#ae3033','blue':'#264d85','bleu':'#264d85','أزرق':'#264d85','ازرق':'#264d85','vert':'#335b42','green':'#335b42','أخضر':'#335b42','اخضر':'#335b42','grey':'#777b7c','gray':'#777b7c','gris':'#777b7c','رمادي':'#777b7c','navy':'#182943'})[s]||null;
}
export function previewFile(file){return !!file&&file.size>0&&file.size<=20*1024*1024&&/\.(png|jpe?g|webp)$/i.test(file.name||'');}
export function isShirt(name){return /t[\s_-]*shirts?|tee[\s_-]*shirts?|تي[\s_-]*شيرت|تيشورت|قميص قصير|tricot/i.test(String(name||''));}
export function layoutNote(d){const suffix='[3D: X='+clamp(number(d.x),-15,15)+' cm; Y='+clamp(number(d.y),-15,15)+' cm; R='+clamp(number(d.rotation),-180,180)+'°; zone='+String(d.zone).slice(0,20)+']';return String(d.note||'').slice(0,Math.max(0,299-suffix.length))+' '+suffix;}

// UV offsets are expressed in the same centimetre coordinate system as the order.
export function dragOffset(d,l,from,to){return {x:Math.round(clamp(number(d.x)+(to.u-from.u)*l.W,-15,15)*10)/10,y:Math.round(clamp(number(d.y)+(to.v-from.v)*l.H,-15,15)*10)/10};}
export function sizePatch(l,f){const factor=clamp(f,.1,10),scale=Math.min(factor,1000/l.width,1000/l.height);return {width_cm:String(Math.max(.1,Math.round(l.width*scale*10)/10)),height_cm:String(Math.max(.1,Math.round(l.height*scale*10)/10))};}
