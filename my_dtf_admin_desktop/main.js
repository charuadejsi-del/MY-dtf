// My DTF — programme Windows de la ورشة : une seule application pour toute l'équipe
// (administrateur, gérant, designers, imprimeurs). Elle charge le site de l'équipe : toujours identique
// au site et à jour sans réinstallation. En plus : téléchargements directs, PDF imprimables,
// notifications Windows, icône près de l'horloge, démarrage avec Windows, mise à jour automatique.
const { app, BrowserWindow, Menu, Tray, shell, nativeImage, session, Notification, dialog, globalShortcut, screen, ipcMain, protocol, safeStorage, nativeTheme } = require('electron');
const { Collector } = require('./collector');
const { Relay } = require('./relay');
const {setupChromeLabels}=require('./chrome-label');
const {setupDrawer}=require('./smart-drawer');
const {safeExternalUrl}=require('./external-url');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

// Nom affiché « debieb Graphic » (06/12/2026), mais on garde le dossier de réglages de « My DTF 1 » :
// connexion, réglages PrintExp/PrinterManager, liaison des machines et relais des fichiers restent intacts.
// (Doit précéder le verrou d'instance unique, qui dépend de ce dossier.)
try { app.setPath('userData', path.join(app.getPath('appData'), 'My DTF 1')); } catch (_) {}
const PKG = require('./package.json');
// Adresse du site de l'installation : package.json → "mydtf"."appUrl".
const REMOTE = (PKG.mydtf || {}).appUrl || 'https://mydtf-admin.pages.dev/';
// Le site de l'équipe est livré DANS le programme (dossier site/, servi en app://mydtf/) : il s'ouvre même
// quand le fournisseur d'accès bloque ou ralentit *.pages.dev. Seules les données passent par Internet (Supabase).
// Sans dossier site/ (développement), on charge le site en ligne comme avant.
const SITE = path.join(__dirname, 'site');
const LOCAL = fs.existsSync(path.join(SITE, 'index.html'));
const URL = LOCAL ? 'app://mydtf/' : REMOTE;
const ORIGINS = ['app://mydtf', new globalThis.URL(REMOTE).origin];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
if (LOCAL) protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
function serveSite() {
  protocol.handle('app', async req => {
    try {
      const u = new globalThis.URL(req.url);
      let f = path.normalize(path.join(SITE, decodeURIComponent(u.pathname)));
      if (f !== SITE && !f.startsWith(SITE + path.sep)) return new Response('', { status: 403 });
      let st = null; try { st = fs.statSync(f); } catch (_) {}
      if (!st || st.isDirectory()) f = path.join(SITE, 'index.html');     // routes de l'application → index.html
      const body = await fs.promises.readFile(f);
      return new Response(body, { headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' } });
    } catch (e) { return new Response('', { status: 404 }); }
  });
}
// Barre de titre Windows sombre, comme le programme.
try { nativeTheme.themeSource = 'dark'; } catch (_) {}
const NAME = PKG.productName || 'debieb Graphic';
const ICON = path.join(__dirname, 'build', 'icon.png');
const STATE = () => path.join(app.getPath('userData'), 'window.json');
const DL_DIR = () => path.join(app.getPath('downloads'), 'MyDTF');
let win, tray, quitting = false, updateReady = false, collector = null, relay = null, chronos = null;

if (!app.requestSingleInstanceLock()) app.quit();
// Écran noir sur certains PC (pilote graphique) : après un plantage du rendu graphique, le programme
// passe de lui-même en affichage logiciel (fichier « nogpu ») et redémarre.
const NOGPU = () => path.join(app.getPath('userData'), 'nogpu');
try { if (fs.existsSync(NOGPU())) app.disableHardwareAcceleration(); } catch (_) {}
function fallbackToSoftware() {
  try { if (fs.existsSync(NOGPU())) return false; fs.writeFileSync(NOGPU(), new Date().toISOString()); } catch (_) { return false; }
  app.relaunch(); app.exit(0); return true;
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
app.setAppUserModelId('com.mydtf.desktop');

function loadState() { try { return JSON.parse(fs.readFileSync(STATE(), 'utf8')); } catch (_) { return { width: 1360, height: 860 }; } }
function saveState() { try { if (win && !win.isMinimized()) fs.writeFileSync(STATE(), JSON.stringify({ ...win.getBounds(), max: win.isMaximized(), zoom: win.webContents.getZoomFactor() })); } catch (_) {} }
const inApp = url => ORIGINS.some(o => url === o || url.startsWith(o + '/'));
function openExternalLink(raw) {
  const target=safeExternalUrl(raw);
  if(target) void shell.openExternal(target).catch(()=>{});
}
function notify(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON, silent: false });
  if (onClick) n.on('click', onClick);
  n.show();
}

// Fenêtre d'aperçu pour les PDF (étiquettes de livraison, factures) : impression directe avec Ctrl+P.
function openPreview(url) {
  const w = new BrowserWindow({ width: 900, height: 1000, title: NAME, icon: ICON, autoHideMenuBar: true, backgroundColor: '#0B120E',
    webPreferences: { contextIsolation: true, sandbox: true, plugins: true } });
  w.loadURL(url);
  w.webContents.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.control && i.key.toLowerCase() === 'p') w.webContents.print(); });
}

