// محرّك صغير للقوالب: {{ قيمة }}، sc-for للقوائم، sc-if للشروط، b-src وb-d لقيم لا تُقرأ قبل تجهيزها، وأحداث on*
export class Logic {
  constructor(props) { this.props = props || {}; }
  setState(next) { const a = this.state; this.state = Object.assign({}, a, typeof next === 'function' ? next(a) : next); this.onState && this.onState(a, this.state); this.draw && this.draw(); }
}
const pick = (path, scope) => path.trim().split('.').reduce((o, k) => (o == null ? o : o[k]), scope);
const MARK = /{{(.*?)}}/g;

function bind(node, scope, jobs) {
  if (node.nodeType === 3) {
    const t = node.nodeValue; if (!t.includes('{{')) return;
    jobs.push(() => { const v = t.replace(MARK, (_, p) => pick(p, scope()) ?? ''); if (node.nodeValue !== v) node.nodeValue = v; }); return;
  }
  if (node.nodeType !== 1) return;
  const tag = node.tagName.toLowerCase();
  if (tag === 'sc-if' || tag === 'sc-for') {
    const kids = [...node.childNodes].map((k) => k.cloneNode(true)), path = (node.getAttribute('value') || node.getAttribute('list')).match(/{{(.*?)}}/)[1], name = node.getAttribute('as');
    [...node.attributes].forEach((a) => node.removeAttribute(a.name)); node.style.display = 'contents'; node.textContent = '';
    const rows = [];
    jobs.push(() => {
      const v = pick(path, scope()), n = tag === 'sc-if' ? (v ? 1 : 0) : v.length;
      while (rows.length > n) rows.pop().els.forEach((e) => e.remove());
      while (rows.length < n) { const i = rows.length, inner = [], els = kids.map((k) => { const c = k.cloneNode(true); node.appendChild(c); bind(c, tag === 'sc-if' ? scope : () => ({ ...scope(), [name]: pick(path, scope())[i] }), inner); return c; }); rows.push({ els, inner }); }
      rows.forEach((r) => r.inner.forEach((f) => f()));
    }); return;
  }
  for (const a of [...node.attributes]) {
    const s = a.value; let n = a.name; if (!s.includes('{{')) continue;
    const one = s.match(/^{{(.*?)}}$/);
    if (n === 'ref') { node.removeAttribute(n); pick(one[1], scope())(node); continue; }
    if (one && n.startsWith('on')) { node.removeAttribute(n); node.addEventListener(n.slice(2), (e) => pick(one[1], scope())(e)); continue; }
    node.removeAttribute(n); if (n.startsWith('b-')) n = n.slice(2); const live = n === 'value' && 'value' in node; let last;
    jobs.push(() => { const v = String(s.replace(MARK, (_, p) => pick(p, scope()) ?? '')); if (live) { if (node.value !== v && (last !== v || document.activeElement !== node)) node.value = v; last = v; } else if (last !== v) { node.setAttribute(n, v); last = v; } });
  }
  [...node.childNodes].forEach((c) => bind(c, scope, jobs));
}

// يجهّز الصفحة كاملة خارج الشاشة
export function prepare(App, tpl) {
  const app = new App({}), jobs = [], box = document.createElement('div'); box.append(tpl.content.cloneNode(true)); box.style.display = 'contents';
  let vals = app.renderVals(); bind(box, () => vals, jobs); const run = () => jobs.forEach((f) => f()); run();
  app.draw = () => { vals = app.renderVals(); run(); };
  return { app, box };
}
// ثم يستبدل النسخة الساكنة بها دفعة واحدة
export function mount(App, tpl, host) { const { app, box } = prepare(App, tpl); host.replaceChildren(box); app.componentDidMount(); return app; }
