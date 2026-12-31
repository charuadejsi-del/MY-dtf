// Ce que la machine imprime maintenant, et pour qui. Fonctions pures (testées) : aucune lecture réseau.
// Même règle que dtf_job_order_code() côté serveur : « MD<numéro> » dans le nom du fichier.
export function jobCode(name) {
  const hit = /(?:^|[^A-Za-z0-9])MD[ _-]?0*([0-9]{1,9})(?![0-9])/i.exec(String(name || ''));
  return hit ? Number(hit[1]) : null;
}
const pct = v => v == null || v === '' || !Number.isFinite(+v) ? null : Math.min(100, Math.max(0, +v));

// checked : la liste des passes non reliées a été relue pour ce fichier (sinon on n'attribue rien).
// mine : commandes « printing » de l'opérateur ; unlinked : passes que le serveur n'a reliées à aucune commande.
export function stageView({ machine, live, mine = [], orders = [], unlinked = [], checked = true }) {
  const base = { order: null, pct: null, printed: null, planned: null, remaining: null, job: null };
  if (!machine) return { ...base, mode: 'none' };
  const here = mine.filter(o => o.machine_id === machine.id);
  const running = ['printing', 'paused'].includes(live?.state) && !!live?.job_name;
  if (running) {
    const lost = unlinked.some(j => j.machine_id === machine.id && j.job_name === live.job_name);
    const code = jobCode(live.job_name);
    const order = lost ? null
      : (live.tracked_order_id && orders.find(o => o.id === live.tracked_order_id)) || (code != null && orders.find(o => +o.code === code)) || (checked && code == null && !live.tracked_order_id && here.length === 1 ? here[0] : null) || null;
    return { mode: live.preparing ? 'preparing' : live.state, order, code: order ? +order.code : lost ? null : code, lost, job: live.job_name,
      pct: pct(live.progress), printed: live.printed_m ?? null, planned: live.planned_m ?? null, remaining: live.remaining_seconds ?? null };
  }
  if (here.length) {
    const o = here[0], pr = o.production?.enabled ? o.production : null;
    return { ...base, mode: 'started', order: o, code: +o.code, pct: pr && +pr.target_m > 0 ? pct(100 * pr.accepted_m / pr.target_m) : null,
      printed: pr ? pr.accepted_m : null, planned: pr ? pr.target_m : null };
  }
  if (['down', 'maintenance'].includes(machine.status)) return { ...base, mode: machine.status };
  if (['stale', 'unavailable', 'disconnected', 'unknown'].includes(live?.state)) return { ...base, mode: 'offline' };
  return { ...base, mode: 'idle' };
}

// Action principale d'une commande de la liste : une seule à la fois, dans l'ordre du travail.
export function primaryAction(o, { me, rec, blocked = false, machineName = '' } = {}) {
  const pr = o.production?.enabled ? o.production : null;
  if (o.status === 'printing') return { kind: 'finish', text: 'انتهت', off: !!(pr && !pr.ready) };
  if (o.needs_confirmation) return { kind: 'confirm', text: 'أكّد الزبون', off: false };
  if (pr ? pr.ready : rec?.all_ready) return { kind: 'finish', text: 'تأكيد الاكتمال', off: false };
  if (o.printer_id !== me) return { kind: 'claim', text: 'آخذها', off: blocked };
  const off = blocked || !!(pr && +pr.pending > 0) || !!(rec && (rec.pending > 0 || rec.unknown_targets > 0 || !rec.auto_stock));
  const download = o.design_handoff?.required && !o.design_handoff.downloaded_by_me;
  return { kind: 'start', text: download ? 'نزّل الملف' : rec ? 'استكمل المتبقي' : 'ابدأ الطباعة', off, machineName };
}
