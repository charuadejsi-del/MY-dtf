'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('pilot',Object.freeze({
 start:serial=>ipcRenderer.invoke('pilot:start',String(serial)),
 stop:()=>ipcRenderer.invoke('pilot:stop'),
 status:()=>ipcRenderer.invoke('pilot:status'),
 review:day=>ipcRenderer.invoke('pilot:review',String(day))
}));
