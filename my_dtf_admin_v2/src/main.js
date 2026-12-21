import './app.css';
import { captureGmailCallback } from './lib/gmailPilot.js';
captureGmailCallback();
import {installNumericInput} from './lib/numericInput.js';
installNumericInput();
import { installRipple } from './lib/motion.js';

// Horloge de l'appareil décalée → la session paraît expirée en boucle (déconnexions, « rate limit »).
// On aligne l'heure de l'application sur celle du serveur avant de démarrer Supabase.
async function syncClock() {
  try {
    const t0 = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    let t;
    try {
      const r = await fetch('/__time', { cache: 'no-store', signal: controller.signal });
      if (!r.ok) return;
      ({ t } = await r.json());
      if (typeof t !== 'number' || !Number.isFinite(t)) return;
    } finally { clearTimeout(timeout); }
    const off = t + (performance.now() - t0) / 2 - Date.now();
    window.__clockOffset = off;
    if (Math.abs(off) > 30000) {
      const realNow = Date.now.bind(Date);
      Date.now = () => realNow() + off;
      const RealDate = Date;
      // new Date() sans argument suit aussi l'heure corrigée.
      // eslint-disable-next-line no-global-assign
      Date = new Proxy(RealDate, { construct: (D, args) => (args.length ? new D(...args) : new D(D.now())) });
    }
  } catch (_) {}
}

installRipple();
syncClock().then(async () => {
  const { default: App } = await import('./App.svelte');
  new App({ target: document.getElementById('app') });
  // Page d'ouverture (logo) : visible au moins 700 ms, puis fondu.
  const boot = document.getElementById('boot');
  if (boot) setTimeout(() => { boot.classList.add('gone'); setTimeout(() => boot.remove(), 500); }, Math.max(0, 700 - performance.now()));
}).catch(() => {
  const boot = document.getElementById('boot');
  if (!boot) return;
  boot.replaceChildren();
  const title = document.createElement('b');
  title.textContent = 'تعذّر تحميل التطبيق';
  const msg = document.createElement('p');
  msg.textContent = 'Vérifiez la connexion puis rechargez le site.';
  msg.style.cssText = 'font-size:14px;text-align:center;padding:0 20px';
  const retry = document.createElement('button');
  retry.textContent = 'إعادة المحاولة / Réessayer';
  retry.className = 'btn';
  retry.addEventListener('click', () => {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('reload', String(Date.now()));
    location.replace(url.href);
  }, {once:true});
  boot.append(title, msg, retry);
  boot.removeAttribute('aria-hidden');
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
