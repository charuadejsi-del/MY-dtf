// Fichiers prêts à imprimer stockés dans Cloudflare R2 : lien de téléchargement protégé par la session.
import { CONFIG } from '../config.js';
export function readyFileUrl(key, name = '', ticket = '') {
  return CONFIG.filesUrl + '/file?' + new URLSearchParams({ key, ...(name ? { n: name } : {}), ...(ticket ? { ticket } : {}) });
}
export {printName,printPrefix} from './downloadNames.js';
export const extOf = name => (String(name || '').split('.').pop() || '').toUpperCase();
