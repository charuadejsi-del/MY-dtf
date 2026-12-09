import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {garmentGeometry,torsoPoint,sleevePoint} from './geometry.js';
import {layout,shirtColor} from './math.js';
const view=document.getElementById('view'),status=document.getElementById('status'),fail=document.getElementById('fail');
let renderer,camera,controls,scene,shirt,base,collar,panels={},state={color:'',size:'M',designs:[]},images=new Map(),disposed=false,failed=false;
function error(msg){failed=true;fail.textContent=msg;fail.classList.add('show');status.textContent='يمكنك متابعة الطلب بدون المعاينة ثلاثية الأبعاد';}
function draw(){if(!disposed&&!failed&&renderer)renderer.render(scene,camera);}
function resize(){if(!renderer||disposed)return;const w=Math.max(1,view.clientWidth),h=Math.max(1,view.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw();}
function angle(a){if(!camera)return;const r=camera.position.distanceTo(controls.target);camera.position.set(Math.sin(a)*r,.12,Math.cos(a)*r);controls.update();draw();}
function zoom(f){if(!camera)return;const p=camera.position.clone().sub(controls.target);p.setLength(THREE.MathUtils.clamp(p.length()*f,2.1,6));camera.position.copy(controls.target).add(p);controls.update();draw();}
function makePanel(g){
 const c=document.createElement('canvas');c.width=768;c.height=1024;
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const material=new THREE.MeshStandardMaterial({map:texture,roughness:.88,metalness:0,side:THREE.DoubleSide});
 const mesh=new THREE.Mesh(g,material);shirt.add(mesh);
 return {canvas:c,ctx:c.getContext('2d'),texture,mesh};
}
function stitch(points,material,r=.012){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),false);shirt.add(new THREE.Mesh(new THREE.TubeGeometry(curve,64,r,6,false),material));}
function initialize(){
 try{
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.17;view.appendChild(renderer.domElement);
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();error('توقفت المعاينة ثلاثية الأبعاد على هذا الجهاز');});
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(37,1,.1,30);camera.position.set(0,.12,4.65);
 controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,-.02,0);controls.enablePan=false;controls.enableDamping=false;controls.minDistance=2.1;controls.maxDistance=6;controls.minPolarAngle=.3;controls.maxPolarAngle=Math.PI-.3;controls.addEventListener('change',draw);
 scene.add(new THREE.HemisphereLight(0xf3fff8,0x52645b,2.2));const key=new THREE.DirectionalLight(0xffffff,3.0);key.position.set(-3,5,5);scene.add(key);const rim=new THREE.DirectionalLight(0xd4e7e1,1.6);rim.position.set(3,2,-4);scene.add(rim);
 shirt=new THREE.Group();scene.add(shirt);const g=garmentGeometry();
 for(const p of ['front','back','left_sleeve','right_sleeve'])panels[p]=makePanel(g[p]);
 base=new THREE.MeshStandardMaterial({color:0xecece8,roughness:.92,side:THREE.DoubleSide});collar=base.clone();
 for(const gg of g.shoulders)shirt.add(new THREE.Mesh(gg,base));
 const neck=[];for(let i=0;i<=32;i++)neck.push(torsoPoint(false,.305+i/32*.39,1));for(let i=0;i<=32;i++)neck.push(torsoPoint(true,.305+i/32*.39,1));neck.push(neck[0]);stitch(neck,collar,.018);
 for(const back of [false,true]){const hem=[];for(let i=0;i<=32;i++)hem.push(torsoPoint(back,i/32,.025));stitch(hem,collar,.007);}
 for(const sign of [-1,1]){const cuff=[];for(let i=0;i<=48;i++)cuff.push(sleevePoint(sign,i/48,.98));stitch(cuff,collar,.012);}
 const shadow=document.createElement('canvas');shadow.width=128;shadow.height=128;const cx=shadow.getContext('2d'),gr=cx.createRadialGradient(64,64,4,64,64,64);gr.addColorStop(0,'rgba(0,0,0,.42)');gr.addColorStop(1,'rgba(0,0,0,0)');cx.fillStyle=gr;cx.fillRect(0,0,128,128);const plane=new THREE.Mesh(new THREE.PlaneGeometry(3.2,1.9),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadow),transparent:true,depthWrite:false}));plane.rotation.x=-Math.PI/2;plane.position.y=-.98;scene.add(plane);
 new ResizeObserver(resize).observe(view);redraw();resize();
 }catch(e){error('المعاينة 3D غير متاحة على هذا الجهاز (WebGL).');}
}
function redraw(){
 if(!renderer||failed||disposed)return;const color=shirtColor(state.color)||'#e9e9e4';base.color.set(color);collar.color.set(color).multiplyScalar(.86);
 let warnings=0,unknown=0,missing=0,estimate=0;
 for(const p of Object.values(panels)){const c=p.canvas,ctx=p.ctx;ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);}
 for(const d of state.designs){const im=images.get(d.key)?.image;if(!im){missing++;continue;}const l=layout(d,state.size,im.naturalWidth/im.naturalHeight);if(!l){unknown++;continue;}if(l.outside)warnings++;if(l.estimated)estimate++;
 const p=panels[l.panel],c=p.canvas,ctx=p.ctx;ctx.save();ctx.translate(l.cx*c.width,l.cy*c.height);ctx.rotate(l.angle);const w=l.w*c.width,h=l.h*c.height;ctx.drawImage(im,-w/2,-h/2,w,h);ctx.restore();}
 for(const p of Object.values(panels))p.texture.needsUpdate=true;
 const hints=[];if(warnings)hints.push('تنبيه: '+warnings+' تصميم يتجاوز منطقة الطباعة');if(unknown)hints.push('مكان آخر: لا توجد معاينة');if(missing)hints.push(missing+' ملف بدون معاينة');if(estimate)hints.push('مقاسات تقديرية');if(state.color&&!shirtColor(state.color))hints.push('لون تقريبي غير معاير');hints.push('مجسم مرجعي · تحقق من القماش والمقاس مع الورشة');status.textContent=hints.join(' · ');status.classList.toggle('warn',!!(warnings||missing||unknown));draw();
}
function setState(next){if(!next||!Array.isArray(next.designs))return;state={color:String(next.color||'').slice(0,60),size:String(next.size||'').slice(0,30),designs:next.designs.slice(0,12).filter(d=>d&&typeof d.key==='string')};const keys=new Set(state.designs.map(d=>d.key));for(const k of images.keys())if(!keys.has(k))images.delete(k);redraw();}
function setImage(key,src){if(typeof key!=='string'||typeof src!=='string'||!(/^(blob:|data:image\/(png|jpeg|webp);base64,)/.test(src)))return;if(!state.designs.some(d=>d.key===key))return;const old=images.get(key);if(old?.src===src)return;const entry={src,image:null};images.set(key,entry);const im=new Image();im.onload=()=>{if(images.get(key)===entry){entry.image=im;redraw();}};im.onerror=()=>{if(images.get(key)===entry)redraw();};im.src=src;}
window.NexusStudio={setState,setImage};
window.addEventListener('message',e=>{if(e.source!==window.parent||e.origin!==location.origin)return;const d=e.data;if(d?.type==='nexus-state')setState(d.state);else if(d?.type==='nexus-image')setImage(d.key,d.src);});
document.querySelectorAll('[data-angle]').forEach(b=>b.addEventListener('click',()=>angle(Number(b.dataset.angle)*Math.PI/180)));
document.getElementById('plus').onclick=()=>zoom(.82);document.getElementById('minus').onclick=()=>zoom(1.22);document.getElementById('reset').onclick=()=>{if(camera){camera.position.set(0,.12,4.65);controls.target.set(0,-.02,0);controls.update();draw();}};
window.addEventListener('pagehide',()=>{disposed=true;controls?.dispose();renderer?.dispose();scene?.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});images.clear();});
initialize();
