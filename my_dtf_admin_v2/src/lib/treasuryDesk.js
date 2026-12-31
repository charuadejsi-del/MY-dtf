// Caisse : noms, ouverture du tiroir après une écriture, comptage et répartition à la fermeture. Sans lecture ni écriture (testé).
import { moneyCents } from './smartInput.js';
export const labels = { reception: 'Caisse Réception', vault1: 'Coffre-fort 01', vault2: 'Coffre-fort 02' };
export const kinds = { opening: 'رصيد افتتاحي', transfer: 'تحويل داخلي', expense: 'شراء أو مصروف مباشر', withdrawal: 'سحب مال', deposit: 'إيداع مال', variance: 'فرق الجرد', payroll_payment: 'تسديد أجر', payroll_advance: 'تسبيق عامل', customer: 'دفعة زبون', supplier: 'دفعة مورد', courier: 'تحصيل موزع' };
export const cats = { cleaning: 'التنظيف', maintenance: 'الصيانة', parts: 'قطع الغيار', packaging: 'التغليف', transport: 'النقل', utilities: 'الكهرباء والخدمات', food: 'الأكل والمشروبات', other: 'أخرى' };
/** Motif d'ouverture du tiroir après une écriture réussie, sinon null. */
export function drawerFor(fn, args, result) {
  if (fn === 'dtf_treasury_open') return 'open';
  if (fn === 'dtf_treasury_close') return 'close';
  if (fn === 'dtf_treasury_move' && [args.p_source, args.p_destination].includes('reception')) return 'expense';
  if (fn === 'dtf_treasury_resolve' && args.p_method === 'cash' && args.p_account === 'reception') return 'source';
  if (fn === 'dtf_treasury_reverse' && [result?.source, result?.destination].includes('reception')) return 'reverse';
  return null;
}
/** Le serveur refuse les espèces si la session n'est pas celle du jour. */
export const drawerState = (session, today) => (!session ? 'closed' : session.day === today ? 'open' : 'old');
export const countNotes = notes => Object.entries(notes).reduce((s, [v, n]) => s + +v * (/^\d+$/.test(String(n ?? '')) ? +n : 0), 0);
/** Fermeture : garder / coffre 1 / coffre 2, en centimes. La somme vaut toujours le montant écrit. */
export function splitClose(actual, keepText, mode = 'one', typed = '') {
  const total = moneyCents(actual), k = moneyCents(keepText), t = moneyCents(typed === '' ? '0' : typed);
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(k) || !Number.isSafeInteger(t)) return { ok: false, total: 0, keep: 0, one: 0, two: 0 };
  const keep = Math.min(k, total), left = total - keep;
  const one = mode === 'two' ? 0 : mode === 'half' ? Math.floor(left / 2 / 10000) * 10000 : mode === 'typed1' ? Math.min(t, left) : mode === 'typed2' ? left - Math.min(t, left) : left;
  return { ok: true, total, keep, one, two: left - one };
}
