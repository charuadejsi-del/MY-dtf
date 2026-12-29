// Scène des pages paie et récompenses : liasses, compteuse, enveloppes et balance rendues en 3D (planche webp), dessinées dans un canvas.
import atlas from '../assets/money/atlas.webp'; import room from '../assets/money/room.webp'; import empty from '../assets/attendance/empty.webp'; import g from '../assets/attendance/g.webp'; import y from '../assets/attendance/y.webp'; import pe from '../assets/attendance/pe.webp'; import pg from '../assets/attendance/pg.webp'; import py from '../assets/attendance/py.webp';
import { bundleUnit } from './payrollStage.js';
const SRC = { atlas, room, empty, g, y, pe, pg, py }, AT = { base: [0, 0, 1200, 840], cnt: [1204, 0, 756, 810], pan: [0, 844, 920, 560], wr: [924, 844, 400, 480], wg: [1328, 844, 400, 480], ws: [0, 1408, 400, 480], env: [404, 1408, 600, 460], pl: [1008, 1408, 288, 290], lg: [1300, 1408, 288, 290], la: [1592, 1408, 288, 290], beam: [0, 1892, 1260, 210], bg0: [1264, 1892, 720, 196], bg1: [0, 2106, 720, 196], by0: [724, 2106, 720, 196], by1: [0, 2306, 720, 196], bm0: [724, 2306, 720, 196], bm1: [0, 2506, 720, 196] };
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), F = "'Alexandria Nav', 'IBM Plex Sans Arabic', Tahoma";
/** Taille relative d'un poids selon ses minutes. */
export const weightSize = m => .40 + .46 * Math.sqrt(Math.min(240, m) / 180);