function create() {
  const st = loadState();
  // Première ouverture : fenêtre adaptée à l'écran (portables 1366×768 inclus) et position valide même si un écran a été débranché.
  const wa = screen.getPrimaryDisplay().workAreaSize;
  const onScreen = st.x != null && screen.getAllDisplays().some(d => { const b = d.workArea; return st.x >= b.x - 50 && st.y >= b.y - 50 && st.x < b.x + b.width - 100 && st.y < b.y + b.height - 100; });
  if (!onScreen) { delete st.x; delete st.y; }
  win = new BrowserWindow({
    x: st.x, y: st.y, width: Math.min(st.width || 1360, wa.width), height: Math.min(st.height || 860, wa.height),
    minWidth: Math.min(900, wa.width), minHeight: Math.min(600, wa.height), show: false,
    backgroundColor: '#0B120E', title: NAME, icon: ICON, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, plugins: true, preload: path.join(__dirname, 'preload.js') },
  });
  if (st.max) win.maximize();
  Menu.setApplicationMenu(null);
  win.loadURL(URL);
  const resumeData = () => {
    if (!win || win.isDestroyed() || !inApp(win.webContents.getURL())) return;
    // Refresh data, not the page: keep open forms and uploads intact.
    win.webContents.executeJavaScript("window.dispatchEvent(new Event('mydtfresume'))", true).catch(() => {});
  };
  win.on('focus', resumeData);
  win.on('restore', resumeData);
  win.on('show', resumeData);
  watchBlank();
  // Zoom : celui choisi par l'utilisateur, sinon 90 % sur les petits écrans pour voir tout le tableau de bord.
  win.once('ready-to-show', () => { win.show(); win.webContents.setZoomFactor(st.zoom || (wa.width < 1440 ? 0.9 : 1)); });
  // Ctrl + molette : zoom (comme dans un navigateur)
  win.webContents.on('zoom-changed', (_e, dir) => { const z = win.webContents.getZoomFactor(); win.webContents.setZoomFactor(dir === 'in' ? Math.min(2, z + 0.1) : Math.max(0.6, z - 0.1)); });
  win.on('page-title-updated', e => { e.preventDefault(); win.setTitle(NAME); });

  // Page qui plante ou reste vide (écran noir) : on recharge, puis on passe en affichage logiciel si besoin.
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit') return; if (++crashes >= 2 && fallbackToSoftware()) return; setTimeout(() => !win.isDestroyed() && win.loadURL(URL), 1500); });
  win.on('unresponsive', () => { if (!win.isDestroyed()) win.webContents.reload(); });
  // Pas d'internet : page d'attente qui réessaie toute seule.
  win.webContents.on('did-fail-load', (_e, code, _d, _url, isMain) => {
    if (isMain && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'), { query: { u: URL } });
  });
  // Fenêtres ouvertes par le site : PDF / fichiers générés (blob:) → aperçu imprimable ; liens externes → navigateur.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('blob:') || url.startsWith('data:')) { openPreview(url); return { action: 'deny' }; }
    if (!inApp(url)) openExternalLink(url);
    else win.loadURL(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!inApp(url)) { e.preventDefault(); openExternalLink(url); } });

  // Raccourcis : F5 actualiser, F11 plein écran (mode écran de l'atelier), Ctrl +/−/0 zoom, Ctrl+P imprimer.
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key.toLowerCase();
    if (k === 'f5') { win.webContents.reload(); e.preventDefault(); }
    else if (k === 'f11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (i.control && (k === '=' || k === '+')) { win.webContents.setZoomFactor(Math.min(2, win.webContents.getZoomFactor() + 0.1)); e.preventDefault(); }
    else if (i.control && k === '-') { win.webContents.setZoomFactor(Math.max(0.6, win.webContents.getZoomFactor() - 0.1)); e.preventDefault(); }
    else if (i.control && k === '0') { win.webContents.setZoomFactor(1); e.preventDefault(); }
    else if (i.control && k === 'p') { win.webContents.print(); e.preventDefault(); }
  });
  win.on('close', e => { saveState(); if (!quitting) { e.preventDefault(); win.hide(); } });
}

