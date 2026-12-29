// Scène de la page présence : tubes de verre, pointeuse et tuyaux rendus en 3D (plaques webp), liquide animé dans un canvas.
import { initials, parts, stateAt, hasBad, worked } from './attendanceDay.js';
import room from '../assets/attendance/room.webp'; import empty from '../assets/attendance/empty.webp'; import g from '../assets/attendance/g.webp'; import y from '../assets/attendance/y.webp'; import gloss from '../assets/attendance/gloss.webp'; import ledg from '../assets/attendance/ledg.webp'; import leda from '../assets/attendance/leda.webp'; import sg from '../assets/attendance/sg.webp'; import sy from '../assets/attendance/sy.webp'; import dev from '../assets/attendance/dev.webp'; import pe from '../assets/attendance/pe.webp'; import pg from '../assets/attendance/pg.webp'; import py from '../assets/attendance/py.webp'; import ballw from '../assets/attendance/ballw.webp'; import balld from '../assets/attendance/balld.webp'; import bally from '../assets/attendance/bally.webp';
const SRC = { room, empty, g, y, gloss, ledg, leda, sg, sy, dev, pe, pg, py, ballw, balld, bally };
const PL = { w: 227, top: 230, bot: 760, h: 1200 }, TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const F = "'Alexandria Nav', 'IBM Plex Sans Arabic', Tahoma";
/** Échelle des plaques selon la largeur d'une colonne et la hauteur de la scène. */
export const plateScale = (cw, h) => Math.min(cw / PL.w, Math.max(.33, h / 1120));

