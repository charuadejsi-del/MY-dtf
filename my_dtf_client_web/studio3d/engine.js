import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {garmentGeometry,torsoPoint,sleevePoint} from './geometry.js';
import {t,applyLang} from './lang.js';
import {layout,shirtColor,dragOffset,sizePatch,clamp} from './math.js';
const view=document.getElementById('view'),status=document.getElementById('status'),fail=document.getElementById('fail');
let renderer,camera,controls,scene,shirt,base,collar,fabric,panels={},state={color:'',size:'M',selected:'',designs:[]},images=new Map(),disposed=false,failed=false;
let mode='orbit',drag=null,raf=0;const ray=new THREE.Raycaster();const pointer=new THREE.Vector2();
function error(msg){failed=true;fail.textContent=msg;fail.classList.add('show');status.textContent=t('يمكنك متابعة الطلب بدون المعاينة ثلاثية الأبعاد');}
function draw(){if(!disposed&&!failed&&renderer)renderer.render(scene,camera);}
function resize(){if(!renderer||disposed)return;const w=Math.max(1,view.clientWidth),h=Math.max(1,view.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw();}
function angle(a){if(!camera)return;const r=camera.position.distanceTo(controls.target);camera.position.set(Math.sin(a)*r,.12,Math.cos(a)*r);controls.update();draw();}
function zoom(f){if(!camera)return;const p=camera.position.clone().sub(controls.target);p.setLength(THREE.MathUtils.clamp(p.length()*f,2.1,6));camera.position.copy(controls.target).add(p);controls.update();draw();}
function cottonTexture(){const c=document.createElement('canvas');c.width=128;c.height=128;const ctx=c.getContext('2d'),d=ctx.createImageData(128,128);for(let y=0;y<128;y++)for(let x=0;x<128;x++){const i=(y*128+x)*4,n=128+11*Math.sin(x*Math.PI/2)+9*Math.cos(y*Math.PI/2)+5*Math.sin(x*7+y*11);d.data[i]=d.data[i+1]=d.data[i+2]=n;d.data[i+3]=255;}ctx.putImageData(d,0,0);const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(7,9);return tex;}
function makePanel(g){
 const c=document.createElement('canvas');c.width=1024;c.height=1280;
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const material=new THREE.MeshStandardMaterial({map:texture,bumpMap:fabric,bumpScale:.009,roughness:.96,metalness:0,side:THREE.DoubleSide});
 const mesh=new THREE.Mesh(g,material);shirt.add(mesh);
 return {canvas:c,ctx:c.getContext('2d'),texture,mesh};
}
function stitch(points,material,r=.012){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),false);shirt.add(new THREE.Mesh(new THREE.TubeGeometry(curve,64,r,6,false),material));}
function initialize(){
 applyLang(document);
 try{
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.17;view.appendChild(renderer.domElement);
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();error(t('توقفت المعاينة ثلاثية الأبعاد على هذا الجهاز'));});
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(37,1,.1,30);camera.position.set(0,.07,3.85);
 controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,-.08,0);controls.enablePan=false;controls.enableDamping=false;controls.minDistance=2.1;controls.maxDistance=6;controls.minPolarAngle=.3;controls.maxPolarAngle=Math.PI-.3;controls.addEventListener('change',draw);
 scene.add(new THREE.HemisphereLight(0xffffff,0x85918b,2.0));const key=new THREE.DirectionalLight(0xffffff,2.1);key.position.set(-3,4,5);scene.add(key);const fill=new THREE.DirectionalLight(0xffffff,.65);fill.position.set(4,1,3);scene.add(fill);const rim=new THREE.DirectionalLight(0xffffff,1.05);rim.position.set(3,3,-4);scene.add(rim);
 shirt=new THREE.Group();scene.add(shirt);fabric=cottonTexture();const g=garmentGeometry();
 for(const p of ['front','back','left_sleeve','right_sleeve'])panels[p]=makePanel(g[p]);
 base=new THREE.MeshStandardMaterial({color:0xecece8,bumpMap:fabric,bumpScale:.007,roughness:.96,side:THREE.DoubleSide});collar=base.clone();
 for(const gg of g.shoulders)shirt.add(new THREE.Mesh(gg,base));
 for(const gg of g.neckBands){const mesh=new THREE.Mesh(gg,collar);mesh.material.polygonOffset=true;mesh.material.polygonOffsetFactor=-2;shirt.add(mesh);}for(const b of [false,true]){const neck=[];for(let i=0;i<=48;i++)neck.push(torsoPoint(b,.325+i/48*.35,.972));stitch(neck,collar,.006);}
 for(const back of [false,true]){const hem=[];for(let i=0;i<=32;i++)hem.push(torsoPoint(back,i/32,.025));stitch(hem,collar,.004);}
 for(const sign of [-1,1]){const cuff=[];for(let i=0;i<=48;i++)cuff.push(sleevePoint(sign,i/48,.98));stitch(cuff,collar,.006);}
 const shadow=document.createElement('canvas');shadow.width=128;shadow.height=128;const cx=shadow.getContext('2d'),gr=cx.createRadialGradient(64,64,4,64,64,64);gr.addColorStop(0,'rgba(0,0,0,.42)');gr.addColorStop(1,'rgba(0,0,0,0)');cx.fillStyle=gr;cx.fillRect(0,0,128,128);const plane=new THREE.Mesh(new THREE.PlaneGeometry(3.2,1.9),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadow),transparent:true,depthWrite:false}));plane.rotation.x=-Math.PI/2;plane.position.y=-.98;scene.add(plane);
 installGesture();new ResizeObserver(resize).observe(view);redraw();resize();
 }catch(e){error(t('المعاينة 3D غير متاحة على هذا الجهاز (WebGL).'));}
}
function redraw(){
 if(!renderer||failed||disposed)return;const color=shirtColor(state.color)||'#e9e9e4';base.color.set(color);collar.color.set(color).multiplyScalar(.86);
 let warnings=0,unknown=0,missing=0,estimate=0,shown=0,loading=0,broken=0;
 for(const p of Object.values(panels)){const c=p.canvas,ctx=p.ctx;ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);}
 for(const d of state.designs){const entry=images.get(d.key),im=entry?.image;if(!im){if(entry?.error)broken++;else if(entry)loading++;else missing++;continue;}const l=layout(d,state.size,im.naturalWidth/im.naturalHeight);if(!l){unknown++;continue;}if(l.outside)warnings++;if(l.estimated)estimate++;
 const p=panels[l.panel],c=p.canvas,ctx=p.ctx;ctx.save();ctx.translate(l.cx*c.width,l.cy*c.height);ctx.scale(c.width/l.W,c.height/l.H);ctx.rotate(l.angle);ctx.drawImage(im,-l.width/2,-l.height/2,l.width,l.height);if(mode==='move'&&d.key===state.selected){ctx.strokeStyle='#43e0a2';ctx.lineWidth=.18;ctx.setLineDash([.6,.4]);ctx.strokeRect(-l.width/2,-l.height/2,l.width,l.height);}ctx.restore();shown++;}
 for(const p of Object.values(panels))p.texture.needsUpdate=true;
 const hints=[];if(shown)hints.push(t('تم عرض {0} تصميم',shown));if(loading)hints.push(t('جارٍ تحميل {0} تصميم',loading));if(broken)hints.push(t('تعذر فتح {0} صورة',broken));if(warnings)hints.push(t('تنبيه: {0} تصميم يتجاوز منطقة الطباعة',warnings));if(unknown)hints.push(t('مكان آخر: لا توجد معاينة'));if(missing)hints.push(t('{0} ملف بدون معاينة',missing));if(estimate)hints.push(t('مقاسات تقديرية'));if(state.color&&!shirtColor(state.color))hints.push(t('لون تقريبي غير معاير'));hints.push(t('مجسم مرجعي · تحقق من القماش والمقاس مع الورشة'));status.textContent=hints.join(' · ');status.classList.toggle('warn',!!(warnings||missing||unknown||broken));draw();
}
function setState(next){if(!next||!Array.isArray(next.designs))return;const previous=state.designs;state={color:String(next.color||'').slice(0,60),size:String(next.size||'').slice(0,30),selected:String(next.selected||'').slice(0,100),designs:next.designs.slice(0,12).filter(d=>d&&typeof d.key==='string')};const keys=new Set(state.designs.map(d=>d.key));for(const k of images.keys())if(!keys.has(k))images.delete(k);const changed=state.designs.find(d=>!previous.some(p=>p.key===d.key&&p.zone===d.zone));if(changed){const a={front:0,heart:0,back:180,neck:180,left_sleeve:-90,right_sleeve:90}[changed.zone];if(a!==undefined)angle(a*Math.PI/180);}syncTools();redraw();}
function setImage(key,src){if(typeof key!=='string'||typeof src!=='string'||!(/^(blob:|data:image\/(png|jpeg|webp);base64,)/.test(src)))return;if(!state.designs.some(d=>d.key===key))return;const old=images.get(key);if(old?.src===src&&!old.error)return;const entry={src,image:null,error:false};images.set(key,entry);const im=new Image();im.onload=()=>{if(images.get(key)===entry){entry.image=im;syncTools();redraw();}};im.onerror=()=>{if(images.get(key)===entry){entry.error=true;redraw();}};im.src=src;redraw();}