// Téléchargements (fichiers des designers, exports CSV, étiquettes) : directement dans Téléchargements\MyDTF.
function setupDownloads() {
  session.defaultSession.on('will-download', (_e, item) => {
    try { fs.mkdirSync(DL_DIR(), { recursive: true }); } catch (_) {}
    const base = item.getFilename() || 'fichier';
    let target = path.join(DL_DIR(), base), n = 1;
    while (fs.existsSync(target)) { const p = path.parse(base); target = path.join(DL_DIR(), `${p.name} (${n++})${p.ext}`); }
    item.setSavePath(target);
    item.once('done', (_ev, state) => {
      if (state === 'completed') notify('تمّ التنزيل', path.basename(target), () => shell.showItemInFolder(target));
      else if (state !== 'cancelled') notify('فشل التنزيل', base);
    });
  });
}

// ---------- Impression silencieuse d'un bon (HTML autonome, sans script) ----------
function printSilent(html, deviceName, label100=false) {
  return new Promise(resolve => {
    const w = new BrowserWindow({ show: false, width: 400, height: 800, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } });
    const done = r => { try { if (!w.isDestroyed()) w.close(); } catch (_) {} resolve(r); };
    const t = setTimeout(() => done('timeout'), 30000);
    w.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        w.webContents.print({ silent: true, printBackground: true, deviceName: deviceName || undefined, margins: { marginType: 'none' }, ...(label100 ? {pageSize:{width:100000,height:150000},landscape:false,copies:1} : {}) },
          (ok, reason) => { clearTimeout(t); done(ok ? true : String(reason || 'failed')); });
      }, 300);
    });
    w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(err => { clearTimeout(t); done(String(err?.message || err)); });
  });
}

// ---------- PrintExp : collecteur en lecture seule (voir collector/) ----------
// Seule la page de l'équipe (même origine) reçoit les relevés ; elle les enregistre avec la session connectée.
// Vérifie 10 s après chaque chargement que la page affiche bien quelque chose ; sinon recharge (3 fois max),
// puis bascule en affichage logiciel. La fenêtre est montrée même si « ready-to-show » ne vient jamais.
let crashes = 0, blankTries = 0;
function watchBlank() {
  setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.show(); }, 8000);
  win.webContents.on('did-finish-load', () => {
    const at = win.webContents.getURL();
    if (!inApp(at)) return;
    setTimeout(async () => {
      if (win.isDestroyed() || win.webContents.getURL() !== at) return;
      let ok = false;
      try { ok = await win.webContents.executeJavaScript("(document.body && (document.body.innerText || '').trim().length > 0 && document.body.querySelectorAll('*').length > 5) || false", true); } catch (_) {}
      if (ok) { blankTries = 0; return; }
      if (++blankTries <= 3) win.loadURL(URL);
      else if (!fallbackToSoftware()) blankTries = 0;
    }, 10000);
  });
}

