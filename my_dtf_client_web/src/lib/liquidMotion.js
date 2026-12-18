// Presentation only: no router, storage, network, session or data-cache changes.
export const motionAllowed = () => typeof window !== 'undefined' &&
  !document.hidden && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.22,.78,.24,1)';
export function routeDirection(previous, next, order = []) {
  if (!previous || previous === next) return 0;
  const [a, ap = ''] = previous.split('/');
  const [b, bp = ''] = next.split('/');
  if (a === b) return ap === bp ? 0 : bp ? 1 : -1;
  const from = order.indexOf(a), to = order.indexOf(b);
  if (from >= 0 && to >= 0) return Math.sign(to - from);
  return 1;
}
export function pageFrames(direction, rtl, mobile) {
  const sign = (rtl ? -1 : 1) * (direction || 1);
  const distance = mobile ? 22 : 12;
  return [
    {opacity: .42, transform: 'translate3d('+ (sign*distance) +'px, 5px, 0) scale(.992)'},
    {opacity: 1, transform: 'translate3d(0,0,0) scale(1)'}
  ];
}
/** One action per app. Existing keyed pages retain their original mount/unmount behavior. */
export function createLiquidPage() {
  let previous = '';
  return function liquidPage(node, options = {}) {
    const key = options.key || '', direction = routeDirection(previous, key, options.order);
    const initial = !previous;
    previous = key;
    if (initial || !direction || options.enabled === false || !motionAllowed() || !node.animate) return {};
    let animation;
    const clean = () => {
      if (animation) { animation.onfinish = null; animation.cancel(); animation = undefined; }
      node.removeEventListener('pointerdown', clean, true);
      node.removeEventListener('focusin', clean, true);
      window.removeEventListener('scroll', clean, true);
      document.removeEventListener('visibilitychange', clean);
    };
    try {
      const mobile = window.matchMedia('(pointer: coarse), (max-width: 800px)').matches;
      const rtl = getComputedStyle(node).direction === 'rtl';
      animation = node.animate(pageFrames(direction, rtl, mobile), {
        duration: mobile ? 290 : 230, easing: EASE, fill: 'none'
      });
      animation.onfinish = clean;
      node.addEventListener('pointerdown', clean, true);
      node.addEventListener('focusin', clean, true);
      window.addEventListener('scroll', clean, {capture: true, passive: true});
      document.addEventListener('visibilitychange', clean);
    } catch { clean(); }
    return {destroy: clean};
  };
}
export function indicatorFrames(oldBox, nextBox) {
  return [
    {transform: 'translate3d('+(oldBox.x-nextBox.x)+'px,'+(oldBox.y-nextBox.y)+'px,0) scale('+(oldBox.w/nextBox.w)+','+(oldBox.h/nextBox.h)+')'},
    {transform: 'translate3d(0,0,0) scale(1)'}
  ];
}
/** A single travelling capsule. Never changes navigation, focus, URL or hit targets. */
export function liquidNav(node, enabled = true) {
  if (!enabled || typeof window === 'undefined') return {};
  const pill = document.createElement('span');
  pill.className = 'liquid-nav-indicator';
  pill.setAttribute('aria-hidden', 'true');
  node.prepend(pill);
  let last = null, animation, raf = 0, stopped = false;
  function cancel() { if(animation){animation.cancel();animation=undefined;} }
  function position(animate = false) {
    if(stopped)return;
    const active=node.querySelector('.bl.on .ic');
    const n=node.getBoundingClientRect(), r=active?.getBoundingClientRect();
    if(!r || !r.width || !r.height || !n.width || !n.height) {
      cancel();last=null;pill.hidden=true;node.classList.remove('liquid-nav-ready');return;
    }
    const next={x:r.left-n.left-node.clientLeft,y:r.top-n.top-node.clientTop,w:r.width,h:r.height};
    const old = animation ? (()=>{const p=pill.getBoundingClientRect();return{x:p.left-n.left-node.clientLeft,y:p.top-n.top-node.clientTop,w:p.width,h:p.height}})() : last;
    cancel();
    Object.assign(pill.style,{left:next.x+'px',top:next.y+'px',width:next.w+'px',height:next.h+'px'});
    pill.hidden=false;node.classList.add('liquid-nav-ready');
    if(animate&&old&&old.w>0&&old.h>0&&motionAllowed()&&pill.animate&&Math.abs(old.x-next.x)+Math.abs(old.y-next.y)>1) {
      try {animation=pill.animate(indicatorFrames(old,next),{duration:320,easing:EASE,fill:'none'});animation.onfinish=()=>{animation=undefined};} catch { animation=undefined; }
    }
    last=next;
  }
  function schedule(animate) {cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>position(animate));}
  const changes=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'||r.target.matches?.('.bl')))schedule(true)});
  changes.observe(node,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>schedule(false)):null;
  resize?.observe(node);
  const mq=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reset=()=>schedule(false);
  window.addEventListener('resize',reset,{passive:true});
  mq?.addEventListener?.('change',reset);
  document.addEventListener('visibilitychange',reset);
  position(false);
  return {destroy(){stopped=true;cancelAnimationFrame(raf);cancel();changes.disconnect();resize?.disconnect();window.removeEventListener('resize',reset);mq?.removeEventListener?.('change',reset);document.removeEventListener('visibilitychange',reset);pill.remove();node.classList.remove('liquid-nav-ready')}};
}
