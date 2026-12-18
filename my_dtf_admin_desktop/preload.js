// Pont minimal et en lecture seule entre le collecteur PrintExp (processus principal) et la page My DTF.
// La page reçoit les relevés, les enregistre avec la session de l'utilisateur connecté, puis accuse réception.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mydtfCollector', {
  onReport: cb => { const h = (_e, d) => cb(d); ipcRenderer.on('collector:report', h); ipcRenderer.send('collector:ready'); return () => ipcRenderer.removeListener('collector:report', h); },
  ack: keys => ipcRenderer.send('collector:ack', Array.isArray(keys) ? keys.map(String).slice(0, 500) : []),
  status: () => ipcRenderer.invoke('collector:status'),
  stationCanSave:()=>ipcRenderer.invoke('station:canSave'),
  stationLoad:()=>ipcRenderer.invoke('station:load'),
  stationSave:value=>ipcRenderer.invoke('station:save',value),
  probe: () => ipcRenderer.invoke('collector:probe'),          // rapport de diagnostic PrintExp
  openConfig: () => ipcRenderer.invoke('collector:config'),
  reload: () => ipcRenderer.invoke('collector:reload'),
  enable: () => ipcRenderer.invoke('collector:enable'),         // « تفعيل القراءة »
  version: () => ipcRenderer.invoke('collector:version'),
});
// Relais des fichiers prêts (R2 → dossier « Commandes » de ce PC).
contextBridge.exposeInMainWorld('mydtfUpdate', {
  state: () => ipcRenderer.invoke('update:state'),
  install: (force = false) => ipcRenderer.invoke('update:install', force === true),
  check: () => ipcRenderer.invoke('update:check'),
  onState: cb => { const h = (_e, d) => cb(d); ipcRenderer.on('update:state', h); return () => ipcRenderer.removeListener('update:state', h); },
});
contextBridge.exposeInMainWorld('mydtfRelay', {
  manualVersion: () => 3,
  status: () => ipcRenderer.invoke('relay:status'),
  download: (url,name,client='',size=0) => ipcRenderer.invoke('relay:download',String(url),String(name),String(client),Number(size)||0),
  downloadOrder: (url,name,client,size=0) => ipcRenderer.invoke('relay:downloadOrder',String(url),String(name),String(client),Number(size)||0),
  downloadOrderAuthorized: (url,name,client,size,token) => ipcRenderer.invoke('relay:downloadOrderAuthorized',String(url),String(name),String(client),Number(size)||0,String(token)),
  verify: (p,size) => ipcRenderer.invoke('relay:verify',String(p),Number(size)),
  remove: p => ipcRenderer.invoke('relay:remove', String(p)),
  open: p => ipcRenderer.invoke('relay:open', p ? String(p) : ''),
});
// Bons de fin d'impression : liste des imprimantes et impression silencieuse sur la petite imprimante d'une machine.
contextBridge.exposeInMainWorld('mydtfSlips', {
  printers: () => ipcRenderer.invoke('slips:printers'),
  chromeLabel: pages => ipcRenderer.invoke('slips:chromeLabel',pages),
  chromeOriginal: url => ipcRenderer.invoke('slips:chromeOriginal',String(url)),
  fetchCarrierPdf: url => ipcRenderer.invoke('slips:fetchCarrierPdf',String(url)),
  printLabel: (html,device) => ipcRenderer.invoke('slips:printLabel',String(html||''),String(device||'')),
  print: (html, device) => ipcRenderer.invoke('slips:print', String(html || '').slice(0, 2000000), String(device || '')),
});

contextBridge.exposeInMainWorld('mydtfDrawer', {
 status:()=>ipcRenderer.invoke('drawer:status'),
 ports:()=>ipcRenderer.invoke('drawer:ports'),
 configure:(auth,value)=>ipcRenderer.invoke('drawer:configure',auth,value),
 open:(auth,event)=>ipcRenderer.invoke('drawer:open',auth,event),
});

contextBridge.exposeInMainWorld('mydtfAttendance',{
 start:(auth,serial,passphrase)=>ipcRenderer.invoke('attendance:start',auth,serial,passphrase),
 status:auth=>ipcRenderer.invoke('attendance:status',auth),
 review:(auth,day)=>ipcRenderer.invoke('attendance:review',auth,day),
 stop:auth=>ipcRenderer.invoke('attendance:stop',auth),
});
