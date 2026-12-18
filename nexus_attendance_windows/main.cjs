'use strict';
const {app,BrowserWindow,ipcMain,safeStorage,session,dialog}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os');
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomBytes}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {createReceiver,durableSave,recordKey}=require('./attendance-adms');
const {loadReview,loadJournal}=require('./attendance-review');
const {createDirectory,attachNames,listEmployees,activeEmployees,activeReview}=require('./employee-directory.cjs');
const {createQuery}=require('./read-query.cjs');
const {createSync,createSecretStore,enroll}=require('./chronos-sync.cjs');
// NEXUS CHRONOS — public project URL and publishable key only (no service_role, no secret).
const CHRONOS_URL='https://rgvstogngayhbyvijrbd.supabase.co',CHRONOS_KEY='sb_publishable_59GBDPq_jj4kVlKNBAIcfA_c03u3zbu';
const background=process.argv.includes('--chronos-background');
const bootAt=Date.now();
// Read the bundled script once while the executable resources are available.
const certificateCommand=Buffer.from(require('node:fs').readFileSync(path.join(__dirname,'certificate.ps1'),'utf8'),'utf16le').toString('base64');
app.setPath('userData',path.join(app.getPath('appData'),'NEXUS Attendance Pilot'));
const dir=path.join(app.getPath('userData'),'journal');
const directory=createDirectory(path.join(app.getPath('userData'),'employees-v1.dpapi'),safeStorage);
const roster=createDirectory(path.join(app.getPath('userData'),'active-roster-v1.dpapi'),safeStorage);
const pendingPath=path.join(app.getPath('userData'),'pending-roster-v1.dpapi');
const page=pathToFileURL(path.join(__dirname,'index.html')).href;
// One-shot setup from the local launch environment only. Never log or publish names.
const setupPayload=process.env.NEXUS_EMPLOYEE_SETUP;
delete process.env.NEXUS_EMPLOYEE_SETUP;
let setupResult=null,activeSerial=null,activeCount=0;
const secrets=createSecretStore(path.join(app.getPath('userData'),'station-v1.dpapi'),safeStorage);
let sync=null,enrolled=false,autoTimer=null,autoError=null;
let win,receiver=null,busy=false,quitting=false,query=null,lastReceiverState=null;
const run=promisify(execFile);
function allowed(e){return win&&!win.isDestroyed()&&e.sender===win.webContents&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===page;}
function assertLocal(e){if(!allowed(e))throw Error('Access denied');}
async function status(){
 let total=0;
 try{total=(await fs.readdir(dir)).filter(n=>/^[a-f0-9]{64}\.dpapi$/.test(n)).length;}catch(e){if(e.code!=='ENOENT')throw e;}
 return {...(receiver?.state||lastReceiverState||{listening:false}),total,query:query?.status()||null,setup:setupResult,activeSerial,activeCount,chronos:{enrolled,auto:!!(enrolled&&receiver&&!query),autoError,sync:sync?sync.status():null}};
}
// Verified durable write first, then cloud sync is nudged. Acknowledgement to the device
// happens only after this promise resolves (see createReceiver).
const saveAndSync=(sn,rows)=>durableSave(dir,safeStorage,sn,rows,{verify:true}).then(r=>{sync?.kick();return r;});
async function temporaryCertificate(){
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'nexus-att-'));
 const pfxPath=path.join(folder,'server.pfx'),passphrase=randomBytes(32).toString('hex');
 try{
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  try{await run(exe,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',certificateCommand],{windowsHide:true,timeout:30000,env:{...process.env,NEXUS_PFX_PATH:pfxPath,NEXUS_PFX_PASSWORD:passphrase}});}catch{throw Error('Création du certificat local impossible. Vérifiez le compte Windows et la disponibilité de PowerShell.');}
  return {pfx:await fs.readFile(pfxPath),passphrase};
 }finally{await fs.rm(folder,{recursive:true,force:true});}
}
ipcMain.handle('pilot:status',async e=>{assertLocal(e);return status();});
async function start(e,serial,day=null,confirm=false,namesOnly=false){
 assertLocal(e);
 // A manual retrieval temporarily replaces the automatic listener (same port), which resumes afterwards.
 if(enrolled&&receiver&&!query&&!busy){clearTimeout(autoTimer);const r=receiver;receiver=null;await r.stop();}
 if(busy||receiver||quitting)throw Error('Busy');
 if(!/^[A-Za-z0-9]{6,32}$/.test(serial))throw Error('Invalid serial');
 if(!safeStorage.isEncryptionAvailable())throw Error('Windows encryption unavailable');
 busy=true;
 try{
  const existing=day?await loadReview(dir,safeStorage,day,recordKey):[];
  const nextQuery=day?createQuery(serial,day,existing.filter(r=>r.serial===serial).map(r=>r.pin),namesOnly===true):null;
  const tls=await temporaryCertificate();
  try{
   if(quitting)throw Error('Closing');
   const next=createReceiver({serial,tls,query:nextQuery,acknowledge:!!nextQuery&&confirm===true,save:saveAndSync});
   await next.start();receiver=next;query=nextQuery;lastReceiverState=null;return status();
  }finally{tls.pfx.fill(0);}
 }finally{busy=false;}
}
ipcMain.handle('pilot:start',(e,serial)=>start(e,serial));
ipcMain.handle('pilot:retrieve',(e,serial,day,confirm)=>start(e,serial,day,confirm));
ipcMain.handle('pilot:names',(e,serial,day,confirm)=>start(e,serial,day,confirm,true));
// Automatic live reception once the station is enrolled: one listener only (same port 8082,
// guarded by busy/receiver and the single-instance lock). Records are acknowledged only
// after the encrypted journal write has been verified. Retries if the network is not ready.
async function autoReceive(){
 clearTimeout(autoTimer);autoTimer=null;
 if(quitting||!enrolled||!activeSerial||receiver||busy)return;
 busy=true;
 try{
  const tls=await temporaryCertificate();
  try{const next=createReceiver({serial:activeSerial,tls,acknowledge:true,save:saveAndSync});await next.start();receiver=next;query=null;lastReceiverState=null;autoError=null;}
  finally{tls.pfx.fill(0);}
 }catch(e){autoError=e?.code||'start_failed';if(!quitting)autoTimer=setTimeout(()=>void autoReceive(),30000);}
 finally{busy=false;}
}
function startChronos(){
 if(sync)return;
 sync=createSync({journalDir:dir,statePath:path.join(app.getPath('userData'),'sync-state-v1.dpapi'),secrets,safeStorage,recordKey,version:app.getVersion(),receiverState:()=>receiver?.state||lastReceiverState});
 sync.start();
 const exe=process.env.PORTABLE_EXECUTABLE_FILE||process.execPath;
 try{app.setLoginItemSettings({openAtLogin:true,path:exe,args:['--chronos-background']});}catch{}
 void autoReceive();
}
ipcMain.handle('chronos:status',async e=>{assertLocal(e);return status();});
ipcMain.handle('chronos:enroll',async(e,email,password,label)=>{
 assertLocal(e);
 if(!activeSerial)throw Error('Annuaire actif requis avant l’inscription');
 if(typeof email!=='string'||!email||email.length>200||typeof password!=='string'||!password||password.length>200)throw Error('Identifiants invalides');
 const name=String(label||'Atelier').trim().slice(0,60)||'Atelier';
 await enroll({url:CHRONOS_URL,anonKey:CHRONOS_KEY,email,password,serial:activeSerial,label:name,secrets});
 enrolled=true;
 if(receiver&&query){await receiver.stop();receiver=null;query=null;}
 startChronos();
 return status();
});
ipcMain.handle('chronos:sync-now',async e=>{assertLocal(e);if(!sync)throw Error('Station non inscrite');await sync.syncOnce();return status();});
ipcMain.handle('pilot:stop',async e=>{assertLocal(e);if(busy)throw Error('Busy');busy=true;try{if(receiver){await receiver.stop();lastReceiverState={...receiver.state,listening:false};receiver=null;}return status();}finally{busy=false;if(enrolled&&!quitting)autoTimer=setTimeout(()=>void autoReceive(),1000);}});
ipcMain.handle('chronos:quit',e=>{assertLocal(e);quitting=true;app.quit();return true;});
ipcMain.handle('pilot:review',async(e,day)=>{assertLocal(e);if(busy)throw Error('Busy');busy=true;try{const rows=await loadReview(dir,safeStorage,day,recordKey);if(activeSerial)return activeReview(rows,await roster.read());return attachNames(rows,await directory.read()).map(r=>({...r,name:r.name||(query?.serial===r.serial?query.names.get(r.pin)||null:null)}));}finally{busy=false;}});
ipcMain.handle('pilot:employees',async(e,serial)=>{assertLocal(e);if(busy)throw Error('Busy');busy=true;try{const records=await loadJournal(dir,safeStorage,recordKey);return activeSerial?activeEmployees(records,await roster.read(),serial):listEmployees(records,await directory.read(),serial);}finally{busy=false;}});
ipcMain.handle('pilot:employee-save',async(e,serial,pin,name)=>{assertLocal(e);if(busy)throw Error('Busy');busy=true;try{if(activeSerial)throw Error('Liste active fournie par la direction');return await directory.set(serial,pin,name);}finally{busy=false;}});
ipcMain.handle('pilot:employee-seed',async(e,serial,raw)=>{assertLocal(e);if(busy||quitting)throw Error('Busy');busy=true;try{if(typeof raw!=='string'||raw.length>100000)throw Error('Liste invalide');const data=JSON.parse(raw);if(!data||data.serial!==serial||!Array.isArray(data.rows))throw Error('Liste destinée à une autre pointeuse ou invalide');if(activeSerial)throw Error('Liste active fournie par la direction');const saved=await directory.seed(serial,data.rows);return saved.length;}finally{busy=false;}});
async function readPrivateSetup(){
 let st;try{st=await fs.lstat(pendingPath);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 if(!st.isFile()||st.size<1||st.size>200000)throw Error('Configuration privee invalide');
 const script="Add-Type -AssemblyName System.Security; $b=[IO.File]::ReadAllBytes($env:NEXUS_ROSTER_PENDING); $p=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::WriteLine([Convert]::ToBase64String($p))";
 const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const {stdout}=await run(exe,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:15000,maxBuffer:300000,env:{...process.env,NEXUS_ROSTER_PENDING:pendingPath}});
 const payload=JSON.parse(Buffer.from(stdout.trim(),'base64').toString('utf8'));
 if(!payload||payload.mode!=='replace-active-roster'||!Array.isArray(payload.rows))throw Error('Configuration privee invalide');
 const saved=await roster.replaceRoster(payload.serial,payload.rows);
 await fs.unlink(pendingPath);
 return {serial:payload.serial,count:saved.length};
}
async function loadActiveRoster(){
 const entries=await roster.read();const serials=new Set([...entries.values()].map(r=>r.serial));
 if(serials.size>1)throw Error('Annuaire actif invalide');
 activeSerial=[...serials][0]||null;activeCount=entries.size;
}
if(!app.requestSingleInstanceLock()){app.quit();}else{
 app.on('second-instance',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.focus();}});
 app.whenReady().then(async()=>{
  try{setupResult=await readPrivateSetup();await loadActiveRoster();}catch{dialog.showErrorBox('Annuaire prive','Configuration privee non appliquee ou annuaire inaccessible. Aucun pointage modifie.');app.quit();return;}
  try{enrolled=!!(await secrets.read());}catch{enrolled=false;autoError='credentials_unreadable';}
  if(enrolled)startChronos();
  if(setupPayload!==undefined&&!activeSerial){
   try{
    if(setupPayload.length>100000)throw Error('Liste trop volumineuse');
    const payload=JSON.parse(setupPayload);
    if(!payload||!Array.isArray(payload.rows))throw Error('Liste invalide');
    const saved=await directory.seed(payload.serial,payload.rows);
    setupResult={serial:payload.serial,count:saved.length};
   }catch(e){dialog.showErrorBox('Annuaire local — aucune association appliquée',e.message?.startsWith('Conflit avec une association existante : ID ')?e.message:'Configuration invalide ou annuaire inaccessible. Vérifiez les données et le compte Windows.');}
  }
  session.defaultSession.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_d,cb)=>cb({cancel:true}));
  win=new BrowserWindow({width:960,height:760,minWidth:650,minHeight:500,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,devTools:false}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.loadURL(page);
  if(background)win.once('ready-to-show',()=>win.minimize());
  // Closing the window must not stop reception once enrolled: it is minimised instead.
  win.on('close',ev=>{if(enrolled&&!quitting){ev.preventDefault();win.minimize();}});
 });
 // Crash recovery: relaunch after an unexpected main-process failure (not during the first minute, to avoid loops).
 process.on('uncaughtException',()=>{if(enrolled&&!quitting&&Date.now()-bootAt>60000)app.relaunch();app.exit(1);});
 app.on('window-all-closed',()=>app.quit());
 app.on('before-quit',e=>{quitting=true;clearTimeout(autoTimer);sync?.stop();if(receiver){e.preventDefault();const r=receiver;receiver=null;void r.stop().finally(()=>app.quit());}});
}
