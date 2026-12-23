// Première ouverture : le client choisit sa langue avant le chargement de l'application
// (le lien « mot de passe oublié » reste dans l'adresse, rien n'est consommé avant le choix).
import { chosen } from './i18n.js';

export function langGate() {
  if (chosen) return Promise.resolve();
  try { localStorage.setItem('dg_lang_probe', '1'); localStorage.removeItem('dg_lang_probe'); } catch { return Promise.resolve(); }
  return new Promise(done => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:radial-gradient(600px 400px at 50% 40%,#16271D,#0B120E);color:#EEF4F0;font-family:\'IBM Plex Sans Arabic\',system-ui,sans-serif';
    box.innerHTML = '<img src="/logo.png" alt="" width="96" height="96"><b style="font-size:19px">debieb Graphic</b><span style="opacity:.75">اختر اللغة · Choisissez la langue</span>';
    for (const [value, label] of [['ar', 'العربية'], ['fr', 'Français']]) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.dataset.lang = value;
      b.style.cssText = 'width:min(260px,100%);padding:14px;border-radius:12px;border:1px solid #2FA46366;background:#168044;color:#fff;font:700 17px inherit;cursor:pointer';
      b.onclick = () => {
        localStorage.setItem('dg_lang', value);
        if (value === 'fr') location.reload(); else { box.remove(); done(); }
      };
      box.append(b);
    }
    document.getElementById('boot')?.remove();
    document.body.append(box);
  });
}