export class MoneyScene {
  // pull() rend l'état à dessiner : { kind: 'team' | 'one' | 'scale' | 'plain', … } ; onLayout({ unit, nameB, nameH }) prévient la page des repères calculés.
  constructor(canvas, root, pull, onLayout = () => {}) {
    this.c = canvas; this.root = root; this.pull = pull; this.onLayout = onLayout; this.im = {}; this.lv = {}; this.stamp = 0; this.cost = 8; this.th = 0; this.om = 0; this.pop = 0; this.hv = 0;
    this.slow = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [k, src] of Object.entries(SRC)) { const i = new Image(); i.onload = () => { this.stamp++; }; i.src = src; this.im[k] = i; }
    let last = 0; const loop = ms => { this.raf = requestAnimationFrame(loop); if (ms - last < (this.slow ? 240 : this.cost > 18 ? 64 : 30)) return; const dt = Math.min(.05, (ms - last) / 1000 || .03); last = ms; const a = performance.now(); try { this.tick(ms / 1000, dt); } catch (e) { if (!this.told) { this.told = true; console.error('money scene', e); } } this.cost += (performance.now() - a - this.cost) * .06; };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() { cancelAnimationFrame(this.raf); }
  replay() { this.lv = {}; this.hv = 0; }
  img(k) { const e = this.im[k]; return e && e.complete && e.naturalWidth ? e : null; }
  q(s) { return this.root.querySelector(s); }
  box(e) { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }
  ctx(c, cap = 2) { const d = Math.min(this.cost > 26 ? 1 : cap, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, W = Math.round(w * d), H = Math.round(h * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; return [x, w, h]; }
  tick(ms, dt) { const S = this.pull(); if (!S || !this.img('room') || !this.img('atlas') || !this.c.clientWidth) return; const [x, W, H] = this.ctx(this.c, 1.7); this[S.kind](x, W, H, S, ms, dt); }

  // --- Briques
  spr(x, k, X, Y, w, h) { const a = AT[k]; x.drawImage(this.im.atlas, a[0], a[1], a[2], a[3], X, Y, w, h); }
  wall(x, W, H, yF, s) { const im = this.im.room, k = s / 160, y0 = yF - 182 * k; x.drawImage(im, 4, 0, 8, 430, 0, 0, W, Math.max(1, y0 + 1)); x.drawImage(im, 4, 430, 8, 289, 0, y0, W, 289 * k); x.drawImage(im, 4, 716, 8, 3, 0, y0 + 288 * k, W, Math.max(0, H - y0 - 288 * k) + 1); }
  motes(x, W, H, ms, dt) { this.mo ||= Array.from({ length: 24 }, (_, i) => ({ x: (i * 61 % 100) / 100, y: (i * 37 % 100) / 100, r: .6 + (i % 4) * .35, v: .003 + (i % 5) * .0015 })); x.fillStyle = 'rgba(170,255,195,.28)'; for (const o of this.mo) { if (!this.slow) o.y -= o.v * dt * 3; if (o.y < 0) o.y = 1; x.beginPath(); x.arc(o.x * W + Math.sin(ms * .3 + o.x * 20) * 14, 90 + o.y * (H - 220), o.r, 0, TAU); x.fill(); } }
  glow(x, X, Y, r, c) { const q = x.createRadialGradient(X, Y, 2, X, Y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(X - r, Y - r, 2 * r, 2 * r); }
  text(x, t, X, Y, f, c, dir = 'ltr') { x.font = f + ' ' + F; x.textAlign = 'center'; x.direction = dir; x.fillStyle = 'rgba(0,0,0,.7)'; x.fillText(t, X, Y + 1.5); x.fillStyle = c; x.fillText(t, X, Y); }
  // Liasses empilées. seg : [valeur, type, opacité] ; s : pixels par unité 3D ; u : valeur d'une liasse.
  stack(x, cx, Y, s, u, seg, lift = 1, seed = 0) {
    const im = this.im.atlas, k = s / 500, w = 720 * k, all = seg.reduce((q, z) => q + z[0], 0) * lift; let n = 0, run = 0;
    for (const [v, t, al] of seg) { let r = v; while (r > u * .02 && run < all && n < 400) { const f = Math.min(1, r / u, Math.max(.05, (all - run) / u)), a = AT['b' + t + ((n * 7 + seed) % 5 % 2)], hf = 128 * k * f, X = cx - w / 2 + ((n * 13 + seed * 7) % 7 - 3) * s * .005, t0 = Y + 26 * k - hf; x.globalAlpha = al; x.drawImage(im, a[0], a[1] + 60, a[2], 130, X, t0, w, hf + 2 * k); x.drawImage(im, a[0], a[1], a[2], 60, X, t0 - 60 * k, w, 60 * k + .4); x.globalAlpha = 1; Y -= hf; r -= u * f; run += u * f; n++; } }
    return Y;
  }
  plinth(x, cx, yF, s, led, al = 1) { const k = s / 160, w = 288 * k, h = 290 * k, X = cx - w / 2, Y = yF - 182 * k; x.globalAlpha = al; this.spr(x, 'pl', X, Y, w, h); x.globalAlpha = 1; if (led) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = led[1] * al; this.spr(x, led[0], X, Y, w, h); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; } }
  led(st, on, bulk) { return st === 'rev' || st === 'rate' || st === 'stop' || st === 'err' ? ['la', .75] : on ? ['lg', 1] : st === 'due' || st === 'carry' ? ['lg', bulk ? .25 : .62] : null; }

  // --- Toute l'équipe : une pile par employé
  team(x, W, H, S, ms, dt) {
    const cols = this.q('[data-cols]'); if (!cols) return this.plain(x, W, H, S, ms, dt);
    const b = this.box(cols), P = S.people, n = Math.max(1, P.length), cw = b.w / n, s = Math.min(cw / 1.7, 96), yF = b.y + b.h - 34, y0 = yF - .847 * s, free = Math.max(20, y0 - b.y - (S.bulk ? 74 : 42)), u = bundleUnit(Math.max(1, ...P.map(p => p.gross)), .256 * s, free);
    const nameH = Math.round(.62 * s), nameB = Math.round(34 + .31 * s - nameH / 2), lk = [u, nameH, nameB].join(); if (lk !== this.lk) { this.lk = lk; this.onLayout({ unit: u, nameB, nameH }); }
    let calm = true; for (const p of P) { const k = p.id + p.st, L = this.lv[k] ??= this.slow ? 1 : 0; if (L < 1) { calm = false; this.lv[k] = Math.min(1, L + dt * 1.5); } }
    const key = calm ? JSON.stringify([S.still, W, H, b.x, b.y, b.w, b.h, this.c.width, this.stamp]) : '';
    if (calm && key === this.ck) { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.ca, 0, 0); x.restore(); return this.motes(x, W, H, ms, dt); }
    this.wall(x, W, H, yF, s); this.glow(x, b.x + b.w / 2, y0 - 60, b.w * .55, 'rgba(40,150,76,.2)');
    const m = this.q('[data-mac]'); if (m) { const q = this.box(m), k = q.w / 756; this.spr(x, 'cnt', q.x, q.y, q.w, 810 * k); if (S.bulk && S.picked) this.glow(x, q.x + q.w / 2, q.y + 365 * k, 300 * k, 'rgba(90,255,140,.13)'); }
    P.forEach((p, i) => {
      const cx = b.x + b.w - (i + .5) * cw, A = p.dim ? .25 : 1, e = 1 - (1 - this.lv[p.id + p.st]) ** 3; if (p.on) this.glow(x, cx, y0 - 40, cw * 1.1, 'rgba(90,255,140,.30)');
      this.plinth(x, cx, yF, s, this.led(p.st, p.on, S.bulk), A); let top = y0;
      if (p.st === 'paid') { const k = s / 400 * .98; x.globalAlpha = A * e; this.spr(x, 'env', cx - 300 * k, y0 - 407 * k, 600 * k, 460 * k); x.globalAlpha = 1; top = y0 - .92 * s; }
      else if (p.parts.length) top = this.stack(x, cx, y0, s, u, p.parts.map(([v, t, gone]) => [v / 100, t, (gone ? .2 : 1) * A]), e, i);
      if (p.top) this.text(x, p.top, cx, top - .16 * s - 9, '800 ' + clamp(cw * .19, 12, 18) + 'px', p.dim ? 'rgba(255,255,255,.35)' : p.st === 'paid' ? '#8CFFA6' : '#fff', p.st === 'paid' ? 'rtl' : 'ltr');
      if (p.on) { const Y = top - .16 * s - 44; x.beginPath(); x.arc(cx, Y, 14, 0, TAU); x.fillStyle = '#28B94A'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx - 5.5, Y + .5); x.lineTo(cx - 1.5, Y + 4.5); x.lineTo(cx + 6, Y - 4.5); x.stroke(); }
    });
    if (calm) { this.ca ||= document.createElement('canvas'); this.ca.width = this.c.width; this.ca.height = this.c.height; this.ca.getContext('2d').drawImage(this.c, 0, 0); this.ck = key; }
    this.motes(x, W, H, ms, dt);
  }

