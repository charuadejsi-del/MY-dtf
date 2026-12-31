// Fichiers d'une commande pour le poste (lecture protégée par les règles de la base).
import { sb, q } from './sb.js';
export const orderRows = id => q(sb.from('dtf_order_images').select('*').eq('order_id', id).order('created_at'));
