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
 const data=JSON.parse(raw.trim()||'[]');
 const unique=new Map();
 for(const x of Array.isArray(data)?data:[data]){
  if(!x)continue;
  const name=String(x.FriendlyName||x.Name||'');
  const id=String(x.InstanceId||x.PNPDeviceID||x.PNPDeviceID||'');
  const port=String(x.Port||x.DeviceID||'').match(/^COM[1-9][0-9]{0,2}$/)?.[0]||name.match(/\((COM[1-9][0-9]{0,2})\)\s*$/i)?.[1]?.toUpperCase();
  // Older PL2303 drivers may not populate Win32_SerialPort at all. PnP
  // friendly names and hardware IDs are the identity, not a generic COM port.
  if(!port||!VALID.test(port)||x.Present===false||(x.Status&&x.Status!=='OK')||(x.ConfigManagerErrorCode!=null&&Number(x.ConfigManagerErrorCode)!==0))continue;
  if(!/VID_067B&PID_2303/i.test(id)&&!/Prolific\s+USB.to.Serial\s+Comm\s+Port/i.test(name))continue;
  if(/DO NOT SUPPORT|NOT SUPPORTED/i.test(name))continue;
  unique.set(port,{port,name:(name||port).slice(0,150)});
 }
 return [...unique.values()];
}
const PORT_SCRIPT="$ErrorActionPreference='Stop'; $result=@(); try { $result+=@(Get-PnpDevice -PresentOnly -Class Ports -ErrorAction Stop | Select-Object FriendlyName,InstanceId,Status,Present) } catch {}; try { $result+=@(Get-CimInstance Win32_PnPEntity -Filter \"PNPClass='Ports'\" -ErrorAction Stop | Select-Object Name,PNPDeviceID,Status,Present,ConfigManagerErrorCode) } catch {}; try { $result+=@(Get-CimInstance Win32_SerialPort -ErrorAction Stop | Select-Object DeviceID,Name,PNPDeviceID,Status,ConfigManagerErrorCode) } catch {}; ConvertTo-Json -InputObject @($result) -Compress";
async function listPorts(){
 if(process.platform!=='win32')return [];
 const raw=await cmd('powershell.exe',['-NoProfile','-NonInteractive','-Command',PORT_SCRIPT],{timeout:15000});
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
  if(value.enabled&&!(await listPorts()).some(x=>x.port===value.port))throw Error('Prolific controller not found on '+value.port+'; check Windows Device Manager');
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
   if(!(await listPorts()).some(x=>x.port===config.port))throw Error('Prolific controller not found on '+config.port+'; check Windows Device Manager');
   try{await cmd('cmd.exe',commandArgs(config.port),{windowsVerbatimArguments:true});}catch(e){throw Error('Serial command failed on '+config.port+' ('+(e.killed?'timeout':String(e.code||'error'))+'); close other cash software and check the driver');}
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
