"""Essai de l'application dans l'émulateur : fenêtre, micro, pont, liens, impression, clavier, hors ligne."""
import json, re, subprocess, time, urllib.request
import websocket

PKG = 'com.mydtf.ai'
def adb(*a, out=True): return subprocess.run(['adb', *a], capture_output=True).stdout.decode('utf8', 'replace').strip()
def sh(c): return adb('shell', c)
def shot(n): open(f'shots/{n}.png', 'wb').write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
def top(): m = re.search(r'topResumedActivity.*?u0 (\S+)', sh('dumpsys activity activities')); return m[1] if m else '?'
def ui():
    for _ in range(4):  # l'animation de la page empêche parfois la lecture de l'écran
        sh('rm -f /sdcard/ui.xml'); why = sh('uiautomator dump /sdcard/ui.xml'); x = sh('cat /sdcard/ui.xml 2>/dev/null')
        if '<node' in x: return x
        time.sleep(2)
    print('  écran non lu :', why[:200]); return ''
def tap(pattern):
    m = re.search(r'<node[^>]*text="(?:' + pattern + r')"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', ui(), re.I)
    if m: x1, y1, x2, y2 = map(int, m.groups()); sh(f'input tap {(x1 + x2) // 2} {(y1 + y2) // 2}')
    return bool(m)
def say(n, ok, d=''): print(('OK   ' if ok else 'ÉCHEC'), n, '·', str(d)[:400], flush=True)

class Page:
    def __init__(s):
        for k in range(60):
            if not sh('pidof ' + PKG): print('  application relancée'); sh(f'am start -W -n {PKG}/.MainActivity'); time.sleep(8)
            m = re.search(r'webview_devtools_remote_\d+', sh('cat /proc/net/unix'))
            if m:
                adb('forward', 'tcp:9333', 'localabstract:' + m[0])
                try:
                    l = [t for t in json.load(urllib.request.urlopen('http://localhost:9333/json', timeout=5)) if t['type'] == 'page' and 'debiebgraphicpro' in t['url']]; l or print('  cibles', [t['url'][:80] for t in json.load(urllib.request.urlopen('http://localhost:9333/json', timeout=5))])
                    if l: s.ws = websocket.create_connection(l[0]['webSocketDebuggerUrl'], timeout=60, suppress_origin=True); s.n = 0; return
                except Exception as e: print('…', e)
            time.sleep(1)
        raise SystemExit('page introuvable')
    def send(s, expr, wait=True):
        s.n += 1; s.ws.send(json.dumps({'id': s.n, 'method': 'Runtime.evaluate', 'params': {'expression': expr, 'awaitPromise': wait, 'returnByValue': True, 'userGesture': True}}))
        return s.n
    def read(s, i):
        while True:
            d = json.loads(s.ws.recv())
            if d.get('id') == i:
                r = d['result']; return 'ERREUR ' + r['exceptionDetails'].get('exception', {}).get('description', '')[:200] if 'exceptionDetails' in r else r['result'].get('value')
    def js(s, expr): return s.read(s.send(expr))

print('Android', sh('getprop ro.build.version.release'), '| WebView', re.findall(r'Current WebView package.*', sh('dumpsys webviewupdate'))[:1])
sh('settings put global heads_up_notifications_enabled 0')
time.sleep(60)  # les services Google de l'émulateur se mettent à jour au démarrage et ferment les applications ouvertes
# 1. La version signée, telle que le gérant la reçoit
print(adb('install', '-r', 'debieb-AI.apk')); print(sh(f'am start -W -n {PKG}/.MainActivity')); time.sleep(3); shot('01-ouverture'); time.sleep(12)
for _ in range(3):
    if sh('pidof ' + PKG): break
    print('  fermée par Android :', adb('logcat', '-d').split('Killing ')[-1][:200] if 'Killing ' in adb('logcat', '-d') else '?', [l[:240] for l in adb('logcat', '-d').splitlines() if PKG in l and ('Killing' in l or 'has died' in l or 'crash' in l.lower())][-3:]); sh(f'am start -W -n {PKG}/.MainActivity'); time.sleep(15)
