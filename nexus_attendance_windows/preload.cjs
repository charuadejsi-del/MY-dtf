'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('pilot',Object.freeze({
 start:serial=>ipcRenderer.invoke('pilot:start',String(serial)),
 retrieve:(serial,day,confirm)=>ipcRenderer.invoke('pilot:retrieve',String(serial),String(day),confirm===true),
 names:(serial,day,confirm)=>ipcRenderer.invoke('pilot:names',String(serial),String(day),confirm===true),
 stop:()=>ipcRenderer.invoke('pilot:stop'),
 status:()=>ipcRenderer.invoke('pilot:status'),
 review:day=>ipcRenderer.invoke('pilot:review',String(day))
}));
