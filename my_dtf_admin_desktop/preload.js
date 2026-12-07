// Pont minimal et en lecture seule entre le collecteur PrintExp (processus principal) et la page My DTF.
// La page reçoit les relevés, les enregistre avec la session de l'utilisateur connecté, puis accuse réception.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mydtfCollector', {
  onReport: cb => { const h = (_e, d) => cb(d); ipcRenderer.on('collector:report', h); ipcRenderer.send('collector:ready'); return () => ipcRenderer.removeListener('collector:report', h); },
  ack: keys => ipcRenderer.send('collector:ack', Array.isArray(keys) ? keys.map(String).slice(0, 500) : []),
  status: () => ipcRenderer.invoke('collector:status'),
  probe: () => ipcRenderer.invoke('collector:probe'),          // rapport de diagnostic PrintExp
  openConfig: () => ipcRenderer.invoke('collector:config'),
  reload: () => ipcRenderer.invoke('collector:reload'),
  enable: () => ipcRenderer.invoke('collector:enable'),         // « تفعيل القراءة »
  version: () => ipcRenderer.invoke('collector:version'),
});
// Relais des fichiers prêts (R2 → dossier « Commandes » de ce PC).
contextBridge.exposeInMainWorld('mydtfRelay', {
  status: () => ipcRenderer.invoke('relay:status'),
  download: (url, name) => ipcRenderer.invoke('relay:download', String(url), String(name)),
  remove: p => ipcRenderer.invoke('relay:remove', String(p)),
  open: p => ipcRenderer.invoke('relay:open', p ? String(p) : ''),
});
// Bons de fin d'impression : liste des imprimantes et impression silencieuse sur la petite imprimante d'une machine.
contextBridge.exposeInMainWorld('mydtfSlips', {
  printers: () => ipcRenderer.invoke('slips:printers'),
  print: (html, device) => ipcRenderer.invoke('slips:print', String(html || '').slice(0, 2000000), String(device || '')),
});

// Bordereaux Yalidine uniquement : aucune modification du circuit des bons QR.
contextBridge.exposeInMainWorld('mydtfYalidine', {
  fetch: url => ipcRenderer.invoke('yalidine:fetch', String(url || '')),
  print: (pdf, boxes) => ipcRenderer.invoke('yalidine:print', String(pdf || ''), boxes),
  configure: () => ipcRenderer.invoke('yalidine:configure'),
});
