// iDIPOS TC-E1 / PL2303TA. No arbitrary serial commands or caller-supplied shell text.
const {execFile}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const VALID=/^COM[1-9][0-9]{0,2}$/;
const KINDS=new Set(['payment','manual_order','expense','source','reverse','refund','open','close','manual','test']);
const PROJECT='https://rgvstogngayhbyvijrbd.supabase.co';
const cmd=(file,args,options={})=>new Promise((resolve,reject)=>execFile(file,args,{windowsHide:true,timeout:10000,maxBuffer:128*1024,...options},(e,stdout)=>e?reject(e):resolve(stdout)));
function commandArgs(port){
 if(!VALID.test(port))throw Error('Invalid COM port');
 const target=Number(port.slice(3))>9?'\\\\.\\'+port:port;
 return ['/d','/s','/c','"mode '+port+' BAUD=9600 PARITY=N DATA=8 STOP=1 && echo A > '+target+'"'];
}
function parsePorts(raw){
 const list=JSON.parse(raw.trim()||'[]');
 return (Array.isArray(list)?list:[list]).filter(x=>x&&VALID.test(x.DeviceID||'')&&/VID_067B&PID_2303/i.test(x.PNPDeviceID||'')).map(x=>({port:x.DeviceID,name:String(x.Name||x.DeviceID).slice(0,150)}));
}
async function listPorts(){
 if(process.platform!=='win32')return [];
 const raw=await cmd('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Get-CimInstance Win32_SerialPort | Select-Object DeviceID,Name,PNPDeviceID | ConvertTo-Json -Compress"]);
 return parsePorts(raw);
}
function setupDrawer({app,ipcMain,allowed}){
 const filename=path.join(app.getPath('userData'),'smart-drawer.json');
 let active=false;
 async function read(){try{const v=JSON.parse(await fs.readFile(filename,'utf8'));if(v&&VALID.test(v.port))return {enabled:v.enabled===true,port:v.port};}catch(_){}return {enabled:false,port:'COM3'};}
 async function rpc(auth,fn,args){
  if(!auth||typeof auth.token!=='string'||auth.token.length>12000||!auth.token||typeof auth.key!=='string'||auth.key.length>3000||!auth.key)throw Error('Authentication required');
  const r=await fetch(PROJECT+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:auth.key,Authorization:'Bearer '+auth.token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(7000)});
  if(!r.ok)throw Error('Server denied drawer operation');
  return r.json();
 }
 const guard=e=>{if(!allowed(e))throw Error('Access denied');};
 ipcMain.handle('drawer:status',async e=>{guard(e);return read();});
 ipcMain.handle('drawer:ports',async e=>{guard(e);return listPorts();});
 ipcMain.handle('drawer:configure',async(e,auth,value)=>{
  guard(e);const policy=await rpc(auth,'dtf_drawer_settings',{});if(policy?.role!=='admin')throw Error('Access denied');
  if(!value||!VALID.test(value.port)||typeof value.enabled!=='boolean')throw Error('Invalid configuration');
  if(value.enabled&&!(await listPorts()).some(x=>x.port===value.port))throw Error('Compatible Prolific controller not detected');
  if(active)throw Error('Drawer busy');
  await fs.writeFile(filename,JSON.stringify({enabled:value.enabled,port:value.port}),{mode:0o600});
  return read();
 });
 ipcMain.handle('drawer:open',async(e,auth,event)=>{
  guard(e);
  if(!event||!KINDS.has(event.kind))throw Error('Invalid operation');
  const config=await read();
  if(!config.enabled&&event.kind!=='test')return {state:'disabled'};
  if(active)return {state:'busy'};
  active=true;
  let id=randomUUID(),reserved=false,state='failed',detail='';
  try{
   const permission=await rpc(auth,'dtf_drawer_reserve',{p_id:id,p_kind:event.kind,p_ref:event.ref||null,p_reason:String(event.reason||'').slice(0,500),p_port:config.port});
   if(!permission?.allowed)return {state:permission?.reason||'denied'};
   reserved=true;
   if(!(await listPorts()).some(x=>x.port===config.port))throw Error('Compatible Prolific controller not detected');
   await cmd('cmd.exe',commandArgs(config.port),{windowsVerbatimArguments:true});
   state='sent';detail='Serial command sent; physical state not measured';
  }catch(error){detail=error?.message?.slice(0,250)||'Command failed';}
  finally{
   if(reserved){try{const saved=await rpc(auth,'dtf_drawer_finish',{p_id:id,p_state:state,p_detail:detail});if(!saved)detail+='; audit status unknown';}catch(_){detail+='; audit status unknown';}}
   active=false;
  }
  return {state,detail};
 });
}
module.exports={setupDrawer,commandArgs,parsePorts};