function setupCollector() {
  collector = new Collector(app, data => { if (win && !win.isDestroyed() && inApp(win.webContents.getURL())) win.webContents.send('collector:report', data); });
  const fromApp = e => e.senderFrame && inApp(e.senderFrame.url);
  setupChromeLabels({app,ipcMain,BrowserWindow,getWindow:()=>win,fromApp});
  ipcMain.on('collector:ready', e => { if (fromApp(e)) collector.push(); });
  ipcMain.on('collector:ack', (e, keys) => { if (fromApp(e)) collector.ack(keys); });
  ipcMain.handle('collector:status', e => (fromApp(e) ? collector.status() : null));
  const stationPath=()=>path.join(app.getPath('userData'),'station-pair.dpapi');
  const stationSender=e=>fromApp(e)&&e.sender===win?.webContents&&e.senderFrame===e.sender.mainFrame;
  setupDrawer({app,ipcMain,allowed:stationSender});
  ipcMain.handle('station:canSave',e=>stationSender(e)&&safeStorage.isEncryptionAvailable());
  ipcMain.handle('station:load',e=>{
    if(!stationSender(e)||!safeStorage.isEncryptionAvailable())return null;
    try{return JSON.parse(safeStorage.decryptString(fs.readFileSync(stationPath())));}catch(_){return null;}
  });
  ipcMain.handle('station:save',(e,value)=>{
    if(!stationSender(e)||!safeStorage.isEncryptionAvailable())throw Error('Station storage unavailable');
    if(!value||typeof value.key!=='string'||value.key.length>128||!/^([0-9a-f]{64})$/.test(value.token)||!/^([0-9a-f-]{36})$/i.test(value.machine))throw Error('Invalid station binding');
    const st=collector.status();if(!st.configured||st.printer?.key!==value.key)throw Error('Reader identity mismatch');
    const tmp=stationPath()+'.tmp';fs.writeFileSync(tmp,safeStorage.encryptString(JSON.stringify({key:value.key,token:value.token,machine:value.machine})));fs.renameSync(tmp,stationPath());return true;
  });
  ipcMain.handle('collector:probe', e => (fromApp(e) ? runProbe() : null));
  ipcMain.handle('collector:config', e => (fromApp(e) ? shell.openPath(collector.cfgFile) : null));
  ipcMain.handle('collector:reload', e => { if (fromApp(e)) collector.restart(); return fromApp(e) ? collector.status() : null; });
  ipcMain.handle('collector:version', e => (fromApp(e) ? app.getVersion() : null));
  ipcMain.handle('update:state', e => (fromApp(e) ? updateInfo : null));
  ipcMain.handle('update:install', (e, force) => (fromApp(e) ? installNow(force === true) : { ok: false, reason: 'denied' }));
  ipcMain.handle('update:check', e => { if (!fromApp(e)) return null; checkUpdates(false); return updateInfo; });
  ipcMain.handle('collector:enable', e => (fromApp(e) ? collector.enable() : null));
  // Bons de fin d'impression (voir lib/slips.js du site) : impression sans fenêtre sur l'imprimante choisie.
  ipcMain.handle('slips:printers', async e => {
    if (!fromApp(e)) return [];
    try { return (await e.sender.getPrintersAsync()).map(p => ({ name: p.name, isDefault: !!p.isDefault })); } catch (_) { return []; }
  });
  ipcMain.handle('slips:print', (e, html, device) => (fromApp(e) ? printSilent(String(html || ''), String(device || '')) : false));
  ipcMain.handle('slips:printLabel', async (e, html, device) => {
    if (!fromApp(e) || !device || typeof html !== 'string' || html.length > 12000000) return false;
    if (!(await e.sender.getPrintersAsync()).some(p=>p.name===device)) return 'printer not found';
    return printSilent(html, String(device), true);
  });
  ipcMain.handle('slips:fetchCarrierPdf', async(e,value)=>{
    if(!fromApp(e)||e.sender!==win?.webContents||e.senderFrame!==e.sender.mainFrame)throw Error('Accès refusé');
    const u=new globalThis.URL(value);
    if(u.origin!=='https://yalidine.app'||u.pathname!=='/app/bordereau.php'||u.username||u.password||!u.searchParams.get('tracking')||!u.searchParams.get('token'))throw Error('Lien Yalidine non autorisé');
    const r=await fetch(u.href,{redirect:'error',signal:AbortSignal.timeout(30000),headers:{Accept:'application/pdf'}});
    if(!r.ok||!r.body)throw Error('PDF indisponible');const reader=r.body.getReader(),chunks=[];let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>12*1024*1024)throw Error('PDF trop grand');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
    const buf=Buffer.concat(chunks);if(buf.subarray(0,5).toString()!=='%PDF-')throw Error('Le transporteur ne renvoie pas de PDF');return buf.toString('base64');
  });
  collector.start();
  collector.watch();
  // PC d'une machine : la page qui envoie les relevés ne ralentit jamais, même fenêtre réduite ou cachée.
  // Les autres PC gardent l'économie normale (moins de requêtes quand la fenêtre est cachée).
  let awake = null;
  const keepAwake = () => { if (!win || win.isDestroyed()) return; const on = !!collector.status().configured; if (on !== awake) { awake = on; win.webContents.setBackgroundThrottling(!on); } };
  keepAwake(); setInterval(keepAwake, 20000);
  // Fichiers prêts des clients : téléchargés ici puis supprimés de R2 par la page (offre gratuite).
  relay = new Relay(app, collector);
  ipcMain.handle('relay:status', e => (fromApp(e) ? relay.status() : null));
  ipcMain.handle('relay:download', (e,url,name,client,size) => (fromApp(e) ? track(relay.download(String(url||''),String(name||''),String(client||''),Number(size)||0)) : null));
  ipcMain.handle('relay:downloadOrder', async(e,url,name,client,size)=>{if(!fromApp(e)||!String(client||'').trim())return null;const res=await track(relay.download(String(url||''),String(name||''),String(client),Number(size)||0,true));if(res?.ok)notify('تمّ التنزيل',path.basename(res.path),()=>shell.showItemInFolder(res.path));return res;});
  ipcMain.handle('relay:downloadOrderAuthorized',async(e,url,name,client,size,token)=>{if(!fromApp(e)||!String(client||'').trim()||typeof token!=='string'||!token)return {ok:false,error:'authorization'};const res=await track(relay.download(String(url||''),String(name||''),String(client),Number(size)||0,true,token));if(res?.ok)notify('تمّ التنزيل',path.basename(res.path),()=>shell.showItemInFolder(res.path));return res;});
  ipcMain.handle('relay:saveOrder',(e,f)=>fromApp(e)&&f&&typeof f==='object'?track(relay.saveOrder(f)):{ok:false,error:'denied'});
  ipcMain.handle('relay:verify',(e,p,size)=>fromApp(e)&&relay.verify(String(p||''),Number(size)));
  ipcMain.handle('relay:read',(e,p,size)=>fromApp(e)?relay.read(String(p||''),Number(size)):null);
  ipcMain.handle('relay:remove', (e, p) => (fromApp(e) ? relay.remove(String(p || '')) : false));
  ipcMain.handle('relay:open', async (e, p) => { if (!fromApp(e)) return false; const t = String(p || ''); if(t){if(!relay.inside(t)||!fs.existsSync(t))return false;shell.showItemInFolder(t);}else{fs.mkdirSync(relay.rootFolder(),{recursive:true});await shell.openPath(relay.rootFolder());}return true; });
}
async function chooseRelayFolder() {
  const r = await dialog.showOpenDialog(win, { title: 'مجلد ملفات الزبائن', defaultPath: relay.cfg.folder, properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled && r.filePaths[0]) { relay.set({ folder: r.filePaths[0] }); refreshTray(); }
}
function relayMenu() {
  const s = relay?.status(); if (!s) return [];
  const days = [7, 15, 30, 60, 90, 0];
  return [{ label: 'ملفات الزبائن (R2 ← هذا الكمبيوتر)', submenu: [
    { label: s.enabled ? `يستقبل · ${s.count} ملف منذ التشغيل` : 'متوقف على هذا الكمبيوتر', enabled: false },
    ...(s.lastErr ? [{ label: 'خطأ: ' + s.lastErr.slice(0, 60), enabled: false }] : []),
    { label: 'استقبال الملفات على هذا الكمبيوتر', type: 'checkbox', checked: s.enabled, click: i => { relay.set({ enabled: i.checked }); refreshTray(); } },
    { label: 'فتح المجلد', click: () => { fs.mkdirSync(relay.cfg.folder, { recursive: true }); shell.openPath(relay.cfg.folder); } },
    { label: 'تغيير المجلد… (' + s.folder + ')', click: chooseRelayFolder },
    { label: 'مدة الحفظ بعد التسليم', submenu: days.map(d => ({ label: d ? `${d} يوماً` : 'لا تحذف أبداً', type: 'radio', checked: s.keepDays === d, click: () => { relay.set({ keepDays: d }); refreshTray(); } })) },
  ] }];
}
function printexpLabel() {
  const s = collector?.status(); if (!s) return '—';
  if (!s.configured) return s.cfgErr || 'غير مُعدّ بعد (source = off)';
  return `${s.source} · ${s.stale ? 'لا توجد قراءة حديثة' : 'يقرأ'}${s.pending ? ` · ${s.pending} بانتظار الإرسال` : ''}`;
}
// Rapport de diagnostic (version de PrintExp, journaux, arbre de la fenêtre) dans Téléchargements\MyDTF.
function runProbe() {
  return new Promise(resolve => {
  const out = path.join(DL_DIR(), 'PrintExp-diagnostic-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'));
  fs.mkdirSync(out, { recursive: true });
  notify('أداة الفحص', 'جارٍ إنشاء التقرير… اترك PrintExp مفتوحاً');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', collector.script, '-Report', out],
    { windowsHide: true, timeout: 180000, maxBuffer: 4 << 20 }, err => {
      if (err) notify('تعذّر إنشاء التقرير', String(err.message || err).slice(0, 200));
      else notify('التقرير جاهز', 'أرسل محتوى هذا المجلد', () => shell.openPath(out));
      shell.openPath(out);
      resolve({ ok: !err, folder: out, error: err ? String(err.message || err).slice(0, 300) : null });
    });
  });
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  const auto = () => app.getLoginItemSettings().openAtLogin;
  const menu = () => Menu.buildFromTemplate([
    { label: `فتح ${NAME}`, click: () => { win.show(); win.focus(); } },
    { label: 'تحديث الصفحة', click: () => win.loadURL(URL) },
    { label: 'مجلد التنزيلات', click: () => { fs.mkdirSync(DL_DIR(), { recursive: true }); shell.openPath(DL_DIR()); } },
    { label: 'PrintExp (قراءة فقط)', submenu: [
      { label: printexpLabel(), enabled: false },
      { label: 'PC: '+require('os').hostname(), enabled: false },
      { label: 'أداة الفحص — إنشاء تقرير لإرساله', click: runProbe },
      { label: 'فتح ملف الإعداد printexp.json', click: () => shell.openPath(collector.cfgFile) },
      { label: 'إعادة تحميل الإعداد', click: () => { collector.restart(); tray.setContextMenu(menu()); } },
    ] },
    { type: 'separator' },
    ...relayMenu(),
    { label: 'التشغيل مع ويندوز', type: 'checkbox', checked: auto(), click: i => { app.setLoginItemSettings({ openAtLogin: i.checked }); tray.setContextMenu(menu()); } },
    { label: updateReady ? 'تثبيت التحديث الآن' : 'البحث عن تحديث', click: () => (updateReady ? installUpdate() : checkUpdates(true)) },
    { type: 'separator' },
    { label: `الإصدار ${app.getVersion()}`, enabled: false },
    { label: 'إغلاق نهائي', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setToolTip(NAME);
  tray.setContextMenu(menu());
  tray.on('click', () => { win.isVisible() ? win.focus() : win.show(); });
  return menu;
}

// ---------- Mise à jour automatique du programme (publication GitHub « my-dtf-desktop-latest ») ----------
let updater = null, refreshTray = () => {};
// Transferts de fichiers en cours : jamais d'installation pendant un téléchargement.
let transfers = 0;
function track(p) { transfers++; return Promise.resolve(p).finally(() => { transfers = Math.max(0, transfers - 1); }); }
// 10/12/2026 : les PC restent ouverts (fermeture = icône près de l'horloge), donc « installer à la fermeture »
// ne se produisait jamais : des postes tournaient encore en 1.1.59 / 1.1.74 / 1.1.86 et surchargeaient Supabase.
// Désormais la mise à jour téléchargée s'installe seule au premier moment sûr :
// aucune impression ouverte, aucun transfert, et fenêtre cachée ou inactive depuis 10 min.
let downloadedAt = 0, lastFocus = Date.now();
function printOpen() {
  try { const st = collector?.tracker?.state?.(); if (st && st.runs && Object.keys(st.runs).length) return true; } catch (_) {}
  try { if (collector?.store?.px?.cur) return true; } catch (_) {}
  return false;
}
function safeToInstall() {
  if (!updateReady || quitting || transfers > 0 || printOpen()) return false;
  if (Date.now() - downloadedAt < 10 * 60 * 1000) return false;
  const idle = !win || win.isDestroyed() || !win.isVisible() || (!win.isFocused() && Date.now() - lastFocus > 10 * 60 * 1000);
  return idle;
}
setInterval(() => { try { if (win && !win.isDestroyed() && win.isFocused()) lastFocus = Date.now(); if (safeToInstall()) { quitting = true; try { collector?.save?.(); } catch (_) {} updater?.quitAndInstall(true, true); } } catch (_) {} }, 60 * 1000);
function installUpdate() { quitting = true; try { saveState(); collector?.save?.(); } catch (_) {} updater?.quitAndInstall(true, true); }
// Bouton « تحديث » dans la fenêtre : état envoyé au site, installation en un clic.
let updateInfo = { state: 'idle', version: '', percent: 0, current: app.getVersion() };
function pushUpdate(patch) {
  updateInfo = { ...updateInfo, ...patch, current: app.getVersion() };
  try { if (win && !win.isDestroyed() && inApp(win.webContents.getURL())) win.webContents.send('update:state', updateInfo); } catch (_) {}
}
function installNow(force) {
  if (!updateReady || !updater) return { ok: false, reason: 'not_ready' };
  if (transfers > 0) return { ok: false, reason: 'transfer' };
  if (printOpen() && !force) return { ok: false, reason: 'printing' };
  setTimeout(installUpdate, 300);
  return { ok: true };
}
function checkUpdates(manual = false) {
  if (!updater) { if (manual) dialog.showMessageBox(win, { message: 'التحديث التلقائي غير متاح في هذه النسخة.' }); return; }
  updater.checkForUpdates().then(r => {
    if (manual && (!r || !r.updateInfo || r.updateInfo.version === app.getVersion())) dialog.showMessageBox(win, { message: `لديك آخر إصدار (${app.getVersion()}).` });
  }).catch(e => { if (manual) dialog.showMessageBox(win, { type: 'warning', message: 'تعذّر البحث عن تحديث', detail: String(e?.message || e) }); });
}
function setupUpdates() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch (_) { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-available', info => pushUpdate({ state: 'downloading', version: info?.version || '', percent: 0 }));
  updater.on('download-progress', p => pushUpdate({ state: 'downloading', percent: Math.max(0, Math.min(100, Math.round(p?.percent || 0))) }));
  updater.on('update-downloaded', info => {
    updateReady = true; downloadedAt = Date.now(); refreshTray();
    pushUpdate({ state: 'ready', version: info?.version || updateInfo.version, percent: 100 });
    try { tray?.setToolTip(`debieb Graphic — تحديث ${info?.version || ''} جاهز للتثبيت`); } catch (_) {}
    notify('تحديث جديد جاهز', `الإصدار ${info.version} — يُثبَّت عند إغلاق البرنامج، أو اضغط للتثبيت الآن`, () => installUpdate());
  });
  updater.on('error', () => {});
  checkUpdates();
  setInterval(() => checkUpdates(), 2 * 3600 * 1000);
}


// NEXUS CHRONOS LIVE — collecteur ZKTeco intégré (désactivé par défaut, activé depuis les paramètres).
// Isolé : une erreur ici n'arrête ni PrintExp ni le programme. Les secrets ne quittent jamais ce processus.
function setupChronos() {
  const { createChronosLive } = require('./chronos/live');
  chronos = createChronosLive({ app, safeStorage, notify: (t, b) => notify(t, b) });
  void chronos.init().catch(e => console.error('chronos', e?.message || e));
  const ok = e => e.sender === win?.webContents && e.senderFrame === e.sender.mainFrame && inApp(e.senderFrame.url);
  const guard = fn => async (e, ...a) => { if (!ok(e)) throw Error('denied'); return fn(...a); };
  const str = v => (typeof v === 'string' ? v : '');
  ipcMain.handle('chronos:status', guard(() => chronos.status()));
  ipcMain.handle('chronos:logs', guard(() => chronos.logs()));
  ipcMain.handle('chronos:testConfig', guard(() => chronos.testConfig()));
  ipcMain.handle('chronos:testConnection', guard(() => chronos.testConnection()));
  ipcMain.handle('chronos:pilotInspect', guard(() => chronos.pilotInspect()));
  ipcMain.handle('chronos:setConfig', guard((t, c) => chronos.setConfig(str(t), c && typeof c === 'object' ? c : {})));
  ipcMain.handle('chronos:setEnabled', guard((t, on) => chronos.setEnabled(str(t), on === true)));
  ipcMain.handle('chronos:restart', guard(t => chronos.restart(str(t))));
  ipcMain.handle('chronos:syncNow', guard(t => chronos.syncNow(str(t))));
  ipcMain.handle('chronos:recoverAttendance', guard((t, days) => chronos.recoverAttendance(str(t), days)));
  ipcMain.handle('chronos:enroll', guard((t, label) => chronos.enroll(str(t), str(label).slice(0, 60))));
  ipcMain.handle('chronos:pilotImport', guard(t => chronos.pilotImport(str(t))));
  ipcMain.handle('chronos:pilotStop', guard((t, c) => chronos.pilotStop(str(t), c === true)));
  ipcMain.handle('chronos:pilotDisableAutostart', guard((t, c) => chronos.pilotDisableAutostart(str(t), c === true)));
  ipcMain.handle('chronos:exportDiagnostic', guard(async () => {
    const r = await dialog.showSaveDialog(win, { title: 'تشخيص NEXUS CHRONOS LIVE', defaultPath: 'chronos-diagnostic.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, JSON.stringify(chronos.diagnostic(), null, 2)); return true;
  }));
}

app.whenReady().then(() => {
  // Notifications et téléchargements autorisés pour le site de l'équipe uniquement.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(perm) && inApp(wc.getURL())));
  // Premier lancement : démarrage avec Windows activé (désactivable depuis l'icône près de l'horloge).
  const first = path.join(app.getPath('userData'), 'first');
  if (!fs.existsSync(first)) { app.setLoginItemSettings({ openAtLogin: true }); try { fs.writeFileSync(first, '1'); } catch (_) {} }
  if (LOCAL) serveSite();
  setupDownloads();
  try { setupCollector(); } catch (e) { console.error('collector', e); }
  try { setupChronos(); } catch (e) { console.error('chronos', e); }
  create();
  const menu = buildTray();
  refreshTray = () => tray.setContextMenu(menu());
  setupUpdates();
  app.on('child-process-gone', (_e, d) => { if (d.type === 'GPU' && d.reason !== 'clean-exit') fallbackToSoftware(); });
});
app.on('before-quit', () => { quitting = true; saveState(); collector?.save(); collector?.stop(); void chronos?.shutdown(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {});
