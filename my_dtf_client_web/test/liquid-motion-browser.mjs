import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {writeFile,unlink} from 'node:fs/promises';
import assert from 'node:assert/strict';
const html='liquid-motion-test.html',fixture='src/LiquidMotionFixture.svelte';
await writeFile(html,'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">import Fixture from "/src/LiquidMotionFixture.svelte";new Fixture({target:document.getElementById("app")});</script></html>');
await writeFile(fixture,`<script>
import {createLiquidPage,liquidNav} from './lib/liquidMotion.js';
import './lib/liquidMotion.css';
const liquidPage=createLiquidPage(),order=['home','shop','orders'];
let route='home';
function sync(){route=location.hash.slice(1)||'home'}
</script>
<svelte:window on:hashchange={sync}/>
<div class="liquid-web" style="--accent-soft:#214b31;--accent2:#5cc98a">
 <main>{#key route}<div class="liquid-page" use:liquidPage={{key:route,order}}><h1>{route}</h1><button on:click={()=>{}}>Action</button></div>{/key}</main>
 <nav class="bottom" use:liquidNav style="position:fixed;bottom:0;left:0;right:0;display:flex;justify-content:space-around;padding:8px">
 {#each order as id}<a href={'#'+id} class="bl" class:on={route===id} aria-current={route===id?'page':undefined}><span class="ic" style="display:grid;place-items:center;width:48px;height:30px">{id}</span></a>{/each}
 </nav>
</div>`);
let server,browser;
try{
 server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+html;
 for(const mobile of [true,false]){
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await page.getByRole('heading',{name:'home'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.liquid-nav-indicator')?.getBoundingClientRect().width>0);
  await page.evaluate(()=>{
    window.motionFrames=[];
    const original=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){if(this.matches('.liquid-page,.liquid-nav-indicator'))window.motionFrames.push({name:this.className,duration:options.duration,frames});return original.call(this,frames,options)};
  });
  await page.getByRole('link',{name:'shop'}).click();await page.getByRole('heading',{name:'shop'}).waitFor();
  await page.waitForFunction(()=>window.motionFrames.some(x=>x.name==='liquid-nav-indicator'));
  assert.ok((await page.evaluate(()=>window.motionFrames)).some(x=>x.name==='liquid-page'));
  await page.getByRole('link',{name:'orders'}).click();await page.getByRole('heading',{name:'orders'}).waitFor();
  await page.goBack();await page.getByRole('heading',{name:'shop'}).waitFor();
  assert.equal(await page.locator('.liquid-page').count(),1);
  await page.getByRole('button',{name:'Action'}).click();
  await page.waitForFunction(()=>document.querySelector('.liquid-page').getAnimations().length===0);
  assert.equal(await page.locator('[aria-current=page]').count(),1);
  await page.emulateMedia({reducedMotion:'reduce'});await page.evaluate(()=>{window.motionFrames=[]});
  await page.getByRole('link',{name:'home'}).click();await page.getByRole('heading',{name:'home'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.liquid-nav-indicator')?.getAnimations().length===0);
  assert.equal((await page.evaluate(()=>window.motionFrames)).length,0);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Liquid Web: directional transitions, travelling capsule, rapid navigation, back, reduced motion and click cleanup passed');
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(fixture).catch(()=>{})}
