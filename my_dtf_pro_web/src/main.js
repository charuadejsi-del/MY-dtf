import { mount } from './runtime.js';
import { Component } from './app.js';

// سلوك التطبيق الحقيقي: زر الرجوع يغلق الاستوديو، والصفحة خلفه لا تتحرك
class App extends Component {
  onState(a, b) {
    // هاتف قديم بلا عرض ثلاثي الأبعاد: نوضّح السبب بدل فتح استوديو فارغ
    if (b.ed && this.nogl) { b.ed = 0; setTimeout(() => this.say('هاتفك لا يدعم العرض ثلاثي الأبعاد. أرسل شعارك من زر اطلب'), 0); }
    if (!!a.ed === !!b.ed) return;
    document.documentElement.classList.toggle('lock', !!b.ed);
    if (b.ed) history.pushState({ studio: 1 }, '');
    else if (history.state && history.state.studio) history.back();
  }
}
const start = () => {
  const app = mount(App, document.getElementById('tpl'), document.getElementById('app'));
  if (history.state && history.state.studio) history.replaceState(null, '');
  window.addEventListener('popstate', () => { if (app.state.photo || app.state.vsrc || app.state.cat11 || app.state.ord) { history.pushState({ studio: 1 }, ''); app.setState({ photo: '', vsrc: '', busy: 0, ord: 0, cat11: null, busyA: 0 }); } else if (app.state.ed) app.renderVals().leave(); });
  if (location.hash && document.querySelector(location.hash)) requestAnimationFrame(() => document.querySelector(location.hash).scrollIntoView());
  if (window.__probe) window.__probe(app);
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
