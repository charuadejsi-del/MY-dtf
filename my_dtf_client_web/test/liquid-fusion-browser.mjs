import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {writeFile,unlink,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const html='liquid-fusion-test.html',fixture='src/LiquidFusionFixture.svelte';
await writeFile(html,'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">import "/src/app.css";import Fixture from "/src/LiquidFusionFixture.svelte";new Fixture({target:document.getElementById("app")});</script></html>');
await writeFile(fixture,`<script>
import LiquidConfirm from './components/LiquidConfirm.svelte';
import LiquidIsland from './components/LiquidIsland.svelte';
import {beginFusion,setFusionOwner} from './lib/liquidFusion.js';
setFusionOwner('synthetic');
let calls=0,serial=0,job,settle;
function submit(){
 calls++;job=beginFusion('upload',100);
 return new Promise(resolve=>{settle=ok=>{if(ok)job.finish();else job.fail();resolve(ok)}});
}
function download(){job=beginFusion('download')}
function next(){serial++;setFusionOwner('synthetic-'+serial)}
</script>
<main style="padding:170px 20px 40px">
<output id="calls">{calls}</output>
{#key serial}<LiquidConfirm label="Start order" question="Confirm this order?" onConfirm={submit}/>{/key}
<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:20px">
<button on:click={()=>job?.bytes(40)}>Ack 40</button><button on:click={()=>job?.bytes(100)}>Ack 100</button><button on:click={()=>settle?.(true)}>Server OK</button><button on:click={()=>settle?.(false)}>Server error</button><button on:click={download}>Browser download</button><button on:click={()=>job?.handoff()}>Handoff</button><button on:click={next}>Reset</button>
</div></main><LiquidIsland/>`);
let server,browser,page;
try{
 server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+html;
 await mkdir('studio-test-output',{recursive:true});
 for(const mobile of [true,false]){
  page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
  const trigger=page.locator('.fusion-trigger'),island=page.locator('.fusion-island');
  await trigger.click();await page.locator('.fusion-no').click();assert.equal(await page.locator('#calls').textContent(),'0');
  await trigger.click();await page.locator('.fusion-yes').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-neck]')?.getAttribute('d')==='',undefined,{timeout:5000});
  assert.match(await page.locator('[data-lobe="left"]').getAttribute('d'),/^M/);
  await page.screenshot({path:'studio-test-output/fusion-split-'+(mobile?'mobile':'desktop')+'.png'});
  await page.locator('.fusion-yes').click();await island.waitFor();assert.equal(await page.locator('#calls').textContent(),'1');
  assert.equal(await trigger.isDisabled(),true);
  await page.getByRole('button',{name:'Ack 40'}).click();
  await page.locator('.fusion-num').filter({hasText:'40%'}).waitFor();
  await page.locator('.fusion-summary').click();
  await page.locator('.fusion-tank').waitFor();
  const surface=page.locator('[data-water="front"]');const shape=await surface.getAttribute('d');await page.waitForFunction(old=>{const d=document.querySelector('[data-water="front"]')?.getAttribute('d');return d&&d!==old},shape,{timeout:5000});
  assert.equal(await page.locator('.fusion-progress').getAttribute('aria-valuenow'),'40');
  await page.screenshot({path:'studio-test-output/fusion-transfer-'+(mobile?'mobile':'desktop')+'.png'});
  await page.locator('.fusion-summary').click();
  await page.getByRole('button',{name:'Ack 100'}).click();
  await page.locator('.fusion-num').filter({hasText:'100%'}).waitFor();
  assert.equal(await page.locator('.fusion-orb.complete').count(),0);
  await page.getByRole('button',{name:'Server OK'}).click();
  await page.locator('.fusion-orb.complete').waitFor();
  assert.equal(await trigger.evaluate(el=>el.classList.contains('success')),true);
  await page.getByRole('button',{name:'Reset'}).click();await island.waitFor({state:'detached'});
  await trigger.click();await page.locator('.fusion-yes').click();
  await page.getByRole('button',{name:'Server error'}).click();
  await page.locator('.fusion-orb.failed').waitFor();assert.equal(await trigger.isDisabled(),false);
  await page.getByRole('button',{name:'Browser download'}).click();
  await page.locator('.fusion-orb.unknown').waitFor();assert.equal(await page.locator('.fusion-num').count(),0);
  await page.getByRole('button',{name:'Handoff'}).click();
  await page.locator('.fusion-copy small').filter({hasText:'مدير التنزيلات'}).waitFor();assert.equal(await page.locator('.fusion-orb.complete').count(),0);
  await page.getByRole('button',{name:'Reset'}).click();await island.waitFor({state:'detached'});
  await page.emulateMedia({reducedMotion:'reduce'});await trigger.click();
  assert.equal(await page.locator('.fusion-split').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.deepEqual(errors,[]);await page.close();page=null;
 }
 console.log('Liquid Fusion: cancel, one submission, real progress, no early success, failure, handoff, reset and reduced motion passed');
}catch(e){if(page)console.error('Liquid Fusion diagnostic:',await page.evaluate(()=>({calls:document.querySelector('#calls')?.textContent,island:document.querySelector('.fusion-island')?.textContent,trigger:document.querySelector('.fusion-trigger')?.textContent,viewport:[innerWidth,innerHeight]})).catch(()=>null));throw e}
finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(fixture).catch(()=>{})}