function selected(){return state.designs.find(d=>d.key===state.selected)||state.designs[0];}
function selectedLayout(){const d=selected(),im=d&&images.get(d.key)?.image;return d&&im?{d,l:layout(d,state.size,im.naturalWidth/im.naturalHeight)}:null;}
function syncTools(){const ok=!!selectedLayout()?.l;document.getElementById('move').disabled=!ok;for(const id of ['art-plus','art-minus','art-left','art-right','art-center'])document.getElementById(id).disabled=!ok;document.getElementById('orbit').setAttribute('aria-pressed',String(mode==='orbit'));document.getElementById('move').setAttribute('aria-pressed',String(mode==='move'));}
function setMode(m){if(m==='move'&&!selectedLayout()?.l)return;mode=m;if(controls)controls.enabled=m==='orbit';if(renderer)renderer.domElement.style.cursor=m==='move'?'move':'grab';if(m==='move'){const d=selected();const a={front:0,heart:0,back:180,neck:180,left_sleeve:-90,right_sleeve:90}[d?.zone];if(a!==undefined)angle(a*Math.PI/180);}syncTools();redraw();}
function commit(key,patch){const d=state.designs.find(x=>x.key===key);if(!d)return;Object.assign(d,patch);redraw();const msg={type:'nexus-edit',key,patch};if(window.parent!==window)window.parent.postMessage(msg,location.origin);else if(window.NexusNative)window.NexusNative.commit(JSON.stringify(msg));}
function adjust(action){const a=selectedLayout();if(!a?.l)return;const {d,l}=a;let patch;if(action==='plus'||action==='minus')patch=sizePatch(l,action==='plus'?1.12:1/1.12);else if(action==='center')patch={x:0,y:0,rotation:0};else patch={rotation:((Number(d.rotation||0)+(action==='left'?-15:15)+540)%360)-180};commit(d.key,patch);}
function hit(e,panel){if(!renderer)return null;const b=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(Object.values(panels).map(p=>p.mesh),false);const hit=hits[0];if(!hit||hit.object!==panels[panel]?.mesh||!hit.uv)return null;return {u:hit.uv.x,v:1-hit.uv.y};}
function installGesture(){const canvas=renderer.domElement;canvas.addEventListener('pointerdown',e=>{if(mode!=='move'||drag||!e.isPrimary)return;const a=selectedLayout();if(!a?.l)return;const uv=hit(e,a.l.panel);if(!uv)return;e.preventDefault();canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,key:a.d.key,d:{...a.d},l:a.l,start:uv,patch:{x:Number(a.d.x)||0,y:Number(a.d.y)||0}};});
 canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const uv=hit(e,drag.l.panel);if(!uv)return;e.preventDefault();drag.patch=dragOffset(drag.d,drag.l,drag.start,uv);const d=state.designs.find(d=>d.key===drag.key);if(d)Object.assign(d,drag.patch);if(!raf)raf=requestAnimationFrame(()=>{raf=0;redraw();});});
 const finish=e=>{if(!drag||drag.id!==e.pointerId)return;const {key,patch}=drag;drag=null;commit(key,patch);};canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);canvas.addEventListener('lostpointercapture',finish);
}
window.NexusStudio={setState,setImage};
document.getElementById('orbit').onclick=()=>setMode('orbit');document.getElementById('move').onclick=()=>setMode('move');
for(const a of ['plus','minus','left','right','center'])document.getElementById('art-'+a).onclick=()=>adjust(a);

window.addEventListener('message',e=>{if(e.source!==window.parent||e.origin!==location.origin)return;const d=e.data;if(d?.type==='nexus-state')setState(d.state);else if(d?.type==='nexus-image')setImage(d.key,d.src);});
document.querySelectorAll('[data-angle]').forEach(b=>b.addEventListener('click',()=>angle(Number(b.dataset.angle)*Math.PI/180)));
document.getElementById('plus').onclick=()=>zoom(.82);document.getElementById('minus').onclick=()=>zoom(1.22);document.getElementById('reset').onclick=()=>{if(camera){camera.position.set(0,.07,3.85);controls.target.set(0,-.08,0);controls.update();draw();}};
window.addEventListener('pagehide',()=>{disposed=true;controls?.dispose();renderer?.dispose();scene?.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});fabric?.dispose();images.clear();});
initialize();syncTools();
