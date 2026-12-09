import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const server=createServer(async(req,res)=>{try{
 const name=req.url?.split('?')[0]==='/app.js'?'app.js':req.url==='/'?'index.html':null;if(!name){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':'text/html; charset=utf-8');res.end(await readFile('public/studio3d/'+name));
 }catch(e){res.writeHead(500).end(String(e));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:420,height:580},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForSelector('#view canvas');await page.waitForFunction(()=>window.NexusStudio&&document.querySelector('#status').textContent.includes('مجسم مرجعي'));
 const canvas=page.locator('#view canvas');const hash=async()=>createHash('sha256').update(await canvas.screenshot()).digest('hex');
 const blank=await hash();
 await page.evaluate(()=>{const c=document.createElement('canvas');c.width=240;c.height=220;const ctx=c.getContext('2d');ctx.fillStyle='#d42748';ctx.fillRect(0,0,240,220);ctx.fillStyle='#f7e664';ctx.font='bold 70px sans-serif';ctx.fillText('DTF',45,135);
 window.NexusStudio.setState({color:'white',size:'M',designs:[{key:'a',zone:'front',width_cm:25,height_cm:25,x:0,y:0,rotation:0},{key:'b',zone:'back',width_cm:22,height_cm:22,x:0,y:0,rotation:0}]});
 window.NexusStudio.setImage('a',c.toDataURL());window.NexusStudio.setImage('b',c.toDataURL());});
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('تم عرض 2 تصميم'));
 const front=await hash();assert.notEqual(blank,front,'artwork must change actual canvas');
 await mkdir('studio-test-output',{recursive:true});await page.screenshot({path:'studio-test-output/front.png'});
 await page.locator('[data-angle="180"]').click();const back=await hash();assert.notEqual(front,back,'camera orbit must change canvas');await page.screenshot({path:'studio-test-output/back.png'});
 await page.locator('[data-angle="90"]').click();assert.notEqual(await hash(),back);
 await page.evaluate(()=>window.NexusStudio.setState({color:'black',size:'M',designs:[]}));const dark=await hash();assert.notEqual(back,dark);
 assert.equal(await page.locator('#fail').isVisible(),false);assert.deepEqual(errors,[]);
 console.log('Browser WebGL smoke: real canvas, artwork, front/back/side, color, no runtime errors');
}finally{await browser?.close();await new Promise(r=>server.close(r));}

import {createServer as viteServer} from 'vite';
import {writeFile,unlink} from 'node:fs/promises';
const fixture='studio-picker-test.html';
await writeFile(fixture,'<!doctype html><html lang="ar" dir="rtl"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">import "/src/app.css";import Shop from "/src/views/Shop.svelte";new Shop({target:document.querySelector("#app")});</script></html>');
let vite,b;
try{
 vite=await viteServer({server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'error'});await vite.listen();
 b=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await page.route('**/*.supabase.co/**',r=>r.fulfill({status:200,contentType:'application/json',body:'[]',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}}));
 await page.goto('http://127.0.0.1:'+vite.httpServer.address().port+'/'+fixture);
 await page.getByRole('button',{name:'جرّب 3D'}).click();
 const f=page.frameLocator('iframe[title="معاينة التيشيرت ثلاثية الأبعاد"]');await f.locator('canvas').waitFor();await f.locator('#status').filter({hasText:'مجسم مرجعي'}).waitFor();
 const hash=async()=>createHash('sha256').update(await f.locator('canvas').screenshot()).digest('hex');const before=await hash();
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=180;c.height=180;const x=c.getContext('2d');x.fillStyle='#f02952';x.fillRect(0,0,180,180);x.fillStyle='#ffffff';x.font='bold 42px sans-serif';x.fillText('DTF',45,100);return c.toDataURL().split(',')[1]});
 await page.locator('.editor input[type=file]').setInputFiles({name:'actual-client.PNG',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.getByText('التصميم المحدد · 1 ملف',{exact:false}).waitFor();
 await f.locator('#status').filter({hasText:'تم عرض 1 تصميم'}).waitFor();
 assert.notEqual(await hash(),before,'real picker must modify the actual 3D render');
 await f.locator('#art-plus').click();
 await page.locator('.editor-fields input[inputmode="decimal"]').first().waitFor();
 await page.waitForFunction(()=>Number(document.querySelector('.editor-fields input[inputmode="decimal"]')?.value)>0);
 const width=Number(await page.locator('.editor-fields input[inputmode="decimal"]').first().inputValue());
 await f.locator('#art-plus').click();
 await page.waitForFunction(w=>Number(document.querySelector('.editor-fields input[inputmode="decimal"]')?.value)>w,width);
 await f.locator('#move').click();
 const box=await f.locator('canvas').boundingBox();
 // Drag a visible central body panel; verify actual editor coordinates change.
 await page.mouse.move(box.x+box.width*.5,box.y+box.height*.46);await page.mouse.down();await page.mouse.move(box.x+box.width*.56,box.y+box.height*.51,{steps:6});await page.mouse.up();
 await page.locator('.advanced summary').click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.advanced input[type=range]')).slice(0,2).some(x=>Math.abs(Number(x.value))>0));
 await f.locator('#art-center').click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.advanced input[type=range]')).every(x=>Number(x.value)===0));
 await page.screenshot({path:'studio-test-output/picker-mobile.png'});
 await page.locator('.editor input[type=file]').setInputFiles({name:'rejected.psd',mimeType:'application/octet-stream',buffer:Buffer.from('test')});
 await page.locator('.studio-error').waitFor();
 console.log('Real mobile-size Shop UI file picker: PNG rendered, unsupported format visibly rejected');
}finally{await b?.close();await vite?.close();await unlink(fixture).catch(()=>{});}
