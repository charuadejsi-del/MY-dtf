import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {writeFile,unlink,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const html='liquid-motion-test.html',fixture='src/LiquidMotionFixture.svelte';
await writeFile(html,'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">import Fixture from "/src/LiquidMotionFixture.svelte";new Fixture({target:document.getElementById("app")});</script></html>');
await writeFile(fixture,`<script>
import {routeDirection,tabSlot} from './lib/liquidMotion.js';
import LiquidDock from './components/LiquidDock.svelte';
import './lib/liquidMotion.css';
const order=['home','shop','orders'];
let route='home',direction=0;
$: index=tabSlot(route,order);
function sync(){const next=location.hash.slice(1)||'home';if(next!==route)direction=routeDirection(route,next,order);route=next}
</script>
<svelte:window on:hashchange={sync}/>
<div class="liquid-web" style="--accent-soft:#214b31;--accent2:#5cc98a;--accent3:#A8E2BF;--accent-line:#2FA46366;--muted:#A6B7AD">
 <main>{#key route}<div class="liquid-page" class:liquid-forward={direction>0} class:liquid-back={direction<0}><h1>{route}</h1><button on:click={()=>{}}>Action</button></div>{/key}</main>
 <nav class="bottom liquid-glass" class:liquid-nav-ready={index>=0} style="position:fixed;display:flex">
 <LiquidDock {index} count={order.length}/>
 {#each order as id}<a href={'#'+id} class="bl" class:on={route===id} aria-current={route===id?'page':undefined} style="display:flex;flex-direction:column;align-items:center"><span class="ic" style="display:grid;place-items:center">●</span><span>{id}</span></a>{/each}
 </nav>
</div>`);
let server,browser,page;
try{
 server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+html;
 await mkdir('studio-test-output',{recursive:true});
 for(const mobile of [true,false]){
  page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.motionEvents=[];for(const type of ['animationstart','transitionstart'])document.addEventListener(type,e=>window.motionEvents.push({type,name:e.animationName||e.propertyName,cls:e.target.className}),true)});
  await page.goto(url);await page.getByRole('heading',{name:'home'}).waitFor();
  const aligned=()=>{const a=document.querySelector('.bl.on')?.getBoundingClientRect(),b=document.querySelector('.liquid-nav-indicator')?.getBoundingClientRect();return !!a&&!!b&&b.width>0&&Math.abs((a.left+a.right-b.left-b.right)/2)<2&&Math.abs(a.top-b.top)<2&&Math.abs(a.bottom-b.bottom)<2};
  await page.waitForFunction(aligned,undefined,{timeout:5000});
  const dock=await page.locator('.bottom.liquid-glass').evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return{left:r.left,right:r.right,bottom:r.bottom,radius:parseFloat(s.borderTopLeftRadius),gradient:s.backgroundImage,position:s.position,overflow:document.documentElement.scrollWidth>innerWidth}});
  assert.ok(dock.left>=10&&dock.right<= (mobile?390:1280)-10&&dock.bottom<=(mobile?844:800)-10&&dock.radius>=30&&dock.position==='fixed'&&!dock.overflow,JSON.stringify(dock));
  assert.match(dock.gradient,/gradient/);
  // Do not wait for dockReady: first-click animation must survive deferred mount.
  // Start a continuous sampler before navigation; WAAPI does not mutate inline styles each frame.
  await page.evaluate(()=>{
    window.springSamples=[];let stopped=false,frame=0;
    function sample(){if(stopped)return;const slot=document.querySelector('.liquid-nav-slot'),lens=slot?.querySelector('.liquid-nav-indicator');if(slot&&lens){const matrix=new DOMMatrix(getComputedStyle(lens).transform);window.springSamples.push({scale:matrix.a,vertical:matrix.d,x:new DOMMatrix(getComputedStyle(slot).transform).m41,moving:slot.dataset.moving,animations:slot.getAnimations().length});if(window.springSamples.length>400)window.springSamples.shift()}frame=requestAnimationFrame(sample)}
    frame=requestAnimationFrame(sample);window.stopSpringSampling=()=>{stopped=true;cancelAnimationFrame(frame)};
  });
  await page.getByRole('link',{name:'shop'}).click();await page.getByRole('heading',{name:'shop'}).waitFor();
  await page.waitForFunction(()=>window.motionEvents.some(x=>x.name==='liquid-enter-forward')&&window.springSamples.some(s=>s.scale>1.01&&s.vertical<.995&&Math.abs(s.x)>1),undefined,{timeout:5000});
  assert.equal(await page.locator('.liquid-nav-slot').evaluate(el=>getComputedStyle(el).transitionProperty),'none');
  assert.equal(await page.locator('.liquid-nav-slot').getAttribute('data-dock-ready'),'true');
  assert.ok(await page.evaluate(()=>window.springSamples.some(s=>s.scale>1.05&&s.vertical<.98)), 'spring must visibly deform, not only translate');
  await page.waitForFunction(aligned,undefined,{timeout:5000});
  await page.waitForFunction(()=>document.querySelector('.liquid-nav-slot').dataset.moving==='false');
  console.log('Rendered first navigation:',await page.evaluate(()=>({peakStretch:Math.max(...window.springSamples.map(s=>s.scale)),minVertical:Math.min(...window.springSamples.map(s=>s.vertical)),deformedFrames:window.springSamples.filter(s=>s.scale>1.01).length})));
  await page.evaluate(()=>window.stopSpringSampling());
  await page.getByRole('link',{name:'orders'}).click();await page.getByRole('heading',{name:'orders'}).waitFor();
  await page.goBack();await page.getByRole('heading',{name:'shop'}).waitFor();
  await page.waitForFunction(()=>window.motionEvents.some(x=>x.name==='liquid-enter-back'),undefined,{timeout:5000});
  await page.waitForFunction(aligned,undefined,{timeout:5000});
  assert.equal(await page.locator('.liquid-page').count(),1);
  assert.equal(await page.locator('[aria-current=page]').count(),1);
  await page.getByRole('button',{name:'Action'}).click();
  await page.screenshot({path:'studio-test-output/liquid-'+(mobile?'mobile':'desktop')+'.png'});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('link',{name:'home'}).click();await page.getByRole('heading',{name:'home'}).waitFor();
  await page.waitForFunction(aligned,undefined,{timeout:5000});
  assert.equal(await page.locator('.liquid-page').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await page.locator('.liquid-nav-slot').evaluate(el=>getComputedStyle(el).transitionProperty),'none');
  assert.deepEqual(errors,[]);await page.close();page=null;
 }
 console.log('Liquid Web: rendered capsule alignment, forward/back animations, rapid navigation, history and reduced motion passed');
}catch(e){if(page)console.error('Liquid Web diagnostic:',await page.evaluate(()=>({route:location.hash,events:window.motionEvents,samples:window.springSamples?.filter(s=>s.moving==='true'||s.scale>1.01).slice(0,20),sampleCount:window.springSamples?.length,hidden:document.hidden,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,nav:document.querySelector('.bottom')?.outerHTML,viewport:[innerWidth,innerHeight]})).catch(()=>null));throw e}
finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(fixture).catch(()=>{})}