  // --- Un employé : grande pile, mois en tubes, journée en tuyau
  one(x, W, H, S, ms, dt) {
    const hero = this.q('[data-hero]'), low = H < 760, p = S.person; if (S.key !== this.ok) { this.ok = S.key; this.hv = 0; }
    this.hv = this.slow ? 1 : Math.min(1, this.hv + dt * 1.6); const e = 1 - (1 - this.hv) ** 3;
    if (hero && hero.clientWidth) {
      const b = this.box(hero), s = Math.min(b.w / 1.62, b.h / 3.3), yF = b.y + b.h - (low ? 2 : 26), y0 = yF - .847 * s, cx = b.x + b.w / 2, u = bundleUnit(Math.max(1, p.gross), .256 * s, Math.max(30, y0 - b.y - 26));
      this.wall(x, W, H, yF, s * .8); this.glow(x, cx, y0 - 60, 420, 'rgba(50,190,96,.24)'); this.plinth(x, cx, yF, s, p.st === 'due' || p.st === 'carry' ? ['lg', .8] : p.st === 'paid' || p.st === 'none' || p.st === 'load' ? null : ['la', this.slow ? .7 : .4 + .4 * Math.abs(Math.sin(ms * 1.8))]);
      if (p.st === 'paid') { const k = s / 400; x.globalAlpha = e; this.spr(x, 'env', cx - 300 * k, y0 - 407 * k, 600 * k, 460 * k); x.globalAlpha = 1; } else if (p.parts.length) this.stack(x, cx, y0, s, u, p.parts.map(([v, t, gone]) => [v / 100, t, gone ? .2 : 1]), e, 3);
      if (p.parts.length && p.st !== 'paid') this.text(x, 'الرزمة ' + u + ' دج', cx, yF - .27 * s, '700 ' + clamp(s * .12, 11, 15) + 'px', '#CFE6D6', 'rtl');
    } else { this.wall(x, W, H, H - 200, 90); }
    this.motes(x, W, H, ms, dt);
    const k = [S.still, W, H, devicePixelRatio, this.stamp].join('|'); if (k !== this.hk) { this.hk = k; this.hn = 0; } if (this.hn++ > 10) return;
    const mo = this.q('[data-month]'); if (mo?.clientWidth) { const [z] = this.ctx(mo), o = this.box(mo); mo.parentElement.querySelectorAll('[data-t]').forEach((el, i) => { const d = S.days[i], q = this.box(el), w = Math.min(q.w - 3, 34); if (!d || w < 3) return; const X = q.x - o.x, Y = q.y - o.y; z.globalAlpha = d.off ? .25 : d.min || d.review ? 1 : .5; if (d.date === S.day) this.glow(z, X + q.w / 2, Y + q.h / 2, q.h * .7, 'rgba(120,255,160,.30)'); this.tube(z, X + (q.w - w) / 2, Y, w, q.h, d.min / 60, d.extra / 60, d.review); z.globalAlpha = 1; }); }
    const dy = this.q('[data-day]'); if (dy?.clientWidth) { const [z, w, h] = this.ctx(dy); this.pipe(z, 0, 0, w, h, S.pipe || []); }
  }
  // Tuyau horizontal en verre : segs [de, à, couleur], de 0 à 1 depuis la droite
  pipe(x, X, Y, w, h, segs) {
    const E = this.img('pe'); if (!E) return; const k = h / 180, W = E.naturalWidth, cap = 64, cd = cap * k, put = (im, a, b) => { x.save(); x.beginPath(); x.rect(a, Y, b - a, h); x.clip(); x.drawImage(im, 0, 0, cap, 180, X, Y, cd, h); x.drawImage(im, cap, 0, W - 2 * cap, 180, X + cd, Y, w - 2 * cd, h); x.drawImage(im, W - cap, 0, cap, 180, X + w - cd, Y, cd, h); x.restore(); };
    put(E, X, X + w); const ix = X + cd * .92, iw = w - cd * 1.84; for (const [a, b, t] of segs) { const im = this.img(t === 'green' ? 'pg' : 'py'); if (im && b > a) put(im, ix + iw * (1 - b), ix + iw * (1 - a)); }
  }
  tube(x, X, Y, w, h, v, over, review) {
    const im = this.img('empty'), G = this.img('g'), O = this.img('y'); if (!im || !G || !O) return; const r = w * .3, M = Math.max(13, v), H1 = h * v / M, H2 = h * Math.min(v, over) / M, put = (p, a, b) => { x.save(); x.beginPath(); x.rect(X, a, w, b - a); x.clip(); x.drawImage(p, 35.5, 300, 156, 460, X, Y, w, h); x.restore(); };
    x.save(); x.beginPath(); x.roundRect(X, Y, w, h, [4, 4, r, r]); x.clip(); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(X, Y, w, h); x.drawImage(im, 35.5, 300, 156, 460, X, Y, w, h);
    if (v > 0) { put(G, Y + h - H1 + H2, Y + h); if (H2) put(O, Y + h - H1, Y + h - H1 + H2); x.fillStyle = H2 ? '#FFD98A' : '#B9FFC9'; x.beginPath(); x.ellipse(X + w / 2, Y + h - H1, Math.max(1, w / 2 - 2), Math.min(3.5, w * .12), 0, 0, TAU); x.fill(); }
    if (review) { x.fillStyle = 'rgba(255,190,40,.34)'; x.fillRect(X, Y + h * .4, w, h); } x.restore();
  }

