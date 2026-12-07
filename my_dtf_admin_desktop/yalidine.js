// Impression Yalidine : PDF vectoriel recadré, imprimante dédiée, fichiers temporaires supprimés.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { PDFDocument } = require('pdf-lib');
const MM = 72 / 25.4, MAX = 12 * 1024 * 1024;
function allowedUrl(value) {
  const u = new URL(value);
  if (u.origin !== 'https://yalidine.app' || u.pathname !== '/app/bordereau.php' || u.username || u.password || !u.searchParams.get('tracking') || !u.searchParams.get('token')) throw new Error('Lien Yalidine non autorisé');
  return u.href;
}
function placement(box) {
  const width = box.right-box.left, height = box.top-box.bottom;
  if (![width,height].every(Number.isFinite) || width < 20 || height < 20) throw new Error('Zone du bordereau invalide');
  const ratio = width/height;
  if (ratio < 0.25 || ratio > 1.05) throw new Error('Format inattendu : ouvrir le PDF original');
  const s = Math.min(94*MM/width,144*MM/height);
  return { width:width*s, height:height*s, x:(100*MM-width*s)/2, y:(150*MM-height*s)/2 };
}
async function cropPdf(bytes, boxes) {
  const src = await PDFDocument.load(bytes, { updateMetadata:false });
  const dst = await PDFDocument.create();
  if (!Array.isArray(boxes) || boxes.length < 1 || boxes.length > 50 || src.getPageCount() > 50) throw new Error('Nombre de pages invalide');
  let previous = -1;
  for (const b of boxes) {
    if (!b || !Number.isInteger(b.index) || b.index <= previous || b.index >= src.getPageCount()) throw new Error('Index de page invalide');
    previous = b.index;
    const p = src.getPage(b.index);
    if (p.getRotation().angle % 360 !== 0) throw new Error('Rotation PDF non prise en charge');
    const c = p.getCropBox();
    if (![b.left,b.right,b.top,b.bottom].every(Number.isFinite) || b.left<c.x-0.01 || b.bottom<c.y-0.01 || b.right>c.x+c.width+0.01 || b.top>c.y+c.height+0.01) throw new Error('Zone hors PDF');
    // Un A4 presque plein ne correspond pas au modèle de bordereau attendu.
    if (c.width > 500 && c.height > 700 && (b.right-b.left > c.width*0.82 || b.top-b.bottom > c.height*0.85)) throw new Error('Modèle A4 inattendu : vérifier le PDF original');
    const pos = placement(b);
    const embedded = await dst.embedPage(p,{left:b.left,right:b.right,bottom:b.bottom,top:b.top});
    dst.addPage([100*MM,150*MM]).drawPage(embedded,pos);
  }
  return dst.save();
}
function setupYalidine({app,ipcMain,dialog,getWindow,fromApp}) {
  const config = path.join(app.getPath('userData'),'yalidine-printer.json');
  const valid = e => fromApp(e) && e.sender === getWindow()?.webContents && e.senderFrame === e.sender.mainFrame;
  let busy = false;
  async function choose(force=false) {
    const win = getWindow();
    const printers = await win.webContents.getPrintersAsync();
    const list = printers.filter(p=>!/(microsoft print to pdf|onenote|xps|fax)/i.test(p.name));
    if (!list.length) throw new Error('Aucune imprimante physique détectée');
    if (!force) {
      try { const saved=JSON.parse(await fs.readFile(config,'utf8')); if(list.some(p=>p.name===saved.name))return saved.name; } catch (_) {}
    }
    // Boîte native Windows : sélection explicite, jamais l'imprimante par défaut automatiquement.
    const r = await dialog.showMessageBox(win,{type:'question',title:'Yalidine — 100 × 150 mm',message:'اختر طابعة البوردرو 10 × 15',detail:'Choisir la file thermique configurée en 100 × 150 mm (Gap). Ce choix sera mémorisé.',buttons:[...list.map(p=>p.name),'Annuler'],cancelId:list.length,defaultId:list.length,noLink:true});
    if (r.response>=list.length) return null;
    const name = list[r.response].name;
    await fs.writeFile(config,JSON.stringify({name}),'utf8');
    return name;
  }
  ipcMain.handle('yalidine:configure',async e=>{
    if(!valid(e))throw new Error('Accès refusé');
    if(busy)throw new Error('Impression en cours');
    busy=true;try{return !!(await choose(true));}finally{busy=false;}
  });
  ipcMain.handle('yalidine:fetch',async(e,url)=>{
    if(!valid(e))throw new Error('Accès refusé');
    let response;
    try { response=await fetch(allowedUrl(url),{redirect:'error',signal:AbortSignal.timeout(30000),headers:{Accept:'application/pdf'}}); }
    catch (_) { throw new Error('Impossible de télécharger le PDF Yalidine. Vérifier la connexion ou ouvrir PDF الأصلي.'); }
    if(!response.ok || !response.body)throw new Error('PDF Yalidine indisponible');
    const reader=response.body.getReader();const parts=[];let size=0;
    try { for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX)throw new Error('PDF trop volumineux');parts.push(Buffer.from(value));} }
    finally{await reader.cancel().catch(()=>{});}
    const buf=Buffer.concat(parts);
    if(buf.subarray(0,5).toString()!=='%PDF-')throw new Error('Yalidine n’a pas renvoyé un PDF');
    return buf.toString('base64');
  });
  ipcMain.handle('yalidine:print',async(e,encoded,boxes)=>{
    if(!valid(e))throw new Error('Accès refusé');
    if(busy)throw new Error('Impression Yalidine déjà en cours');
    busy=true;let dir;
    try {
      if(typeof encoded!=='string'||encoded.length>MAX*1.4)throw new Error('PDF trop volumineux');
      const buf=Buffer.from(encoded,'base64');
      if(buf.length>MAX||buf.subarray(0,5).toString()!=='%PDF-')throw new Error('PDF invalide');
      const final=await cropPdf(buf,boxes);
      const printer=await choose();if(!printer)return false;
      dir=await fs.mkdtemp(path.join(os.tmpdir(),'debieb-yalidine-'));
      const file=path.join(dir,'bordereau-100x150.pdf');
      await fs.writeFile(file,final);
      const {print}=require('pdf-to-printer');
      try {await print(file,{printer,scale:'noscale',orientation:'portrait',side:'simplex',copies:1,silent:true});}
      catch (_) {throw new Error('Échec de l’envoi à l’imprimante. Vérifier la file Windows et le format 100 × 150 mm.');}
      return true;
    }finally{if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});busy=false;}
  });
}
module.exports={setupYalidine,cropPdf,placement,allowedUrl};
