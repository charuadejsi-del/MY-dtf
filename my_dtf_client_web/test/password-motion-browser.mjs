import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {writeFile,unlink,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const html='password-motion-test.html',fixture='src/PasswordMotionFixture.svelte';
await writeFile(html,'<!doctype html><html lang="ar" dir="rtl"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">import "/src/app.css";import Fixture from "/src/PasswordMotionFixture.svelte";new Fixture({target:document.getElementById("app")});</script></html>');
await writeFile(fixture,`<script>
import PasswordMotion from './components/PasswordMotion.svelte';
import {finishPasswordReveal} from './lib/passwordReveal.js';
import {onMount,tick} from 'svelte';
let motion,stage='auth',pw='synthetic-test-only',ready=false,outcome='';
onMount(async()=>{await tick();ready=!!motion&&typeof motion.play==='function'});
async function good(){outcome=await motion.play('success');stage='next';await tick();setTimeout(finishPasswordReveal,350)}
async function bad(){outcome=await motion.play('reject')}
</script>
<div data-ready={ready} data-outcome={outcome}>
{#if stage==='auth'}<div style="min-height:100vh;display:grid;place-items:center;padding:20px"><div class="auth card" style="width:min(420px,100%);padding:24px"><h1>debieb Graphic</h1><form><label for="em">Email</label><input id="em" type="email" value="test@example.invalid"/><label for="pw">Password</label><PasswordMotion bind:this={motion}><input id="pw" type="password" bind:value={pw}/></PasswordMotion><button class="btn lg block" type="button" disabled={!ready} on:click={good}>Success</button><button class="btn quiet block" type="button" disabled={!ready} on:click={bad}>Reject</button></form></div></div>{:else}<main style="min-height:100vh;background:#246846"><h1>Next screen</h1></main>{/if}
</div>`);
let server,browser,page;
const errors=[];
try{
 server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'no-preference'});
 page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+html;
 await page.bringToFront();await page.goto(url);await page.locator('[data-ready="true"]').waitFor();
 await page.waitForFunction(()=>document.visibilityState==='visible'&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
 // Start only once Svelte bindings exist and the emulated mobile layout has settled.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const canvas=page.locator('canvas[data-password-motion="v3"]');
 await mkdir('studio-test-output',{recursive:true});
 await page.getByRole('button',{name:'Reject'}).click();
 await canvas.waitFor({timeout:5000});
 await page.waitForFunction(()=>{const c=document.querySelector('canvas[data-password-motion="v3"]');return c&&Number(c.dataset.motionProgress)>=.18},{},{timeout:5000});
 await page.screenshot({path:'studio-test-output/password-reject.png'});
 await canvas.waitFor({state:'detached',timeout:5000});
 assert.equal(await page.locator('[data-ready="true"]').getAttribute('data-outcome'),'completed');
 assert.equal(await page.locator('#pw').inputValue(),'synthetic-test-only');
 await page.getByRole('button',{name:'Success'}).click();
 await canvas.waitFor({timeout:5000});
 await page.waitForFunction(()=>{const c=document.querySelector('canvas[data-password-motion="v3"]');return c&&Number(c.dataset.motionProgress)>=.48},{},{timeout:5000});
 await page.screenshot({path:'studio-test-output/password-curl.png'});
 await page.getByText('Next screen').waitFor({timeout:5000});
 await canvas.waitFor({timeout:5000});
 assert.equal(await page.locator('[data-ready="true"]').getAttribute('data-outcome'),'completed');
 // A transparent region plus an opaque corner proves the actual view is revealed through a mask.
 await page.waitForFunction(()=>{const c=document.querySelector('canvas[data-password-motion="v3"]');if(!c)return false;const g=c.getContext('2d');return g.getImageData(Math.floor(c.width/2),Math.floor(c.height*.43),1,1).data[3]===0&&g.getImageData(0,0,1,1).data[3]>0},{},{timeout:5000});
 await page.screenshot({path:'studio-test-output/password-reveal.png'});
 await canvas.waitFor({state:'detached',timeout:5000});assert.deepEqual(errors,[]);
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto(url);await page.locator('[data-ready="true"]').waitFor();
 await page.getByRole('button',{name:'Success'}).click();await page.getByText('Next screen').waitFor();
 assert.equal(await canvas.count(),0);assert.equal(await page.locator('[data-ready="true"]').getAttribute('data-outcome'),'reduced');
 console.log('Password Motion: reject, curl, transparent reveal, cleanup and reduced motion passed');
}catch(e){
 if(page){console.error('Password Motion diagnostic:',JSON.stringify(await page.evaluate(()=>({visibility:document.visibilityState,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,state:document.querySelector('.password-motion')?.dataset.motionState,outcome:document.querySelector('[data-ready]')?.dataset.outcome,canvases:document.querySelectorAll('canvas[data-password-motion]').length,viewport:[innerWidth,innerHeight]})).catch(()=>({unavailable:true}))),JSON.stringify(errors))}
 throw e;
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(fixture).catch(()=>{})}
