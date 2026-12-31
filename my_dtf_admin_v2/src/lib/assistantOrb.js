/* Boule debieb Graphic : sphère de verre WebGL (logo projeté, reflets de studio, sol miroir) + flux de données en 2D. */
var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FS = [
    'precision highp float;',
    'uniform vec2 R;uniform vec2 C;uniform float r;uniform float T;uniform float E;uniform float S;uniform float F;uniform float D;uniform sampler2D L;',
    'float box(vec2 p,vec2 c,vec2 h,float s){vec2 d=abs(p-c)-h;return (1.-smoothstep(-s,s,d.x))*(1.-smoothstep(-s,s,d.y));}',
    'vec3 env(vec3 d){float a=atan(d.x,d.z);vec3 c=vec3(.004,.03,.014);',
    ' c+=vec3(1.,1.,.97)*1.5*box(vec2(a,d.y),vec2(-.75+.35*sin(T*.6),.62),vec2(.42,.15),.05);',
    ' c+=vec3(.75,1.,.85)*.9*box(vec2(a,d.y),vec2(1.25+.3*sin(T*.45+1.),.2),vec2(.09,.55),.05);',
    ' c+=vec3(.25,1.,.5)*.8*box(vec2(a,d.y),vec2(-1.9,.05),vec2(.2,.7),.12);',
    ' c+=vec3(.1,.7,.3)*.35*smoothstep(-.1,-.9,d.y);',
    ' float w=mod(T*(.55+E*1.3),6.2832)-3.1416;c+=vec3(.7,1.,.8)*(.25+E)*box(vec2(a,0.),vec2(w,0.),vec2(.07,1.),.1);return c;}',
    'vec4 ball(vec2 p){float q=dot(p,p);if(q>1.)return vec4(0.);float z=sqrt(1.-q);vec3 n=vec3(p,z);',
    ' float a=S,b=.10*sin(T*.8);vec3 m=vec3(n.x,n.y*cos(b)-n.z*sin(b),n.y*sin(b)+n.z*cos(b));m=vec3(m.x*cos(a)+m.z*sin(a),m.y,-m.x*sin(a)+m.z*cos(a));',
    ' vec2 u=m.z>=0.?m.xy:vec2(-m.x,m.y);vec4 t=texture2D(L,vec2(u.x*.492+.5,.5-u.y*.492));',
    ' vec3 l=normalize(vec3(-.45,.75,.65));float f=pow(1.-z,3.);float di=max(dot(n,l),0.);',
    ' vec3 c=pow(t.rgb,vec3(1.5))*(.36+1.0*di);vec3 v=reflect(vec3(0.,0.,-1.),n);c+=env(v)*(.22+.9*f);',
    ' c+=vec3(1.)*pow(max(dot(v,l),0.),90.)*1.2;c+=vec3(.15,1.,.42)*f*(.45+E*.9);',
    ' float e=1.-smoothstep(1.-2.5/r,1.,sqrt(q));return vec4(c,e);}',
    'void main(){vec2 g=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);vec2 p=vec2(g.x-C.x,C.y-g.y)/r;float d=length(p);',
    ' vec3 bg=vec3(.012,.045,.024)*D;bg+=vec3(.02,.30,.11)*exp(-d*d*.32)*(.55+E*.75)*D;bg+=vec3(.02,.10,.045)*exp(-pow((g.y-F)/(R.y*.22),2.))*D;vec3 c=bg;',
    ' if(g.y>F&&D>.01){float k=(g.y-F)/r;float rip=sin(length(vec2(p.x,k*3.))*13.-T*(2.+5.*E))*(.005+.017*E);',
    '  vec2 m=vec2(p.x+rip*(1.+k),-(2.*F-g.y-C.y)/r+rip);vec4 b=ball(m);float s=exp(-k*1.7);',
    '  vec3 fl=vec3(.008,.05,.024)+vec3(.02,.42,.15)*exp(-p.x*p.x*.35)*exp(-k*1.5)*(.35+E*.6);fl+=vec3(.25,1.,.5)*max(0.,rip)*5.*exp(-abs(p.x)*.7)*s*E;',
    '  c=mix(c,mix(fl,b.rgb,b.a*.55*s),D*smoothstep(0.,.06,k));c+=vec3(.2,.9,.42)*exp(-k*70.)*exp(-p.x*p.x*.25)*.35*D;}',
    ' float h=max(d-1.,0.);c+=vec3(.08,.85,.33)*exp(-h*(9.-4.*E))*(.12+.4*E)*step(1.,d);',
    ' float w=fract(T*.42);c+=vec3(.3,1.,.55)*exp(-pow((d-1.-w*1.5)*22.,2.))*(1.-w)*E*.7*step(g.y,F);',
    ' vec4 b=ball(p);c=mix(c,b.rgb,b.a);c=c/(1.+c*.18);gl_FragColor=vec4(pow(c,vec3(.86)),1.);}'
  ].join('\n');

