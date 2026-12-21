// Presentation only. No data access, session or routing side effects.
export function routeDirection(previous, next, order = []) {
  if (!previous || previous === next) return 0;
  const [a, ap = ''] = previous.split('/');
  const [b, bp = ''] = next.split('/');
  if (a === b) return ap === bp ? 0 : bp ? 1 : -1;
  const from = order.indexOf(a), to = order.indexOf(b);
  if (from >= 0 && to >= 0) return Math.sign(to - from);
  return 1;
}
// Equal-width slots keep the CSS capsule aligned without observers or DOM measurements.
export function tabSlot(active, tabs, more = []) {
  const index = tabs.indexOf(active);
  if (index >= 0) return index;
  if (more.includes(active)) return tabs.length;
  return -1;
}