export class AttendanceScene {
  // S : { people:[{key,name,ses}], t, now, opt, max, filter, sel, fix, mode, offline, friday } — relu à chaque image par pull().
  constructor(canvas, root, pull) {
    this.c = canvas; this.root = root; this.pull = pull; this.S = null; this.lv = {}; this.wv = {}; this.bub = {}; this.flash = 0; this.cost = 8; this.im = {}; this.stamp = 0;
    this.slow = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [k, src] of Object.entries(SRC)) { const i = new Image(); i.onload = () => { this.stamp++; }; i.src = src; this.im[k] = i; }
    let last = 0; const loop = ms => { this.raf = requestAnimationFrame(loop); if (ms - last < (this.slow ? 240 : this.cost > 18 ? 64 : 30)) return; const dt = Math.min(.06, (ms - last) / 1000 || .016); last = ms; const a = performance.now(); try { this.tick(ms / 1000, dt); } catch (e) { if (!this.told) { this.told = true; console.error('attendance scene', e); } } this.cost += (performance.now() - a - this.cost) * .06; };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() { cancelAnimationFrame(this.raf); }
  img(k) { const e = this.im[k]; return e && e.complete && e.naturalWidth ? e : null; }
  kick(key) { if (this.wv[key]) this.wv[key].v += 20; }
  q(s) { return this.root.querySelector(s); }
  ctx(c, cap = 2) { const d = Math.min(this.cost > 26 ? 1 : cap, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, W = Math.round(w * d), H = Math.round(h * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); return [x, w, h]; }
  box(e) { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }
  tick(ms, dt) {
    this.S = this.pull(); if (!this.img('room') || !this.c.clientWidth) return;
    this.scene(ms, dt);
    const f = this.q('[data-flow]'); if (f?.clientWidth) this.flow(f, ms);
    const k = this.stamp + '|' + this.S.still + '|' + innerWidth + 'x' + innerHeight + '|' + devicePixelRatio; if (k !== this.sk || this.sn < 4) { this.sn = k !== this.sk ? 0 : this.sn + 1; this.sk = k; for (const [s, fn] of [['[data-grid]', 'grid'], ['[data-day]', 'dayPipe'], ['[data-week]', 'week']]) { const e = this.q(s); if (e?.clientWidth) this[fn](e); } }
  }
  // Plaque verticale : haut fixe, milieu étiré, bas fixe
  slice(x, im, X, w, G) { const W = im.naturalWidth; x.drawImage(im, 0, 0, W, PL.top, X, G.t, w, G.a); x.drawImage(im, 0, PL.top, W, PL.bot - PL.top, X, G.t + G.a, w, G.m); x.drawImage(im, 0, PL.bot, W, PL.h - PL.bot, X, G.t + G.a + G.m, w, G.b); }
  geo(cw, B, low) { const s = plateScale(cw, B.h), b = Math.round(440 * s), a = Math.round(PL.top * s), yB = Math.round(B.y + B.h + (low ? 34 : 26)), t = Math.round(B.y + 26 - 92 * s), G = { s, a, b, t, m: Math.max(4, yB - b - a - t), yB }; G.Y = v => (v < PL.top ? t + v * s : v < PL.bot ? t + a + (v - PL.top) / (PL.bot - PL.top) * G.m : t + a + G.m + (v - PL.bot) * s); return G; }
  bits(p) { const S = this.S; return S.fix && S.fix.key === p.key && S.t === S.now ? parts(S.fix.ses, S.t, S.opt) : parts(p.ses, S.t, S.opt); }
  scene(ms, dt) {
    const [x, W, H] = this.ctx(this.c, 1.6), S = this.S, low = innerHeight < 760, P = S.people, cols = this.q('[data-cols]'), stage = this.q('[data-stage]'), n = Math.max(1, P.length), R = this.img('room');
    const sb = stage ? this.box(stage) : { x: 26, y: 150, w: W - 52, h: H - 330 }, B = cols ? this.box(cols) : { x: sb.x + 286, y: sb.y + 62, w: sb.w - 286, h: sb.h - 62 }, G = this.geo(B.w / n, B, low);
    if (G.t > 0) x.drawImage(R, 0, 0, 8, 1, 0, 0, W, G.t + 1); this.slice(x, R, 0, W, G); x.drawImage(R, 0, PL.h - 1, 8, 1, 0, G.yB - .5, W, Math.max(1, H - G.yB + 1));
    let q = x.createRadialGradient(W * .6, G.Y(700), 40, W * .6, G.Y(700), W * .62); q.addColorStop(0, 'rgba(40,150,76,.20)'); q.addColorStop(1, 'rgba(40,150,76,0)'); x.fillStyle = q; x.fillRect(0, 0, W, H);
    this.mo ||= Array.from({ length: 26 }, (_, i) => ({ x: (i * 61 % 100) / 100, y: (i * 37 % 100) / 100, r: .6 + (i % 4) * .35, v: .003 + (i % 5) * .0015 }));
    if (!this.slow) for (const o of this.mo) { o.y -= o.v * dt * 3; if (o.y < 0) o.y = 1; x.beginPath(); x.arc(o.x * W + Math.sin(ms * .3 + o.x * 20) * 14, 90 + o.y * Math.max(60, G.yB - 200), o.r, 0, TAU); x.fillStyle = 'rgba(190,255,210,' + (.10 + .12 * Math.sin(ms + o.x * 30) ** 2) + ')'; x.fill(); }
    const D = this.img('dev'), slot = this.q('[data-dev]');
    if (D && slot) {
      const s = low ? .31 : .39, w = 640 * s, h = 1200 * s, X = sb.x - 6, Y = G.yB - h; x.drawImage(D, X, Y, w, h); this.flash = Math.max(0, this.flash - dt);
      if (!S.offline) { const k = .35 + .35 * Math.sin(ms * 1.7) ** 2 + (this.flash > 0 ? .8 : 0); q = x.createRadialGradient(X + w / 2, Y + 822 * s, 2, X + w / 2, Y + 822 * s, 100 * s); q.addColorStop(0, 'rgba(70,255,120,' + .34 * k + ')'); q.addColorStop(1, 'rgba(70,255,120,0)'); x.globalCompositeOperation = 'lighter'; x.fillStyle = q; x.fillRect(X, Y + 700 * s, w, 260 * s); x.globalCompositeOperation = 'source-over'; }
      else { x.fillStyle = 'rgba(2,6,4,.72)'; x.beginPath(); x.arc(X + w / 2, Y + 822 * s, 88 * s, 0, TAU); x.fill(); }
    }
    if (S.mode === 'line' && stage) return this.lanes(x, ms);
    const E = this.img('empty'), gs = this.img('gloss'); if (!cols || !E || !gs || !P.length) return;
    const cw = B.w / n, tw = PL.w * G.s, L0 = G.Y(853), LT = G.Y(205), ih = L0 - LT, y8 = L0 - ih * 8 / S.max;
    P.forEach((p, i) => {
      const fixing = S.fix && S.fix.key === p.key && S.t === S.now, ps = this.bits(p), st = fixing ? 'fix' : stateAt(p.ses, S.t), flag = !fixing && hasBad(p.ses, S.t), hrs = ps.reduce((a, s) => a + s.b - s.a, 0), aim = Math.min(1, hrs / S.max) * ih, id = p.key;
      const L = this.lv[id] = this.lv[id] == null ? (this.slow ? aim : 0) : this.lv[id], d = aim - L; this.lv[id] = this.slow ? aim : L + d * Math.min(1, dt * 2.6);
      const w = this.wv[id] ||= { x: 0, v: 0, ph: i * 1.7 }; w.v += (-46 * w.x - 2.2 * w.v + clamp(d, -40, 40) * .7) * dt; w.x = clamp(w.x + w.v * dt, -6, 6);
      const cx = B.x + B.w - (i + .5) * cw, X = cx - tw / 2, lev = this.lv[id], sy = L0 - lev, on = st === 'in' || st === 'fix', ghost = st === 'bad', none = st === 'none', show = !S.filter || (S.filter === 'bad' ? flag || fixing || p.warn : S.filter === st), gx = cx - .462 * 160 * G.s, gw = .924 * 160 * G.s;
      if (id === S.sel) { q = x.createLinearGradient(0, G.t, 0, G.yB); q.addColorStop(0, 'rgba(140,255,170,0)'); q.addColorStop(.6, 'rgba(140,255,170,.17)'); q.addColorStop(1, 'rgba(140,255,170,0)'); x.fillStyle = q; x.fillRect(cx - cw / 2, G.t, cw, G.yB - G.t); }
      x.globalAlpha = none ? .62 : 1; this.slice(x, E, X, tw, G); x.globalAlpha = 1;
      if (lev > 2) {
        const tilt = w.x * .5 + (on && !this.slow ? Math.sin(ms * 1.9 + w.ph) * .5 : 0), sc = hrs ? lev / hrs : 0; let Y = L0 + 30 * G.s, yb = L0;
        ps.forEach((s, k) => {
          const im = this.img(s.k === 'green' ? 'g' : 'y'); if (!im) return; const tp = yb - (s.b - s.a) * sc, last = k === ps.length - 1, prev = ps[k - 1];
          x.save(); x.beginPath(); x.moveTo(gx - 1, Y); if (last) { x.lineTo(gx - 1, tp - tilt); x.lineTo(gx + gw + 1, tp + tilt); } else x.rect(gx - 1, tp - 6, gw + 2, Y - tp + 6); x.lineTo(gx + gw + 1, Y); x.closePath(); x.clip(); x.globalAlpha = s.k === 'bad' ? .34 + .1 * Math.sin(ms * 2) : 1; this.slice(x, im, X, tw, G); x.restore();
          if (prev && prev.k !== s.k && prev.k !== 'bad' && s.k !== 'bad') { const o = this.img(prev.k === 'green' ? 'g' : 'y'); if (o) for (let j = 0; j < 9; j++) { x.save(); x.beginPath(); x.rect(gx, yb - 18 + j * 2, gw, 2.4); x.clip(); x.globalAlpha = (j + 1) / 10; this.slice(x, o, X, tw, G); x.restore(); } }
          Y = tp + 1; yb = tp;
        });
        const top = ps[ps.length - 1], sf = this.img(top?.k === 'green' ? 'sg' : 'sy'); if (sf && lev > 5) { x.save(); x.globalAlpha = top?.k === 'bad' ? .4 : 1; x.translate(cx, sy); x.transform(1, tilt / (gw / 2), 0, 1 + w.x * .02, 0, 0); const k = G.s; x.drawImage(sf, -80 * k, -46.6 * k, 160 * k, 78 * k); x.restore(); }
        if (on && !this.slow) { const Q = this.bub[id] ||= Array.from({ length: 9 }, (_, j) => ({ u: ((j * 37 + i * 13) % 74) / 100 + .13, y: (j * 29 % 100) / 100, s: .8 + (j * 7 % 5) * .42, v: .09 + (j * 11 % 7) * .02 })); for (const o of Q) { o.y += o.v * dt; if (o.y > 1) o.y = 0; const by = L0 - o.y * (lev - 6), bx = gx + gw * o.u + Math.sin(ms * 2 + o.u * 9) * 1.6, al = Math.min(1, (1 - o.y) * 6); x.beginPath(); x.arc(bx, by, o.s, 0, TAU); x.fillStyle = 'rgba(255,255,255,' + .22 * al + ')'; x.fill(); x.lineWidth = .6; x.strokeStyle = 'rgba(255,255,255,' + .6 * al + ')'; x.stroke(); } }
      }
      const led = this.img(flag || st === 'fix' ? 'leda' : on ? 'ledg' : 'x'); if (led) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = (flag && !this.slow ? .25 + .75 * Math.abs(Math.sin(ms * 2.2)) : .82 + .12 * Math.sin(ms * 1.4 + w.ph)) * .85; this.slice(x, led, X, tw, G); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
      const bl = this.img(none ? 'balld' : ghost || st === 'fix' ? 'bally' : 'ballw'), r = 122 * G.s, by = Math.min(L0 - 40 * G.s, sy - 30 * G.s + (on && !this.slow ? Math.sin(ms * 1.9 + w.ph + 1.2) * 1.3 : 0) + Math.abs(w.x) * .4), bx = cx + (none ? 0 : w.x * .7);
      if (bl) {
        x.save(); x.beginPath(); x.rect(gx, G.t, gw, G.yB - G.t); x.clip(); if (st === 'out') x.globalAlpha = .82; x.drawImage(bl, bx - r / 2, by - r / 2, r, r); x.globalAlpha = 1;
        const lk = ps[ps.length - 1]?.k, im = lev > 40 * G.s && this.img(lk === 'green' ? 'g' : 'y'); if (im) { x.beginPath(); x.ellipse(cx, sy + 1, gw / 2, 9 * G.s, 0, Math.PI, 0, true); x.lineTo(gx + gw, sy + r); x.lineTo(gx, sy + r); x.closePath(); x.clip(); x.globalAlpha = lk === 'bad' ? .3 : .72; this.slice(x, im, X, tw, G); } x.restore();
        x.fillStyle = none ? 'rgba(235,250,240,.85)' : '#0A1F12'; x.font = '800 ' + Math.max(10, 32 * G.s).toFixed(1) + 'px ' + F; x.textAlign = 'center'; x.direction = 'rtl'; x.fillText(initials(p.name), bx, by + 6 * G.s);
      }
      x.globalCompositeOperation = 'lighter'; x.save(); x.beginPath(); x.rect(gx - 4, G.Y(170), gw + 8, L0 - G.Y(170)); x.clip(); x.globalAlpha = none ? .4 : .85; this.slice(x, gs, X, tw, G); x.restore(); x.globalCompositeOperation = 'source-over';
      if (!show) { x.save(); x.globalAlpha = .74; x.beginPath(); x.rect(cx - cw / 2, G.t, cw, G.yB - G.t); x.clip(); this.slice(x, R, cx - cw / 2, cw, G); x.restore(); }
    });
    x.strokeStyle = 'rgba(255,255,255,.42)'; x.lineWidth = 1.5; x.setLineDash([1.5, 6]); x.lineCap = 'round'; x.beginPath(); x.moveTo(B.x + 2, y8); x.lineTo(B.x + B.w, y8); x.stroke(); x.setLineDash([]); x.font = '700 12.5px ' + F; x.textAlign = 'right'; x.direction = 'rtl'; x.fillStyle = '#E8F5EC'; x.fillText('8 ساعات', B.x - 4, y8 + 4.5);
  }
  /** Tuyau horizontal. segs : [de, à, couleur, opacité] entre 0 et 1, depuis la droite (00:00). */
  pipe(x, X, Y, w, h, segs, clip) {
    const E = this.img('pe'); if (!E || w < 12) return null; const W = E.naturalWidth, cap = 64, cd = cap * h / 180, put = (im, a, b) => { x.save(); x.beginPath(); x.rect(a, Y, b - a, h); x.clip(); x.drawImage(im, 0, 0, cap, 180, X, Y, cd, h); x.drawImage(im, cap, 0, W - 2 * cap, 180, X + cd, Y, w - 2 * cd, h); x.drawImage(im, W - cap, 0, cap, 180, X + w - cd, Y, cd, h); x.restore(); };
    put(E, X, X + w); const ix = X + cd * .92, iw = w - cd * 1.84;
    x.save(); if (clip) { clip(ix, iw); x.clip(); } for (const [a, b, t, al] of segs) { const im = this.img(t === 'green' ? 'pg' : 'py'); if (!im || b <= a) continue; x.globalAlpha = al ?? 1; put(im, ix + iw * (1 - b), ix + iw * (1 - a)); } x.restore();
    return [ix, iw];
  }
  flow(c, ms) {
    const [x, W, H] = this.ctx(c), S = this.S, N = 192, h = H - 12, y0 = 6, n = S.now / 24, t = S.t / 24, fk = S.flowKey;
    if (this.fk !== fk) { this.fk = fk; const at = k => S.people.filter(p => stateAt(p.ses, k) === 'in').length; let f = Array.from({ length: N + 1 }, (_, i) => { const k = i / N * 24; return k > S.now ? 0 : at(Math.min(S.now, k + .01)); }); this.cap = Math.max(5, ...f) + .6; for (let k = 0; k < 3; k++) f = f.map((v, i, a) => ((a[i - 1] ?? v) + v * 2 + (a[i + 1] ?? v)) / 4); this.fl = f; }
    const pts = [], b = y0 + h - 10, ih = h - 24, gold = S.opt.friday ? 1 : 1 / 3; let ix0 = 0, iw0 = W;
    if (!this.pipe(x, 0, y0, W, h, [[0, Math.min(n, gold), 'gold'], [gold, Math.max(n, gold), 'green']], (ix, iw) => { ix0 = ix; iw0 = iw; x.beginPath(); x.moveTo(ix + iw, b + 12); for (let i = 0; i <= N; i++) { if (i / N > n) break; const X = ix + iw * (1 - i / N), Y = b - (this.fl[i] / this.cap) * ih - (this.slow ? 0 : Math.sin(ms * 1.8 + i * .16) * 1.3); pts.push([X, Y]); x.lineTo(X, Y); } x.lineTo(ix + iw * (1 - n), b + 12); x.closePath(); })) return;
    if (pts.length > 1) { x.beginPath(); pts.forEach(([X, Y], i) => (i ? x.lineTo(X, Y) : x.moveTo(X, Y))); x.lineWidth = 2; x.strokeStyle = 'rgba(235,255,240,.75)'; x.stroke(); }
    if (t < n) { x.fillStyle = 'rgba(6,14,9,.6)'; x.fillRect(ix0 + iw0 * (1 - n) - 1, y0 + 9, iw0 * (n - t), h - 18); }
    const E = this.img('pe'); x.globalAlpha = .75; x.globalCompositeOperation = 'lighter'; x.drawImage(E, 64, 0, E.naturalWidth - 128, 180, ix0, y0, iw0, h); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; this.rx = [ix0, iw0];
  }
  /** Heure (0-24) sous un point de l'écran, dans le tuyau du jour. */
  hourAt(clientX) { const c = this.q('[data-flow]'); if (!c || !this.rx) return null; const r = c.getBoundingClientRect(), k = r.width / c.clientWidth || 1; return (this.rx[0] + this.rx[1] - (clientX - r.left) / k) / this.rx[1] * 24; }
  lanes(x, ms) {
    const S = this.S, els = [...this.root.querySelectorAll('[data-lane]')]; if (!els.length) return;
    els.forEach((e, i) => {
      const p = S.people[i]; if (!p) return; const b = this.box(e), st = stateAt(p.ses, S.t), ps = this.bits(p), a = S.filter && !(S.filter === 'bad' ? hasBad(p.ses, S.t) || p.warn : S.filter === st) ? .25 : 1;
      x.globalAlpha = a; const r = this.pipe(x, b.x, b.y, b.w, b.h, ps.map(s => [s.a / 24, s.b / 24, s.k, s.k === 'bad' ? a * (.3 + .12 * Math.sin(ms * 2.2)) : a])); x.globalAlpha = 1; if (!r) return;
      for (const s of ps) if (s.live) { const X = r[0] + r[1] * (1 - s.b / 24), q = x.createRadialGradient(X, b.y + b.h / 2, 1, X, b.y + b.h / 2, 24); q.addColorStop(0, 'rgba(190,255,205,' + (.55 + .3 * Math.sin(ms * 3)) * a + ')'); q.addColorStop(1, 'rgba(59,224,98,0)'); x.globalCompositeOperation = 'lighter'; x.fillStyle = q; x.fillRect(X - 24, b.y - 8, 48, b.h + 16); x.globalCompositeOperation = 'source-over'; }
    });
    const a = this.box(els[0]), z = this.box(els[els.length - 1]), cd = 64 * a.h / 180 * .92, X = a.x + cd + (a.w - 2 * cd) * (1 - S.t / 24); if (S.t < 24) { x.shadowColor = '#8CFFA6'; x.shadowBlur = 12; x.fillStyle = '#fff'; x.fillRect(X - 1, a.y - 6, 2, z.y + z.h - a.y + 12); x.shadowBlur = 0; }
  }
  dayPipe(c) { const [x, W, H] = this.ctx(c), S = this.S, p = S.people.find(q => q.key === S.sel); if (p) this.pipe(x, 0, 0, W, H, this.bits(p).map(s => [s.a / 24, s.b / 24, s.k, s.k === 'bad' ? .42 : 1])); }
  small(x, X, Y, w, h, v, gold, rev) {
    const im = this.img('empty'), A = this.img('g'), B = this.img('y'); if (!im || !A || !B) return; const r = w * .3, sx = 113.5 - 78, sw = 156, path = () => { x.beginPath(); x.roundRect(X + .5, Y + .5, w - 1, h - 1, [4, 4, r, r]); };
    x.save(); path(); x.clip(); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(X, Y, w, h); x.drawImage(im, sx, 330, sw, 300, X, Y, w, h); const L = clamp(v / 12, 0, 1) * (h - 3);
    if (rev) { x.globalAlpha = .45; x.drawImage(B, sx, 330, sw, 300, X, Y, w, h); x.globalAlpha = 1; } else if (L > .5) { const o = L * gold / (v || 1); x.drawImage(A, sx, 330, sw, 300, X, Y + h - L, w, L); if (o > .5) x.drawImage(B, sx, 330, sw, 300, X, Y + h - L, w, o); x.fillStyle = o > .5 ? '#FFE3A0' : '#B9FFCB'; x.fillRect(X, Y + h - L, w, 1.6); }
    x.restore(); x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,.3)'; path(); x.stroke();
  }
  week(c) { const [x, W, H] = this.ctx(c), k = this.S.week || [], w = 26, st = W / Math.max(1, k.length); k.forEach((d, i) => this.small(x, W - (i + .5) * st - w / 2, 0, w, H, d.v, d.gold, d.rev)); }
  grid(c) {
    const [x] = this.ctx(c), o = this.box(c), tall = this.S.days > 7;
    for (const e of this.root.querySelectorAll('[data-cell]')) { const b = this.box(e), v = +e.dataset.v, gold = +e.dataset.g, rev = e.dataset.r === '1', X = b.x - o.x, Y = b.y - o.y; if (tall) { const w = Math.min(b.w, 26); this.small(x, X + (b.w - w) / 2, Y, w, b.h, v, gold, rev); } else { const k = Math.min(1, v / 12), g = Math.min(k, gold / 12); this.pipe(x, X, Y, b.w, b.h, rev ? [[0, 1, 'gold', .42]] : [[0, k - g, 'green'], [k - g, k, 'gold']]); } }
  }
}
export { worked };