export function mountOrb(root, glc, fx, logoUrl) {
    var calm = matchMedia('(prefers-reduced-motion: reduce)'), gl = null, prog, U = {}, img = null, dead = false, raf = 0, seen = true;
    var cur = null, goal = { slot: 'home', r: 130, energy: 0, floor: 1, focus: '' }, spin = 0, last = 0, W = 0, H = 0, bits = [], burst = 0, slow = 0, count = 0, sum = 0, floorY = 0, c2 = fx.getContext('2d');
    var K = Math.min(window.devicePixelRatio || 1, 1.25);
    function pos(el) { var x = el.offsetWidth / 2, y = el.offsetHeight / 2, s = 0; while (el && el !== root) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; if (el && el !== root) s += el.scrollTop; } return { x: x, y: y - s, s: s }; }
    function init() {
      try { gl = glc.getContext('webgl', { antialias: false, alpha: false }); } catch (e) { gl = null; }
      if (!gl) return;
      function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; }
      try {
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        ['R', 'C', 'r', 'T', 'E', 'S', 'F', 'D', 'L'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      } catch (e) { console.warn('orb', e.message); gl = null; }
    }
    function size() {
      W = root.offsetWidth; H = root.offsetHeight;
      [[glc, K], [fx, K]].forEach(function (x) { var w = Math.round(W * x[1]), h = Math.round(H * x[1]); if (x[0].width !== w || x[0].height !== h) { x[0].width = w; x[0].height = h; } });
    }
    function target() {
      var s = root.querySelector('[data-slot="' + goal.slot + '"]'); if (!s) return null;
      var p = pos(s), r = Math.min(goal.r, s.offsetWidth / 2.1, s.offsetHeight / 2.1); if (goal.slot === 'ball' && (p.y < 62 + r || p.y > H - 96)) r = .01; // défilé hors de la vue
      return { x: p.x, y: p.y, r: r, e: goal.energy, d: goal.floor, s: p.s };
    }
    function flow(t, dt) {
      c2.setTransform(K, 0, 0, K, 0, 0); c2.clearRect(0, 0, W, H); if (cur.d < .05 && !bits.length) return;
      var nodes = goal.floor && W > 760 ? [].slice.call(root.querySelectorAll('[data-node]')) : [];
      nodes.forEach(function (n) {
        var p = pos(n), side = p.x < cur.x ? 1 : -1, sx = p.x + side * n.offsetWidth / 2, sy = p.y, on = goal.focus && goal.focus.indexOf(n.dataset.node) >= 0;
        if (Math.abs(p.x - cur.x) < n.offsetWidth / 2) return;
        var ang = Math.atan2(sy - cur.y, sx - cur.x), ex = cur.x + Math.cos(ang) * cur.r * 1.02, ey = cur.y + Math.sin(ang) * cur.r * 1.02, mx = (sx + ex) / 2;
        c2.beginPath(); c2.moveTo(sx, sy); c2.bezierCurveTo(mx, sy, mx, ey, ex, ey); c2.strokeStyle = on ? 'rgba(150,255,190,.75)' : 'rgba(110,220,150,' + (.16 + .08 * cur.e) + ')'; c2.lineWidth = on ? 2 : 1; c2.stroke();
        var rate = on ? 34 : 1.1 + cur.e * 5; if (Math.random() < rate * dt) bits.push({ a: [sx, sy, mx, sy, mx, ey, ex, ey], k: 0, v: on ? 1.1 + Math.random() * .7 : .35 + cur.e * .5, s: on ? 1.4 + Math.random() * 2.2 : 1.5 });
      });
      if (burst > 0) { for (var i = 0; i < 90; i++) { var g = Math.random() * 6.283, z = 120 + Math.random() * 620; bits.push({ x: cur.x, y: cur.y, vx: Math.cos(g) * z, vy: Math.sin(g) * z, k: 0, v: .9 + Math.random() * .8, s: 1 + Math.random() * 2.6 }); } burst = 0; }
      c2.globalCompositeOperation = 'lighter';
      bits = bits.filter(function (b) {
        b.k += b.v * dt; if (b.k >= 1) return false; var x, y, al = 1;
        if (b.a) { var q = b.k * b.k * (3 - 2 * b.k), o = 1 - q, a = b.a; x = o * o * o * a[0] + 3 * o * o * q * a[2] + 3 * o * q * q * a[4] + q * q * q * a[6]; y = o * o * o * a[1] + 3 * o * o * q * a[3] + 3 * o * q * q * a[5] + q * q * q * a[7]; al = Math.min(1, b.k * 8); }
        else { b.vx *= 1 - 1.8 * dt; b.vy *= 1 - 1.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; x = b.x; y = b.y; al = 1 - b.k; }
        c2.fillStyle = 'rgba(120,255,170,' + .16 * al + ')'; c2.beginPath(); c2.arc(x, y, b.s * 3.2, 0, 6.3); c2.fill();
        c2.fillStyle = 'rgba(225,255,236,' + .95 * al + ')'; c2.beginPath(); c2.arc(x, y, b.s, 0, 6.3); c2.fill(); return true;
      });
      c2.globalCompositeOperation = 'source-over';
    }
    function flat() {
      c2.save(); c2.translate(cur.x, cur.y); var s = Math.cos(spin); c2.beginPath(); c2.arc(0, 0, cur.r, 0, 6.3); c2.fillStyle = '#0B7A2B'; c2.fill(); c2.scale(Math.max(.08, Math.abs(s)), 1); c2.drawImage(img, -cur.r, -cur.r, cur.r * 2, cur.r * 2); c2.restore();
    }
    function frame(now) {
      if (dead) return; raf = 0; if (last && now - last < 400) { sum += now - last; count++; } if (count === 40) { if (sum / count > 42) { slow++; if (slow === 1) K = .7; else if (slow === 2) K = .45; else if (gl) { gl = null; glc.style.display = 'none'; K = 1; } } count = sum = 0; } var dt = Math.min(.05, (now - last) / 1000 || .016); last = now; size(); var g = target();
      if (g && W) {
        if (!cur || calm.matches) cur = { x: g.x, y: g.y, r: g.r, e: g.e, d: g.d };
        if (cur.s !== undefined) cur.y -= g.s - cur.s; cur.s = g.s;
        var f = 1 - Math.exp(-dt * 4.2); ['x', 'y', 'r', 'e', 'd'].forEach(function (k) { cur[k] += (g[k] - cur[k]) * f; });
        if (calm.matches) spin = -.25; else if (cur.e > .15) spin += dt * (1 + 4.6 * cur.e); else { var rest = Math.round(spin / Math.PI) * Math.PI + .42 * Math.sin(now / 1700); spin += (rest - spin) * (1 - Math.exp(-dt * 2.4)); }
        var T = calm.matches ? 2 : now / 1000, _f = floorY = cur.y + cur.r * 1.16;
        if (gl) { gl.viewport(0, 0, glc.width, glc.height); gl.uniform2f(U.R, glc.width, glc.height); gl.uniform2f(U.C, cur.x * K, cur.y * K); gl.uniform1f(U.r, cur.r * K); gl.uniform1f(U.T, T); gl.uniform1f(U.E, cur.e); gl.uniform1f(U.S, spin); gl.uniform1f(U.F, floorY * K); gl.uniform1f(U.D, cur.d); gl.drawArrays(gl.TRIANGLES, 0, 3); }
        flow(now / 1000, dt); if (!gl) flat();
      }
      if (!calm.matches && seen) raf = requestAnimationFrame(frame); else if (!g) setTimeout(kick, 120);
    }
    function kick() { if (!raf && !dead && img) raf = requestAnimationFrame(frame); }
    var io = window.IntersectionObserver ? new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; if (seen) kick(); }) : null; if (io) io.observe(root);
    var ro = window.ResizeObserver ? new ResizeObserver(kick) : null; if (ro) ro.observe(root); calm.addEventListener('change', kick);
    fetch(logoUrl).then(function (x) { return x.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (b) { if (dead) return; img = b; init(); kick(); }).catch(function (e) { console.warn('orb logo', e.message); });
    return {
      set: function (o) { if (o.burst && !calm.matches) burst = 1; for (var k in o) if (k !== 'burst') goal[k] = o[k]; setTimeout(kick, 30); },
      destroy: function () { dead = true; cancelAnimationFrame(raf); if (io) io.disconnect(); if (ro) ro.disconnect(); calm.removeEventListener('change', kick); var x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    };
  }