  // --- Balance des récompenses et des fautes. S.side : { reward:[{m,draft}], penalty:[…] }
  tag(x, X, Y, w, h) { x.beginPath(); x.roundRect(X - w / 2, Y - h / 2, w, h, h * .28); x.fillStyle = 'rgba(3,10,6,.62)'; x.fill(); x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 1; x.stroke(); }
  scale(x, W, H, S, ms, dt) {
    const st = this.q('[data-scale]'); if (!st) return this.plain(x, W, H, S, ms, dt);
    const b = this.box(st), s = Math.max(20, Math.min(b.w / 6.05, (b.h - (H < 760 ? 40 : 10)) / 4.95)), cx = b.x + b.w / 2, yF = b.y + b.h - .42 * s; this.wall(x, W, H, yF, s); this.glow(x, cx, yF - 2.2 * s, 3.6 * s, 'rgba(50,190,96,.20)'); this.motes(x, W, H, ms, dt);
    const L = S.side, sum = k => L[k].reduce((n, e) => n + e.m, 0), net = sum('reward') - sum('penalty'), aim = clamp(net / 220, -1, 1) * .115; if (this.slow) this.th = aim; else { this.om += ((aim - this.th) * 38 - this.om * 4.2) * dt; this.th += this.om * dt; }
    if (S.dk !== this.dk) { this.dk = S.dk; this.pop = S.draft ? 1 : 0; } this.pop = this.slow ? 0 : Math.max(0, this.pop - dt * 3.2);
    const kb = s / 200, pyv = yF - 2.0 * .985 * s + .05 * s, kp = s / 400, ke = s / 300, kw = s / 322.6; this.spr(x, 'base', cx - 600 * kb, yF - 735 * kb, 1200 * kb, 840 * kb);
    for (const [k, d, sp, col, lab] of [['reward', 1, 'wg', '#8CFFA6', 'مكافآت'], ['penalty', -1, 'wr', '#FF8E7E', 'مخالفات']]) {
      const X = cx + d * 1.8 * s * Math.cos(this.th), Y = pyv + d * 1.8 * s * Math.sin(this.th); if (S.active === k) this.glow(x, X, Y - 1.2 * s, 1.35 * s, k === 'reward' ? 'rgba(80,255,130,.20)' : 'rgba(255,90,70,.17)'); this.spr(x, 'pan', X - 460 * kp, Y - 477 * kp, 920 * kp, 560 * kp);
      const ys = Y - .847 * s, tw = L[k].reduce((n, e) => n + weightSize(e.m) * .96, 0), f = Math.min(1, 1.84 / (tw || 1)); let px = X - tw * f * s / 2, hi = 0;
      for (const e of L[k]) { const z = weightSize(e.m) * f, w = z * .96 * s, C = px + w / 2, up = e.draft ? this.pop ** 2 * 90 : 0, q = kw * z, yy = ys - up + .03 * s; if (e.draft) this.glow(x, C, yy - .5 * z * s, z * s * .95, k === 'reward' ? 'rgba(120,255,160,.42)' : 'rgba(255,130,110,.42)'); this.spr(x, sp, C - 200 * q, yy - 446.5 * q, 400 * q, 480 * q); if (z * s > 26) { this.tag(x, C, yy - .43 * z * s, z * s * .72, z * s * .40); this.text(x, String(e.m), C, yy - .33 * z * s, '800 ' + Math.max(11, z * s * .30) + 'px', '#fff'); } px += w; hi = Math.max(hi, z); }
      this.text(x, lab, X, ys - (hi * 1.32 + .34) * s - 2, '700 ' + Math.max(13, .145 * s) + 'px', col, 'rtl'); if (sum(k)) this.text(x, S.fmt(sum(k)), X, ys - (hi * 1.32 + .10) * s, '800 ' + Math.max(15, .2 * s) + 'px', '#fff');
    }
    x.save(); x.translate(cx, pyv); x.rotate(this.th); this.spr(x, 'beam', -630 * ke, -105 * ke, 1260 * ke, 210 * ke); x.restore();
    const sy = yF - 62 * kb; this.text(x, (net > 0 ? '+' : '') + S.fmt(net), cx, sy - .02 * s, '800 ' + .30 * s + 'px', net < 0 ? '#FF9C8C' : net > 0 ? '#8CFFA6' : '#DCEBDF'); if (S.caption) this.text(x, S.caption, cx, sy + .17 * s, '700 ' + Math.max(12, .125 * s) + 'px', '#DCF5E3', 'rtl');
    const tr = this.q('[data-tray]'); if (tr?.clientWidth) { const [z] = this.ctx(tr), o = this.box(tr); this.root.querySelectorAll('[data-w]').forEach((el, i) => { const q = this.box(el), m = S.weights[i], on = S.draft === m, r = Math.min(q.w * .96, q.h * .70) * (.62 + .38 * weightSize(m) / weightSize(180)), k = r / 322.6 * .98, C = q.x - o.x + q.w / 2, Y = q.y - o.y + q.h - 12 - (on ? 4 : 0), good = S.active === 'reward'; if (on) this.glow(z, C, Y - r * .5, r * .85, good ? 'rgba(110,255,150,.4)' : 'rgba(255,120,100,.4)'); this.spr(z, on ? (good ? 'wg' : 'wr') : 'ws', C - 200 * k, Y - 446.5 * k, 400 * k, 480 * k); this.tag(z, C, Y - .43 * r, r * .74, r * .38); this.text(z, String(m), C, Y - .34 * r, '800 ' + Math.max(13, r * .28) + 'px', '#fff'); }); }
  }
  plain(x, W, H, S, ms, dt) { this.wall(x, W, H, H - 120, 80); this.motes(x, W, H, ms, dt); }
}
