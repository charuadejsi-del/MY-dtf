const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const query=promisify(execFile);
function chromeCandidates(env=process.env){
 return [...new Set([env.LOCALAPPDATA,env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432].filter(Boolean).map(p=>path.win32.join(p,'Google','Chrome','Application','chrome.exe')))];
}
async function findChrome(){
 const candidates=chromeCandidates();
 for(const root of ['HKCU','HKLM'])for(const view of ['/reg:64','/reg:32']){
  try{const {stdout}=await query('reg.exe',['query',root+'\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe','/ve',view],{windowsHide:true,timeout:3000});const m=stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+?chrome\.exe)\s*$/im);if(m)candidates.push(m[1].trim().replace(/^"|"$/g,''));}catch(_){}
 }
 for(const p of candidates){if(!path.win32.isAbsolute(p)||path.win32.basename(p).toLowerCase()!=='chrome.exe')continue;try{if((await fs.stat(p)).isFile())return p;}catch(_){}}
 throw Error('Google Chrome غير مثبت أو لم يتم العثور عليه. ثبّت Chrome ثم أعد المحاولة.');
}
function officialUrl(value){
 const u=new URL(value);
 if(u.origin!=='https://yalidine.app'||u.pathname!=='/app/bordereau.php'||u.username||u.password||!u.searchParams.get('tracking')||!u.searchParams.get('token'))throw Error('رابط بوردرو Yalidine غير صالح');
 return u.href;
}
function labelHtml(pages){
 if(!Array.isArray(pages)||pages.length<1||pages.length>10)throw Error('عدد صفحات غير صالح');
 let size=0;
 const body=pages.map(p=>{
  if(!p||![p.x,p.y,p.width,p.height].every(Number.isFinite)||p.x<0||p.y<0||p.width<=0||p.height<=0||p.x+p.width>100.01||p.y+p.height>150.01)throw Error('أبعاد غير صالحة');
  if(typeof p.png!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(p.png))throw Error('صورة البوردرو غير صالحة');
  size+=p.png.length;if(size>12000000)throw Error('البوردرو كبير جداً');
  return '<section><img style="left:'+p.x+'mm;top:'+p.y+'mm;width:'+p.width+'mm;height:'+p.height+'mm" src="'+p.png+'"></section>';
 }).join('');
 return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><style>@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0}section{width:100mm;height:150mm;position:relative;break-after:page}section:last-child{break-after:auto}img{position:absolute;display:block}</style></head><body>'+body+'</body></html>';
}
function launch(chrome,url){return new Promise((resolve,reject)=>{const p=spawn(chrome,['--new-tab',url],{shell:false,detached:true,stdio:'ignore',windowsHide:false});p.once('error',reject);p.once('spawn',()=>{p.unref();resolve(true)});});}
async function cleanup(dir){for(const f of await fs.readdir(dir).catch(()=>[])){if(!/^yalidine-[a-f0-9-]+\.pdf$/.test(f))continue;const p=path.join(dir,f);try{if(Date.now()-(await fs.stat(p)).mtimeMs>86400000)await fs.unlink(p);}catch(_){}}}
function setupChromeLabels({app,ipcMain,BrowserWindow,getWindow,fromApp}){
 const valid=e=>fromApp(e)&&e.sender===getWindow()?.webContents&&e.senderFrame===e.sender.mainFrame;
 let busy=false;
 ipcMain.handle('slips:chromeOriginal',async(e,url)=>{if(!valid(e))throw Error('Accès refusé');return launch(await findChrome(),officialUrl(url));});
 ipcMain.handle('slips:chromeLabel',async(e,pages)=>{
  if(!valid(e))throw Error('Accès refusé');if(busy)throw Error('فتح البوردرو قيد التنفيذ');busy=true;let w,file;
  try{
   const html=labelHtml(pages),chrome=await findChrome();
   w=new BrowserWindow({show:false,width:400,height:600,webPreferences:{javascript:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
   await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
   const pdf=await w.webContents.printToPDF({preferCSSPageSize:true,pageSize:{width:100/25.4,height:150/25.4},margins:{top:0,bottom:0,left:0,right:0},printBackground:true});
   const dir=path.join(app.getPath('userData'),'chrome-labels');await fs.mkdir(dir,{recursive:true});await cleanup(dir);
   file=path.join(dir,'yalidine-'+require('node:crypto').randomUUID()+'.pdf');await fs.writeFile(file,pdf,{flag:'wx',mode:0o600});
   await launch(chrome,pathToFileURL(file).href);return true;
  }catch(e){if(file)await fs.unlink(file).catch(()=>{});throw e;}finally{if(w&&!w.isDestroyed())w.destroy();busy=false;}
 });
}
module.exports={setupChromeLabels,chromeCandidates,officialUrl,labelHtml};
