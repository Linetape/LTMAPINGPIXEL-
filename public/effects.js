/* LTPIXEL - motor de efeitos e patch (usado pelo servidor e pela interface) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelFX = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------- ajudantes disponíveis nos efeitos como h.xxx ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fract(v) { return v - Math.floor(v); }
  function hash(a, b) { var s = Math.sin(a * 127.1 + (b || 0) * 311.7) * 43758.5453; return s - Math.floor(s); }
  function noise(x, y) {
    y = y || 0;
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function hsv(h, s, v) {
    h = fract(h) * 6; if (s === undefined) s = 1; if (v === undefined) v = 1;
    var i = Math.floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f)), r, g, b;
    if (i === 0) { r = v; g = t; b = p; } else if (i === 1) { r = q; g = v; b = p; }
    else if (i === 2) { r = p; g = v; b = t; } else if (i === 3) { r = p; g = q; b = v; }
    else if (i === 4) { r = t; g = p; b = v; } else { r = v; g = p; b = q; }
    return [r * 255, g * 255, b * 255];
  }
  function mix(a, b, k) { k = clamp(k, 0, 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function scale(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
  function tri(v) { v = fract(v); return v < 0.5 ? v * 2 : 2 - v * 2; }
  function pulse(d, w) { return clamp(1 - Math.abs(d) / w, 0, 1); }
  var H = { clamp: clamp, fract: fract, hash: hash, noise: noise, hsv: hsv, mix: mix, scale: scale, tri: tri, pulse: pulse };

  // ---------- efeitos prontos ----------
  // Cada efeito é o corpo de uma função que roda para cada pixel e devolve [r,g,b] (0-255).
  var DEFAULTS = { speed: 1, size: 0.3, c1: '#00b4ff', c2: '#000000', rot: 0, map: 'xy' };
  var BUILTIN = [
    { id: 'solid', name: 'Cor sólida', code: 'return c1;', d: { c1: '#ffffff' } },
    { id: 'rainbow', name: 'Arco-íris', code: 'return h.hsv(x/(size*3+0.1) - t*0.3, 1, 1);' },
    { id: 'rainbowRadial', name: 'Arco-íris radial', code: 'var d = hypot(x-0.5, y-0.5);\nreturn h.hsv(d/(size*2+0.1) - t*0.3, 1, 1);' },
    { id: 'colorCycle', name: 'Troca de cor', code: 'return h.hsv(t*0.1, 1, 1);' },
    { id: 'chase', name: 'Chase', code: 'var w = size + 0.02;\nreturn h.fract((x - t*0.3)/(w*2)) < 0.5 ? c1 : c2;' },
    { id: 'theater', name: 'Teatro', code: 'var m = max(2, round(size*10));\nreturn ((i + floor(t*6)) % m === 0) ? c1 : c2;', d: { c1: '#ffd27a' } },
    { id: 'comet', name: 'Cometa', code: 'var d = h.fract(t*0.3 - x);\nvar k = pow(max(0, 1 - d/(size+0.02)), 2);\nreturn h.mix(c2, c1, k);' },
    { id: 'scanner', name: 'Scanner', code: 'var pos = h.tri(t*0.25);\nvar k = h.pulse(x - pos, size*0.5 + 0.02);\nreturn h.mix(c2, c1, k*k);', d: { c1: '#ff0000' } },
    { id: 'wave', name: 'Onda', code: 'var k = 0.5 + 0.5*sin((x/(size+0.05) - t)*PI);\nreturn h.mix(c2, c1, k);' },
    { id: 'wave2d', name: 'Onda 2D', code: 'var yy = 0.5 + 0.3*sin((x*3 - t)*2);\nvar k = h.pulse(y - yy, size*0.3 + 0.03);\nreturn h.mix(c2, c1, k);' },
    { id: 'gradient', name: 'Gradiente', code: 'var k = h.tri(x/(size*2+0.2) - t*0.2);\nreturn h.mix(c1, c2, k);', d: { c2: '#ff00aa' } },
    { id: 'breathe', name: 'Respiração', code: 'var k = 0.5 - 0.5*cos(t*1.5);\nreturn h.mix(c2, c1, k);' },
    { id: 'strobe', name: 'Strobo', code: 'return h.fract(t*3) < (0.1 + size*0.5) ? c1 : c2;', d: { c1: '#ffffff' } },
    { id: 'wipe', name: 'Wipe', code: 'var ph = h.fract(t*0.25)*2;\nvar edge = ph < 1 ? ph : ph - 1;\nreturn ((ph < 1) === (x < edge)) ? c1 : c2;', d: { c2: '#ff00aa' } },
    { id: 'plasma', name: 'Plasma', code: 'var s = 0.3 + size;\nvar v = sin(x*10*s + t) + sin(y*10*s - t*0.7) + sin((x+y)*10*s + t*0.5) + sin(hypot(x-0.5, y-0.5)*14*s - t);\nreturn h.hsv(v*0.125 + t*0.05, 1, 1);' },
    { id: 'fire', name: 'Fogo', code: 'var s = 2 + size*8;\nvar nz = h.noise(x*s*2, y*s + t*1.5);\nvar heat = h.clamp(nz*1.3 + (y-0.6)*1.2, 0, 1)*3;\nreturn [h.clamp(heat,0,1)*255, h.clamp(heat-1,0,1)*255, h.clamp(heat-2,0,1)*255];' },
    { id: 'clouds', name: 'Nuvens', code: 'var s = 1 + size*6;\nvar k = h.noise(x*s + t*0.3, y*s - t*0.2);\nreturn h.mix(c2, c1, k*k*1.5);' },
    { id: 'aurora', name: 'Aurora', code: 'var s = 1 + size*5;\nvar k = h.noise(x*s + t*0.2, y*s + t*0.15);\nreturn h.hsv(0.3 + k*0.5, 1, 0.3 + k*0.7);' },
    { id: 'twinkle', name: 'Estrelas', code: 'var o = h.hash(i, 7)*10;\nvar slot = floor(t*2 + o);\nvar k = h.hash(i, slot) > (0.95 - size*0.5) ? sin(h.fract(t*2 + o)*PI) : 0;\nreturn h.mix(c2, c1, k);', d: { c1: '#ffffff' } },
    { id: 'sparkle', name: 'Brilho', code: 'return h.hash(i, floor(t*20)) > 0.97 - size*0.1 ? [255,255,255] : c1;' },
    { id: 'confetti', name: 'Confete', code: 'var slot = floor(t*4);\nreturn h.hash(i, slot) > 0.85 - size*0.3 ? h.hsv(h.hash(i, slot+9), 1, 1) : c2;' },
    { id: 'rain', name: 'Chuva Matrix', code: 'var col = floor(x*(8 + size*40));\nvar sp = 0.3 + h.hash(col, 1)*0.7;\nvar head = h.fract(t*0.4*sp + h.hash(col, 2));\nvar k = pow(max(0, 1 - h.fract(head - y)*2.5), 3);\nreturn h.mix(c2, c1, k);', d: { c1: '#00ff55' } },
    { id: 'ripple', name: 'Ondas radiais', code: 'var d = hypot(x-0.5, y-0.5);\nvar k = 0.5 + 0.5*sin((d/(size*0.5+0.05) - t*2)*PI);\nreturn h.mix(c2, c1, k*k);' },
    { id: 'spiral', name: 'Espiral', code: 'var a = atan2(y-0.5, x-0.5)/(2*PI);\nvar d = hypot(x-0.5, y-0.5);\nreturn h.hsv(a + d/(size+0.1) - t*0.3, 1, 1);' },
    { id: 'checker', name: 'Xadrez', code: 'var s = 2 + round(size*14);\nreturn ((floor(x*s) + floor(y*s) + floor(t)) % 2) ? c1 : c2;' },
    { id: 'bars', name: 'Barras VU', code: 'var col = floor(x*(4 + size*20));\nvar hgt = h.noise(col*1.7, t*1.5);\nreturn (1-y) < hgt ? h.hsv(0.33 - (1-y)*0.33, 1, 1) : c2;' },
    { id: 'police', name: 'Polícia', code: 'var side = x < 0.5, ph = floor(t*8) % 8;\nvar on = (side ? ph < 4 : ph >= 4) && ph % 2 === 0;\nreturn on ? (side ? c1 : c2) : [0,0,0];', d: { c1: '#ff0000', c2: '#0030ff' } }
  ];

  var PRELUDE = 'var x=p.x,y=p.y,u=p.u,i=p.i,n=p.n,t=p.t,c1=p.c1,c2=p.c2,size=p.size,f=p.f,fi=p.fi,fn=p.fn;' +
    'var sin=Math.sin,cos=Math.cos,tan=Math.tan,abs=Math.abs,floor=Math.floor,ceil=Math.ceil,round=Math.round,' +
    'min=Math.min,max=Math.max,pow=Math.pow,sqrt=Math.sqrt,hypot=Math.hypot,atan2=Math.atan2,exp=Math.exp,PI=Math.PI;\n';
  function compile(code) { return new Function('p', 'h', PRELUDE + code); }

  function hex(c) {
    if (Array.isArray(c)) return c;
    var m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''));
    if (!m) return [255, 255, 255];
    var v = parseInt(m[1], 16);
    return [v >> 16 & 255, v >> 8 & 255, v & 255];
  }
  function allEffects(project) { return BUILTIN.concat(project.customEffects || []); }
  function findEffect(project, id) {
    var l = allEffects(project);
    for (var k = 0; k < l.length; k++) if (l[k].id === id) return l[k];
    return BUILTIN[1];
  }
  function paramsFor(project, id) {
    var e = findEffect(project, id), o = {}, k, src = [DEFAULTS, e.d || {}, (project.fxParams || {})[e.id] || {}];
    for (var s = 0; s < src.length; s++) for (k in src[s]) o[k] = src[s][k];
    return o;
  }
  function prep(prm) {
    return { speed: +prm.speed || 0, size: clamp(+prm.size || 0, 0, 1), c1: hex(prm.c1), c2: hex(prm.c2), rot: (+prm.rot || 0) % 360, map: prm.map || 'xy' };
  }

  // ---------- cena: todos os pixels do patch, normalizados em 0..1 ----------
  function buildScene(fixtures) {
    var n = 0, a, b, f;
    for (a = 0; a < fixtures.length; a++) n += (fixtures[a].pixels || []).length;
    var s = { n: n, WX: new Float32Array(n), WY: new Float32Array(n), X: new Float32Array(n), Y: new Float32Array(n), U: new Float32Array(n), F: new Int32Array(n), FI: new Int32Array(n), FN: new Int32Array(n) };
    var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity, k = 0;
    for (a = 0; a < fixtures.length; a++) {
      f = fixtures[a].pixels || [];
      for (b = 0; b < f.length; b++, k++) {
        var px = +f[b][0] || 0, py = +f[b][1] || 0;
        s.WX[k] = px; s.WY[k] = py; s.F[k] = a; s.FI[k] = b; s.FN[k] = f.length; s.U[k] = f.length > 1 ? b / (f.length - 1) : 0;
        if (px < minx) minx = px; if (px > maxx) maxx = px; if (py < miny) miny = py; if (py > maxy) maxy = py;
      }
    }
    var w = maxx - minx, hh = maxy - miny, span = Math.max(w, hh) || 1;
    for (k = 0; k < n; k++) {
      s.X[k] = (s.WX[k] - minx) / span + (1 - w / span) / 2;
      s.Y[k] = (s.WY[k] - miny) / span + (1 - hh / span) / 2;
    }
    return s;
  }

  var PX = { x: 0, y: 0, u: 0, i: 0, n: 0, t: 0, c1: null, c2: null, size: 0, f: 0, fi: 0, fn: 0 };
  function render(s, fn, prm, phase, out) {
    var p = PX, n = s.n, x, y, c, k, o;
    p.n = n; p.t = phase; p.c1 = prm.c1; p.c2 = prm.c2; p.size = prm.size;
    for (k = 0; k < n; k++) {
      if (prm.map === 'linear') { x = s.U[k]; y = 0.5; }
      else if (prm.map === 'global') { x = n > 1 ? k / (n - 1) : 0; y = 0.5; }
      else { x = s.X[k]; y = s.Y[k]; }
      if (prm.rot === 180) { x = 1 - x; y = 1 - y; }
      else if (prm.rot === 90) { o = x; x = y; y = 1 - o; }
      else if (prm.rot === 270) { o = x; x = 1 - y; y = o; }
      p.x = x; p.y = y; p.u = s.U[k]; p.i = k; p.f = s.F[k]; p.fi = s.FI[k]; p.fn = s.FN[k];
      c = fn(p, H); o = k * 3;
      if (c) { out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; } else { out[o] = out[o + 1] = out[o + 2] = 0; }
    }
    return out;
  }

  // ---------- geração dos pixels de cada elemento ----------
  function resample(pts, n, closed) {
    if (!pts || !pts.length || n < 1) return [];
    var P = closed ? pts.concat([pts[0]]) : pts, L = [0], k, total = 0;
    for (k = 1; k < P.length; k++) { total += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); L.push(total); }
    var out = [], steps = closed ? n : Math.max(1, n - 1), seg = 1;
    for (k = 0; k < n; k++) {
      var d = total * k / steps;
      while (seg < P.length - 1 && L[seg] < d) seg++;
      var l0 = L[seg - 1] || 0, l1 = L[seg] || 0, r = l1 > l0 ? (d - l0) / (l1 - l0) : 0;
      var a = P[seg - 1] || P[0], b = P[seg] || P[0];
      out.push([+(a[0] + (b[0] - a[0]) * r).toFixed(3), +(a[1] + (b[1] - a[1]) * r).toFixed(3)]);
    }
    return out;
  }
  function genPixels(f) {
    var g = f.geom || {}, out = [];
    if (f.kind === 'matrix') {
      var cols = clamp(Math.round(+g.cols || 1), 1, 500), rows = clamp(Math.round(+g.rows || 1), 1, 500), sp = +g.sp || 1;
      var horiz = g.dir !== 'V', outer = horiz ? rows : cols, inner = horiz ? cols : rows, c = g.corner || 'TL';
      for (var a = 0; a < outer; a++) for (var b = 0; b < inner; b++) {
        var bb = (g.zig && a % 2) ? inner - 1 - b : b, col = horiz ? bb : a, row = horiz ? a : bb;
        if (c.charAt(1) === 'R') col = cols - 1 - col;
        if (c.charAt(0) === 'B') row = rows - 1 - row;
        out.push([+(g.x + col * sp).toFixed(3), +(g.y + row * sp).toFixed(3)]);
      }
    } else out = resample(g.pts || [], clamp(Math.round(+f.count || 1), 1, 20000), !!g.closed);
    if (f.reverse) out.reverse();
    return out;
  }

  // ---------- endereçamento: pixel -> universo/canal ----------
  function cpp(f) { return (f.order || 'RGB').length; }
  function locate(f, k) { // devolve [universos a partir do inicial, canal (0-511)]
    var c = cpp(f), ch = clamp(Math.round(+f.channel || 1), 1, 512) - 1, first = Math.floor((512 - ch) / c), per = Math.floor(512 / c);
    if (k < first) return [0, ch + k * c];
    k -= first; return [1 + Math.floor(k / per), (k % per) * c];
  }
  function span(f) {
    var n = (f.pixels || []).length;
    if (!n) return { universes: 0, last: [0, 0] };
    var l = locate(f, n - 1);
    return { universes: l[0] + 1, last: [l[0], l[1] + cpp(f)] };
  }

  // ---------- mesa ao vivo: 2 decks (A/B), camadas, fade entre cenas e crossfader ----------
  var BLENDS = ['normal', 'add', 'multiply', 'screen', 'max', 'min', 'sub'];
  var FADES = ['cross', 'white', 'black', 'wipe'];
  var STORAGES = 8, PER = 16, PLACES = STORAGES * PER;
  function blendInto(dst, src, n3, op, mode) {
    var i, d, s, r;
    for (i = 0; i < n3; i++) {
      d = dst[i]; s = src[i];
      if (mode === 'add') r = d + s; else if (mode === 'multiply') r = d * s / 255; else if (mode === 'screen') r = 255 - (255 - d) * (255 - s) / 255;
      else if (mode === 'max') r = d > s ? d : s; else if (mode === 'min') r = d < s ? d : s; else if (mode === 'sub') r = d - s; else r = s;
      dst[i] = d + (r - d) * op;
    }
  }
  function Mixer() {
    this.scene = buildScene([]); this.x = 0; this.target = null; this.rate = 0; this.fadeType = 'cross'; this.cache = {}; this.cacheN = 0;
    this.d = { A: { cur: null, prev: null, f: 1, ft: 0, sub: 1, speed: 1 }, B: { cur: null, prev: null, f: 1, ft: 0, sub: 1, speed: 1 } };
    this.alloc();
  }
  Mixer.prototype.alloc = function () { var n = this.scene.n * 3; this.A = new Uint8ClampedArray(n); this.B = new Uint8ClampedArray(n); this.out = new Uint8ClampedArray(n); this.tmp = new Uint8ClampedArray(n); this.prevBuf = new Uint8ClampedArray(n); };
  Mixer.prototype.setScene = function (s) { this.scene = s; this.alloc(); };
  Mixer.prototype.code = function (code) {
    var c = this.cache[code]; if (c) return c;
    if (this.cacheN > 200) { this.cache = {}; this.cacheN = 0; }
    try { c = { fn: compile(code), err: '' }; } catch (e) { c = { fn: null, err: String(e.message) }; }
    this.cache[code] = c; this.cacheN++; return c;
  };
  Mixer.prototype.setDeck = function (side, spec, fadeTime) {
    var d = this.d[side], old = d.cur, self = this;
    if (!spec) { if (old) { d.prev = old; d.cur = null; d.f = fadeTime > 0 ? 0 : 1; d.ft = fadeTime; } return; }
    d.sub = spec.sub; d.speed = spec.speed;
    var same = !!old && old.key === spec.key;
    var pl = { key: spec.key, layers: spec.layers.map(function (l, i) {
      var c = self.code(l.code);
      return { fn: c.fn, err: c.err, prm: prep(l.prm), op: clamp(+l.op, 0, 1), blend: l.blend, on: l.on !== false, phase: same && old.layers[i] ? old.layers[i].phase : 0 };
    }) };
    d.cur = pl;
    if (!same) { d.prev = old; d.f = (fadeTime > 0 && old) ? 0 : 1; d.ft = fadeTime; }
  };
  Mixer.prototype.setX = function (x, to, time) {
    if (to === null || to === undefined) { this.x = clamp(+x || 0, 0, 1); this.target = null; }
    else if (!(time > 0)) { this.x = clamp(+to, 0, 1); this.target = null; }
    else { this.target = clamp(+to, 0, 1); this.rate = 1 / time; }
  };
  Mixer.prototype.renderPlace = function (pl, dt, speed, buf) {
    buf.fill(0); if (!pl) return;
    for (var i = 0; i < pl.layers.length; i++) {
      var l = pl.layers[i]; if (!l.fn || !l.on) continue;
      l.phase += dt * l.prm.speed * speed;
      try { render(this.scene, l.fn, l.prm, l.phase, this.tmp); blendInto(buf, this.tmp, buf.length, l.op, l.blend); }
      catch (e) { l.err = String(e.message); l.fn = null; }
    }
  };
  Mixer.prototype.renderDeck = function (side, dt) {
    var d = this.d[side], buf = this[side], i, n = buf.length, p = this.prevBuf;
    this.renderPlace(d.cur, dt, d.speed, buf);
    if (d.f < 1) {
      d.f += d.ft > 0 ? dt / d.ft : 1;
      if (d.f >= 1) { d.f = 1; d.prev = null; }
      else { this.renderPlace(d.prev, dt, d.speed, p); for (i = 0; i < n; i++) buf[i] = p[i] + (buf[i] - p[i]) * d.f; }
    }
    if (d.sub < 1) for (i = 0; i < n; i++) buf[i] = buf[i] * d.sub;
  };
  Mixer.prototype.frame = function (dt, all) {
    if (this.target !== null) {
      var dir = this.target > this.x ? 1 : -1; this.x += dir * this.rate * dt;
      if ((dir > 0 && this.x >= this.target) || (dir < 0 && this.x <= this.target)) { this.x = this.target; this.target = null; }
    }
    var x = this.x, A = this.A, B = this.B, o = this.out, n = o.length, i, k, t = this.fadeType;
    if (all || x < 1) this.renderDeck('A', dt); else A.fill(0);
    if (all || x > 0) this.renderDeck('B', dt); else B.fill(0);
    if (x <= 0) o.set(A); else if (x >= 1) o.set(B);
    else if (t === 'white' || t === 'black') {
      var mid = t === 'white' ? 255 : 0;
      if (x < 0.5) { k = x * 2; for (i = 0; i < n; i++) o[i] = A[i] + (mid - A[i]) * k; }
      else { k = (x - 0.5) * 2; for (i = 0; i < n; i++) o[i] = mid + (B[i] - mid) * k; }
    } else if (t === 'wipe') {
      var X = this.scene.X, src; for (i = 0; i < n; i += 3) { src = X[i / 3] < x ? B : A; o[i] = src[i]; o[i + 1] = src[i + 1]; o[i + 2] = src[i + 2]; }
    } else for (i = 0; i < n; i++) o[i] = A[i] + (B[i] - A[i]) * x;
    return o;
  };
  Mixer.prototype.errors = function () {
    var out = [], d = this.d;
    ['A', 'B'].forEach(function (s) { if (d[s].cur) d[s].cur.layers.forEach(function (l, i) { if (l.err) out.push('Deck ' + s + ', camada ' + (i + 1) + ': ' + l.err); }); });
    return out.join(' | ');
  };

  function newPlace(e, prm) { return { name: e.name, layers: [{ fx: e.id, prm: prm || {}, op: 1, blend: 'normal', on: true }] }; }
  function ensureLive(p) { // cria a mesa ao vivo em projetos novos ou antigos
    var lv = p.live, k, s;
    if (!lv || !lv.places) {
      lv = p.live = { places: { A: [], B: [] }, cur: { A: 0, B: 0 }, storage: { A: 0, B: 0 }, x: 0, fadeTime: 2, fadeType: 'cross', auto: true, sub: { A: 1, B: 1 }, speed: { A: 1, B: 1 } };
      for (k = 0; k < BUILTIN.length; k++) { if (k < PER) lv.places.A[k] = newPlace(BUILTIN[k]); else lv.places.B[k - PER] = newPlace(BUILTIN[k]); }
      if (p.fx && p.fx.id && p.fx.id !== 'rainbow') { // projeto antigo: o efeito que estava ativo vai para a primeira cena do deck A
        var e = findEffect(p, p.fx.id); lv.places.A[0] = newPlace(e, (p.fxParams || {})[e.id]);
      } else lv.cur.A = 1;
    }
    for (s = 0; s < 2; s++) { var side = s ? 'B' : 'A', arr = lv.places[side] || (lv.places[side] = []); for (k = 0; k < PLACES; k++) if (!arr[k] || !arr[k].layers || !arr[k].layers.length) arr[k] = null; arr.length = PLACES; }
    lv.cur = lv.cur || { A: 0, B: 0 }; lv.storage = lv.storage || { A: 0, B: 0 }; lv.sub = lv.sub || { A: 1, B: 1 }; lv.speed = lv.speed || { A: 1, B: 1 };
    if (FADES.indexOf(lv.fadeType) < 0) lv.fadeType = 'cross';
    lv.fadeTime = clamp(+lv.fadeTime || 0, 0, 60); lv.x = clamp(+lv.x || 0, 0, 1);
    return p;
  }
  function deckSpec(p, side) {
    var lv = p.live, idx = lv.cur[side], pl = lv.places[side][idx]; if (!pl) return null;
    return { key: side + idx, sub: clamp(+lv.sub[side], 0, 1), speed: clamp(+lv.speed[side], 0, 10), layers: pl.layers.map(function (l) {
      var e = findEffect(p, l.fx), prm = {}, k, src = [DEFAULTS, e.d || {}, l.prm || {}];
      for (var s = 0; s < 3; s++) for (k in src[s]) prm[k] = src[s][k];
      return { code: String(e.code || ''), prm: prm, op: l.op == null ? 1 : l.op, blend: BLENDS.indexOf(l.blend) < 0 ? 'normal' : l.blend, on: l.on !== false };
    }) };
  }

  return { H: H, BUILTIN: BUILTIN, DEFAULTS: DEFAULTS, compile: compile, hex: hex, allEffects: allEffects, findEffect: findEffect, paramsFor: paramsFor, prep: prep,
    buildScene: buildScene, render: render, resample: resample, genPixels: genPixels, cpp: cpp, locate: locate, span: span,
    ORDERS: ['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR', 'RGBW', 'GRBW'],
    Mixer: Mixer, BLENDS: BLENDS, FADES: FADES, STORAGES: STORAGES, PER: PER, ensureLive: ensureLive, deckSpec: deckSpec, newPlace: newPlace };
});
