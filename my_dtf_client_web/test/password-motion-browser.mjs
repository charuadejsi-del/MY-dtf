import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {writeFile,unlink,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const html='password-motion-test.html',fixture='src/PasswordMotionFixture.svelte';
await writeFile(html,'<!doctype html><html lang="ar" dir="rtl"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">import "/src/app.css";import Fixture from "/src/PasswordMotionFixture.svelte";new Fixture({target:document.getElementById("app")});</script></html>');
await writeFile(fixture,`<script>
import PasswordMotion from './components/PasswordMotion.svelte';
import {playPasswordMotion} from './lib/passwordMotionController.js';
import {finishPasswordReveal} from './lib/passwordReveal.js';
import {tick} from 'svelte';
let stage='auth',pw='synthetic-test-only',outcome='idle',busy=false;
async function submit(event){
 const form=event.currentTarget,kind=event.submitter.value;
 if(busy)return;busy=true;outcome='running';
 try{outcome=await playPasswordMotion(form,kind);if(kind==='success'){stage='next';await tick();setTimeout(finishPasswordReveal,220)}}
 finally{busy=false}
}
</script>
<output id="motion-outcome">{outcome}</output>
{#if stage==='auth'}<div style="min-height:100vh;display:grid;place-items:center;padding:20px"><div class="auth card" style="width:min(420px,100%);padding:24px"><h1>debieb Graphic</h1><form on:submit|preventDefault={submit}><label for="em">Email</label><input id="em" type="email" value="test@example.invalid"/><label for="pw">Password</label><PasswordMotion><input id="pw" type="password" bind:value={pw}/></PasswordMotion><button class="btn lg block" type="submit" value="success" disabled={busy}>Success</button><button class="btn quiet block" type="submit" value="reject" disabled={busy}>Reject</button></form></div></div>{:else}<main style="min-height:100vh;background:#246846"><h1>Next screen</h1></main>{/if}`);
let server,browser,page;
const errors=[];
async function observe(page){
 await page.evaluate(()=>{
   window.__motionObservation={frames:0,max:0,pixels:0,reveal:false,removed:false};
   const o=window.__motionObservation;
   function sample(){
     const c=document.querySelector('canvas[data-password-motion="v3"]');
     if(c){
       o.frames++;o.max=Math.max(o.max,Number(c.dataset.motionProgress)||0);
       const ctx=c.getContext('2d');
       if(ctx){
         const x=Math.floor(c.width/2),y=Math.floor(c.height*.43);
         if(ctx.getImageData(x,y,1,1).data[3])o.pixels++;
         if(document.querySelector('main')&&ctx.getImageData(x,y,1,1).data[3]===0&&ctx.getImageData(0,0,1,1).data[3]>0)o.reveal=true;
       }
     }else if(o.frames)o.removed=true;
     if(window.__motionObservation===o&&!o.removed)requestAnimationFrame(sample);
   }
   requestAnimationFrame(sample);
 });
}
try{
 server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+html;
 const read=()=>page.evaluate(()=>window.__motionObservation);
 const outcome=()=>page.locator('#motion-outcome').textContent();
 const done=()=>page.waitForFunction(()=>document.querySelector('#motion-outcome')?.textContent==='completed');
 await mkdir('studio-test-output',{recursive:true});
 for(const mobile of [true,false]){
   page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
   page.on('pageerror',e=>errors.push(e.message));await page.bringToFront();await page.goto(url);
   await page.locator('.password-motion input').waitFor();
   await page.waitForFunction(()=>document.visibilityState==='visible'&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
   await observe(page);
   await page.getByRole('button',{name:'Reject'}).click();
   await done();
   await page.waitForFunction(()=>window.__motionObservation?.removed);
   let seen=await read();
   assert.ok(seen.frames>2&&seen.max>.8,JSON.stringify(seen));
   assert.equal(await page.locator('#pw').inputValue(),'synthetic-test-only');
   assert.equal(await page.locator('.password-motion .field').evaluate(el=>getComputedStyle(el).opacity),'1');
   await observe(page);await page.getByRole('button',{name:'Success'}).click();
   await done();await page.getByText('Next screen').waitFor();
   await page.waitForFunction(()=>window.__motionObservation?.removed);
   seen=await read();assert.ok(seen.frames>2&&seen.max>.8&&seen.pixels>0&&seen.reveal,JSON.stringify(seen));
   assert.equal(await page.locator('canvas[data-password-motion]').count(),0);
   await page.screenshot({path:'studio-test-output/password-'+(mobile?'mobile':'desktop')+'.png'});
   await page.emulateMedia({reducedMotion:'reduce'});await page.goto(url);
   await page.getByRole('button',{name:'Success'}).click();await page.getByText('Next screen').waitFor();
   assert.equal(await outcome(),'reduced');assert.equal(await page.locator('canvas[data-password-motion]').count(),0);
   await page.close();page=null;
 }
 assert.deepEqual(errors,[]);
 console.log('Password Motion: real Svelte DOM form, reject, success, transparent reveal, cleanup, mobile/desktop and reduced motion passed');
}catch(e){
 if(page){console.error('Password Motion diagnostic:',JSON.stringify(await page.evaluate(()=>({visibility:document.visibilityState,state:document.querySelector('.password-motion')?.dataset.motionState,outcome:document.querySelector('#motion-outcome')?.textContent,observation:window.__motionObservation,canvases:document.querySelectorAll('canvas[data-password-motion]').length,viewport:[innerWidth,innerHeight]})).catch(()=>({unavailable:true}))),JSON.stringify(errors))}
 throw e;
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(fixture).catch(()=>{})}
