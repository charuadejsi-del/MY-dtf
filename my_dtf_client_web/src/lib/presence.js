// Signal « متصل الآن » : toutes les 60 s tant que la page est visible et le client connecté (heure + plateforme seulement).
import { rpc } from './sb.js';
let timer = null, on = false;
const beat = () => { if (on && document.visibilityState === 'visible') rpc('dtf_client_heartbeat', { p_platform: 'web', p_version: null }).catch(() => {}); };
const onVis = () => { if (document.visibilityState === 'visible') beat(); };
export function setPresence(active) {
  if (active === on) return;
  on = active;
  clearInterval(timer); timer = null;
  document.removeEventListener('visibilitychange', onVis);
  if (on) { beat(); timer = setInterval(beat, 60000); document.addEventListener('visibilitychange', onVis); }
}