shot('02-signee')
x = ui(); open('shots/ecran.xml', 'w').write(x); say('version signée à l’écran', PKG in top() and 'مساعد' in x, top()); say('aucune barre d’adresse', 'url_bar' not in x and 'com.android.chrome' not in x)
adb('uninstall', PKG)
# 2. La version d'essai, même code
print(adb('install', '-r', 'debieb-AI-essai.apk')); sh(f'am start -W -n {PKG}/.MainActivity'); time.sleep(15); p = Page()
print(p.js("JSON.stringify({u:location.href,w:innerWidth,h:innerHeight,dpr:devicePixelRatio,ua:navigator.userAgent})"))
say('pont avec le téléphone', p.js("typeof window.debiebApp?.postMessage") == 'function'); say('dessin 3D (WebGL)', p.js("!!document.createElement('canvas').getContext('webgl')"))
# Micro : question d'Android au nom de l'application, puis enregistrement réel
REC = "(async()=>{const s=await navigator.mediaDevices.getUserMedia({audio:true});const t=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));const r=new MediaRecorder(s,{mimeType:t,audioBitsPerSecond:32000}),p=[];r.ondataavailable=e=>p.push(e.data);const end=new Promise(f=>r.onstop=f);r.start();await new Promise(f=>setTimeout(f,2000));r.stop();await end;s.getTracks().forEach(x=>x.stop());return t+' '+new Blob(p).size+' octets'})().catch(e=>'refus '+e.name+' '+e.message)"
i = p.send(REC); time.sleep(3); shot('03-autorisation'); say('question du micro', tap('While using the app|Allow'), top()); r = p.read(i); say('enregistrement du son', 'octets' in str(r), r)
r = p.js(REC); say('second enregistrement, sans question', 'octets' in str(r), r)
# Reconnaissance du téléphone par le pont
r = p.js("new Promise(f=>{const l=[];debiebApp.onmessage=e=>{const m=JSON.parse(e.data);if(l.at(-1)?.t!==m.t)l.push(m);if(m.t==='end')f(JSON.stringify(l))};debiebApp.postMessage(JSON.stringify({cmd:'listen',id:'7',lang:'ar-DZ'}));setTimeout(()=>{debiebApp.postMessage('{\"cmd\":\"stop\"}')},9000);setTimeout(()=>f('muet '+JSON.stringify(l)),20000)})")
say('écoute du téléphone : une réponse revient toujours', '"end"' in str(r), r)
p.js("(()=>{const b=document.createElement('button');b.id='zz';b.style.cssText='position:fixed;left:0;top:0;width:200px;height:200px;z-index:99999';b.onclick=()=>navigator.clipboard.writeText('essai').then(()=>window.__c='ok',e=>window.__c=e.name+' '+e.message);document.body.append(b)})()"); sh('input tap 200 400'); time.sleep(2); say('copier au toucher', p.js('window.__c') == 'ok', p.js('window.__c')); p.js("document.getElementById('zz').remove()")
print('copier sans toucher :', p.js("navigator.clipboard.writeText('essai').then(()=>'ok',e=>e.name+' '+e.message)")  )
def back(): sh(f'am start -n {PKG}/.MainActivity'); time.sleep(3)
for n, e in [('lien WhatsApp', "window.open('https://wa.me/213000000000?text=x','_blank','noopener');1"), ('fenêtre remplie après coup', "(async()=>{const w=window.open('about:blank','_blank');await new Promise(f=>setTimeout(f,500));w.location.href='https://example.com/a'})()"), ('lien normal vers un autre site', "(()=>{const a=document.createElement('a');a.href='https://example.com/b';document.body.append(a);a.click();a.remove()})()"), ('téléchargement', "(()=>{const a=document.createElement('a');a.href='https://example.com/c.zip';a.download='c.zip';a.target='_blank';document.body.append(a);a.click();a.remove()})()")]:
    p.js(e); time.sleep(5); t = top(); say(n + ' : ouvert dehors', PKG not in t, t); back(); u = p.js('location.href'); say('  notre page n’a pas bougé', str(u).endswith('/ai'), u)
p.js("debiebApp.postMessage(JSON.stringify({cmd:'print',html:'<!doctype html><html dir=rtl><meta charset=utf-8><body><h1>طلبية 88</h1><p>1 050 دج</p></body></html>'}))"); time.sleep(8); t = top(); shot('04-impression'); say('impression', 'print' in t.lower(), t); sh('input keyevent KEYCODE_BACK'); time.sleep(2); back()
p.js("history.pushState({ov:1},'');window.__pop=0;addEventListener('popstate',()=>window.__pop++)"); sh('input keyevent KEYCODE_BACK'); time.sleep(2); say('retour : ferme d’abord la fiche', p.js('window.__pop') == 1 and PKG in top(), top())
# Clavier : le champ reste visible
r = p.js("(()=>{const i=document.querySelector('input');i.focus();const b=i.getBoundingClientRect();return JSON.stringify([innerWidth,innerHeight,b.x+b.width/2,b.y+b.height/2,devicePixelRatio])})()"); w, h, bx, by, d = json.loads(r)
top_px = int(re.search(r'statusBars[^\n]*?frame=\[0,0\]\[\d+,(\d+)\]', sh('dumpsys window displays') or '')[1]) if re.search(r'statusBars[^\n]*?frame=\[0,0\]\[\d+,(\d+)\]', sh('dumpsys window displays') or '') else 130
sh(f'input tap {int(bx * d)} {int(by * d) + top_px}'); time.sleep(4); shot('05-clavier'); h2 = p.js('innerHeight'); say('clavier : la page se réduit', h2 < h - 100, f'{h} -> {h2}'); say('  champ visible', p.js("(()=>{const b=document.activeElement.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight})()")); sh('input keyevent KEYCODE_BACK'); time.sleep(1)
print('zone sûre', p.js("JSON.stringify([innerWidth,innerHeight])"), sh('wm size'), 'dpr', d)
# Hors ligne, puis retour du réseau
sh(f'am force-stop {PKG}'); sh('svc wifi disable'); sh('svc data disable'); time.sleep(4); sh(f'am start -n {PKG}/.MainActivity'); time.sleep(8); shot('06-hors-ligne'); x = ui(); say('hors ligne : message clair', 'أعد المحاولة' in x)
sh('svc wifi enable'); sh('svc data enable'); time.sleep(12); tap('أعد المحاولة'); time.sleep(12); shot('07-retour-reseau'); say('retour du réseau', 'مساعد' in ui(), top())
say('aucun arrêt brutal', 'FATAL EXCEPTION' not in adb('logcat', '-d', '-s', 'AndroidRuntime:E'), adb('logcat', '-d', '-s', 'AndroidRuntime:E')[-600:])
print('ESSAI TERMINÉ')
