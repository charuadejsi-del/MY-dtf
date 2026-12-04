// Fichiers prêts à imprimer stockés dans Cloudflare R2 : lien de téléchargement protégé par la session.
import { CONFIG } from '../config.js';
import { sb } from './sb.js';
export async function readyFileUrl(key) {
  const { data: { session } } = await sb.auth.getSession();
  return CONFIG.filesUrl + '/file?' + new URLSearchParams({ key, t: session?.access_token || '' });
}
export const extOf = name => (String(name || '').split('.').pop() || '').toUpperCase();
