'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('pilot',Object.freeze({
 start:serial=>ipcRenderer.invoke('pilot:start',String(serial)),
 retrieve:(serial,day,confirm)=>ipcRenderer.invoke('pilot:retrieve',String(serial),String(day),confirm===true),
 names:(serial,day,confirm)=>ipcRenderer.invoke('pilot:names',String(serial),String(day),confirm===true),
 stop:()=>ipcRenderer.invoke('pilot:stop'),
 status:()=>ipcRenderer.invoke('pilot:status'),
 employees:serial=>ipcRenderer.invoke('pilot:employees',String(serial)),
 seedEmployees:(serial,raw)=>ipcRenderer.invoke('pilot:employee-seed',String(serial),String(raw)),
 saveEmployee:(serial,pin,name)=>ipcRenderer.invoke('pilot:employee-save',String(serial),String(pin),String(name)),
 review:day=>ipcRenderer.invoke('pilot:review',String(day))
}));
contextBridge.exposeInMainWorld('chronos',Object.freeze({
 status:()=>ipcRenderer.invoke('chronos:status'),
 enroll:(email,password,label)=>ipcRenderer.invoke('chronos:enroll',String(email),String(password),String(label)),
 syncNow:()=>ipcRenderer.invoke('chronos:sync-now'),
 quit:()=>ipcRenderer.invoke('chronos:quit')
}));
