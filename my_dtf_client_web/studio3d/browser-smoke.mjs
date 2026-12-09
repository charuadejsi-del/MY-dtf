import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const server=createServer(async(req,res)=>{try{
 const name=req.url==='/app.js'?'app.js':req.url==='/'?'index.html':null;if(!name){res.writeHead(404).end();return;}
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
 await page.waitForFunction(()=>!document.getElementById('status').textContent.includes('ملف بدون معاينة'));
 const front=await hash();assert.notEqual(blank,front,'artwork must change actual canvas');
 await mkdir('studio-test-output',{recursive:true});await page.screenshot({path:'studio-test-output/front.png'});
 await page.locator('[data-angle="180"]').click();const back=await hash();assert.notEqual(front,back,'camera orbit must change canvas');await page.screenshot({path:'studio-test-output/back.png'});
 await page.locator('[data-angle="90"]').click();assert.notEqual(await hash(),back);
 await page.evaluate(()=>window.NexusStudio.setState({color:'black',size:'M',designs:[]}));const dark=await hash();assert.notEqual(back,dark);
 assert.equal(await page.locator('#fail').isVisible(),false);assert.deepEqual(errors,[]);
 console.log('Browser WebGL smoke: real canvas, artwork, front/back/side, color, no runtime errors');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
