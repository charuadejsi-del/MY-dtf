'use strict';
// Relais des fichiers prêts : R2 (Cloudflare) n'est qu'un passage. Le PC de l'atelier télécharge chaque fichier
// dans son dossier « Commandes » (nom « MD125 … » reconnu par PrintExp), puis la page demande sa suppression de R2.
// R2 reste ainsi presque vide → offre gratuite. Rien n'est supprimé de R2 tant que le fichier n'est pas complet ici.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const {saveClientFile,saveOrderFile}=require('./client-files');

const READ_MAX=140*1024*1024;
class Relay {
  constructor(app, collector) {
    this.app = app; this.collector = collector;
    this.cfgFile = path.join(app.getPath('userData'), 'relay.json');
    this.last = null; this.lastErr = null; this.count = 0;
    this.load();
  }
  defaultFolder() {
    const d = 'D:\\';
    try { if (process.platform === 'win32' && fs.existsSync(d)) return path.join(d, 'MyDTF'); } catch (_) {}
    return path.join(this.app.getPath('documents'), 'MyDTF');
  }
  load() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(this.cfgFile, 'utf8')) || {}; } catch (_) {}
    this.cfg = { enabled: typeof c.enabled === 'boolean' ? c.enabled : null, folder: c.folder || this.defaultFolder(), keepDays: Number.isFinite(c.keepDays) ? c.keepDays : 30 };
  }
  rootFolder(){const f=this.cfg.folder;return path.basename(f).toLowerCase()==='commandes'&&path.basename(path.dirname(f)).toLowerCase()==='mydtf'?path.dirname(f):f;}
  save() { try { fs.writeFileSync(this.cfgFile, JSON.stringify(this.cfg, null, 2)); } catch (e) { this.lastErr = e.message; } }
  // Par défaut : activé sur le PC qui lit PrintExp (le PC de la machine), désactivé ailleurs.
  enabled() { return false; }
  set(patch) { this.cfg = { ...this.cfg, ...patch }; this.save(); }
  status() { return { enabled: this.enabled(), folder: this.rootFolder(), keepDays: this.cfg.keepDays, host: os.hostname(), count: this.count, last: this.last, lastErr: this.lastErr }; }
  inside(p) { try{const root=fs.realpathSync(this.rootFolder()),actual=fs.realpathSync(p),rel=path.relative(root,actual);return !!rel&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel);}catch(_){return false;} }
  verify(p,size){try{return this.inside(p)&&fs.statSync(p).isFile()&&fs.statSync(p).size===Number(size)&&Number(size)>0;}catch(_){return false;}}
  // Lecture d'un fichier client déjà rangé ici, pour en faire l'aperçu. Jamais hors du dossier, jamais un fichier modifié.
  read(p,size,max=READ_MAX){try{return Number(size)<=max&&this.verify(p,size)?fs.readFileSync(p):null;}catch(_){return null;}}
  safeName(n) { return String(n || 'fichier').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) || 'fichier'; }

  async download(url,name,client='',expected=0,manual=false,accessToken) {
    if(!manual)return {ok:false,error:'manual only'};
    const {net}=require('electron');
    const res=await saveClientFile({root:this.rootFolder(),client,name,url,expected,manual,accessToken,fetcher:(...args)=>net.fetch(...args)});
    if(res.ok){this.count++;this.last={name:path.basename(res.path),at:new Date().toISOString()};this.lastErr=null;}
    else this.lastErr=res.error;
    return res;
  }
  // Commande d'objet : tout le dossier (originaux, impression, maquette, détails), fichier par fichier.
  saveOrder(f={}){const {net}=require('electron');return saveOrderFile({root:this.rootFolder(),client:String(f.client||''),name:String(f.name||''),url:f.url?String(f.url):'',data:f.data instanceof Uint8Array?f.data:null,size:Number(f.size)||0,token:f.token?String(f.token):undefined,replace:f.replace===true,fetcher:(...args)=>net.fetch(...args)});}
  remove(p) {
    if (!p || !this.inside(p)) return false;
    try { if (fs.existsSync(p)) fs.unlinkSync(p); return true; } catch (_) { return false; }
  }
}

module.exports = { Relay };
