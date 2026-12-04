/* LTPIXEL - servidor Art-Net + interface web. Sem dependências: basta ter o Node.js instalado.
   Uso:  node server.js          (interface só neste computador)
         node server.js --lan    (interface também acessível por celular/tablet na mesma rede) */
'use strict';
const dgram = require('dgram'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const FX = require('./public/effects.js');

const LAN = process.argv.includes('--lan');
const HTTP_PORT = process.env.PORT !== undefined && process.env.PORT !== '' ? +process.env.PORT : 8080;
const ARTNET = 6454;
const HEAD = Buffer.from('Art-Net\0');
const PROJECT_FILE = path.join(process.env.PIXEL_DATA_DIR || __dirname, 'projeto.json'); // no programa de janela, fica na pasta de dados do usuário
const PUBLIC = path.join(__dirname, 'public');

// ---------------- projeto ----------------
function blankProject() {
  return { fixtures: [], manualNodes: [], customEffects: [], fx: { id: 'rainbow' }, fxParams: {},
    master: { brightness: 1, blackout: false, output: true, fps: 40, gamma: 1, sync: false }, canvas: { w: 64, h: 36 }, highlight: null };
}
function normalize(p) {
  const b = blankProject(); p = (p && typeof p === 'object') ? p : {};
  for (const k of ['fixtures', 'manualNodes', 'customEffects']) if (!Array.isArray(p[k])) p[k] = [];
  p.fx = Object.assign(b.fx, p.fx); p.fxParams = p.fxParams || {};
  p.master = Object.assign(b.master, p.master); p.canvas = Object.assign(b.canvas, p.canvas);
  FX.ensureLive(p);
  if (p.highlight === undefined) p.highlight = null;
  return p;
}
let project = normalize(blankProject());
try { project = normalize(JSON.parse(fs.readFileSync(PROJECT_FILE, 'utf8'))); } catch (e) { /* primeiro uso */ }
let saveTimer = null;
function saveProject() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(PROJECT_FILE, JSON.stringify(project), () => {}), 400);
}

// ---------------- log ----------------
const logs = [];
function log(msg) { logs.push({ t: Date.now(), msg }); if (logs.length > 60) logs.shift(); console.log(new Date().toLocaleTimeString() + '  ' + msg); }

// ---------------- rede ----------------
const ipNum = ip => String(ip).split('.').reduce((a, o) => (a * 256 + (+o & 255)), 0) >>> 0;
const numIp = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255].join('.');
const validIp = ip => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(String(ip || '')) && String(ip).split('.').every(o => +o <= 255);
function interfaces() {
  const out = [], ifs = os.networkInterfaces();
  for (const name in ifs) for (const a of ifs[name]) {
    if (a.family !== 'IPv4' || a.internal) continue;
    out.push({ name, ip: a.address, mask: a.netmask, broadcast: numIp((ipNum(a.address) | (~ipNum(a.netmask) >>> 0)) >>> 0) });
  }
  return out;
}
function broadcastTargets() { const l = interfaces().map(i => i.broadcast); return l.length ? [...new Set(l)] : ['255.255.255.255']; }

let sock = null, bound = false;
function openSocket(port) {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  s.on('message', onMessage);
  s.on('error', err => {
    if (!sock && port === ARTNET) { log('Porta 6454 ocupada por outro programa Art-Net (' + err.code + '). A saída funciona, mas a descoberta pode falhar: feche o outro programa.'); try { s.close(); } catch (e) {} openSocket(0); }
    else log('Erro de rede: ' + err.message);
  });
  s.bind(port, () => { try { s.setBroadcast(true); } catch (e) {} sock = s; bound = port === ARTNET; if (bound) log('Art-Net ouvindo na porta 6454'); poll(); });
}
function send(buf, ip) { if (sock) sock.send(buf, 0, buf.length, ARTNET, ip, () => {}); }
function header(len, opcode) { const b = Buffer.alloc(len); HEAD.copy(b); b.writeUInt16LE(opcode, 8); b[10] = 0; b[11] = 14; return b; }

// ---------------- descoberta: ArtPoll / ArtPollReply ----------------
const nodes = new Map();
function poll(extraIp) {
  const b = header(14, 0x2000); b[12] = 0x02; b[13] = 0;
  const targets = new Set(broadcastTargets().concat(['255.255.255.255']));
  for (const m of project.manualNodes) if (validIp(m.ip)) targets.add(m.ip);
  if (extraIp && validIp(extraIp)) targets.add(extraIp);
  for (const ip of targets) send(b, ip);
}
const str = (b, o, n) => { const s = b.subarray(o, o + n); const z = s.indexOf(0); return s.subarray(0, z < 0 ? n : z).toString('latin1').trim(); };
function onMessage(b, rinfo) {
  if (b.length < 12 || b.compare(HEAD, 0, 8, 0, 8) !== 0) return;
  const op = b.readUInt16LE(8);
  if (op === 0x2100 && b.length >= 190) {
    const g = i => b[i] || 0;
    const bindIndex = g(211), key = rinfo.address + '#' + bindIndex;
    const net = g(18) & 0x7f, sub = g(19) & 0x0f, numPorts = Math.min(4, (g(172) << 8) | g(173));
    const n = { key, ip: rinfo.address, reportedIp: [g(10), g(11), g(12), g(13)].join('.'), bindIndex, net, sub, numPorts,
      shortName: str(b, 26, 18), longName: str(b, 44, 64), report: str(b, 108, 64), fw: g(16) + '.' + g(17),
      portTypes: [g(174), g(175), g(176), g(177)], swIn: [g(186), g(187), g(188), g(189)], swOut: [g(190), g(191), g(192), g(193)],
      mac: [201, 202, 203, 204, 205, 206].map(i => g(i).toString(16).padStart(2, '0')).join(':'),
      dhcp: !!(g(212) & 0x02), dhcpCapable: !!(g(212) & 0x04), lastSeen: Date.now() };
    n.universes = []; for (let k = 0; k < numPorts; k++) n.universes.push((net << 8) | (sub << 4) | (n.swOut[k] & 0x0f));
    if (!nodes.has(key)) log('Encontrado: ' + (n.shortName || 'sem nome') + ' em ' + n.ip + (bindIndex > 1 ? ' (bloco ' + bindIndex + ')' : ''));
    nodes.set(key, n);
  } else if (op === 0xF900 && b.length >= 24) {
    log('Resposta de IP de ' + rinfo.address + ': IP ' + [b[16], b[17], b[18], b[19]].join('.') + ' máscara ' + [b[20], b[21], b[22], b[23]].join('.') + ((b[30] & 0x40) ? ' (DHCP)' : ''));
  }
}
setInterval(poll, 3000);

// ---------------- configuração: ArtAddress / ArtIpProg ----------------
function sendAddress(ip, o) {
  const b = header(107, 0x6000);
  b[12] = o.net == null ? 0x7f : 0x80 | (o.net & 0x7f);
  b[13] = o.bindIndex || 0;
  if (o.shortName) b.write(String(o.shortName).slice(0, 17), 14, 'latin1');
  if (o.longName) b.write(String(o.longName).slice(0, 63), 32, 'latin1');
  for (let k = 0; k < 4; k++) {
    b[96 + k] = 0x7f;
    const v = o.swOut && o.swOut[k];
    b[100 + k] = (v == null || v === '') ? 0x7f : 0x80 | (v & 0x0f);
  }
  b[104] = o.sub == null ? 0x7f : 0x80 | (o.sub & 0x0f);
  b[105] = 0xff; b[106] = o.command || 0;
  send(b, ip);
}
function sendIpProg(ip, o) {
  const b = header(34, 0xF800);
  let cmd = 0x80;
  if (o.dhcp) cmd |= 0x40;
  else {
    if (validIp(o.newIp)) { cmd |= 0x04; b.writeUInt32BE(ipNum(o.newIp), 16); }
    if (validIp(o.mask)) { cmd |= 0x02; b.writeUInt32BE(ipNum(o.mask), 20); }
    if (validIp(o.gateway)) { cmd |= 0x10; b.writeUInt32BE(ipNum(o.gateway), 26); }
  }
  b[14] = cmd; b[24] = 0x19; b[25] = 0x36;
  send(b, ip);
}
function planUniverses(keys, start) {
  let u = Math.max(0, start | 0); const plan = [];
  for (const key of keys) {
    const n = nodes.get(key); if (!n) continue;
    const ports = Math.max(1, Math.min(4, n.numPorts));
    let moved = false;
    if ((u & 15) + ports > 16) { u = (u + 16) & ~15; moved = true; } // as portas de um mesmo bloco dividem Net/Sub-net
    if (u + ports - 1 > 32767) break;
    const swOut = []; for (let k = 0; k < ports; k++) swOut.push((u & 15) + k);
    plan.push({ key, ip: n.ip, bindIndex: n.bindIndex, name: n.shortName, start: u, end: u + ports - 1, net: u >> 8, sub: (u >> 4) & 15, swOut, moved });
    u += ports;
  }
  return plan;
}

// ---------------- motor de efeitos (isolado em vm) ----------------
const sandbox = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(PUBLIC, 'effects.js'), 'utf8'), sandbox);
vm.runInContext(`
  var __m = new PixelFX.Mixer();
  function __load(json) { var o = JSON.parse(json); __m.setScene(PixelFX.buildScene(o.pixels)); __m.fadeType = o.fadeType; __m.setDeck('A', o.A, o.fade); __m.setDeck('B', o.B, o.fade); return __m.scene.n; }
  function __xf(x, to, time) { __m.setX(x, to, time); }
  function __frame(dt) { return __m.frame(dt, false); }
  function __info() { return JSON.stringify({ err: __m.errors(), x: __m.x }); }
`, sandbox);
const frameScript = new vm.Script('__frame(__dt)'), infoScript = new vm.Script('__info()');

let pixelMap = [], packets = [], sceneN = 0, fxError = '', liveX = 0, gammaLut = null, lastTick = Date.now(), xInit = false;
let highlightRange = null;
function loadMixer(empty) {
  const lv = project.live;
  sandbox.__json = JSON.stringify({ pixels: project.fixtures.map(f => ({ pixels: f.pixels || [] })), fadeType: lv.fadeType, fade: lv.auto ? +lv.fadeTime || 0 : 0,
    A: empty ? null : FX.deckSpec(project, 'A'), B: empty ? null : FX.deckSpec(project, 'B') });
  sceneN = vm.runInContext('__load(__json)', sandbox, { timeout: 3000 });
}
function setX(x, to, time) { sandbox.__x = +x || 0; sandbox.__to = to == null ? null : +to; sandbox.__time = +time || 0; vm.runInContext('__xf(__x, __to, __time)', sandbox, { timeout: 1000 }); }
function rebuild() {
  const fixtures = project.fixtures;
  try { loadMixer(false); fxError = ''; } catch (e) { fxError = e.message; }
  if (!xInit) { xInit = true; setX(project.live.x); }

  const byKey = new Map(); pixelMap = []; highlightRange = null;
  fixtures.forEach(f => {
    const ip = validIp(f.ip) ? f.ip : '', u0 = Math.max(0, Math.min(32767, +f.universe | 0)), order = FX.ORDERS.includes(f.order) ? f.order : 'RGB';
    if (project.highlight && f.id === project.highlight) highlightRange = [pixelMap.length, pixelMap.length + (f.pixels || []).length];
    (f.pixels || []).forEach((_, k) => {
      const l = FX.locate(f, k), uni = u0 + l[0], key = ip + '|' + uni;
      let p = byKey.get(key);
      if (!p && uni <= 32767) {
        p = { ip, buf: header(530, 0x5000), seq: 0 };
        p.buf[14] = uni & 0xff; p.buf[15] = (uni >> 8) & 0x7f; p.buf[16] = 2; p.buf[17] = 0;
        byKey.set(key, p);
      }
      pixelMap.push(p ? { p, off: 18 + l[1], order } : null);
    });
  });
  packets = [...byKey.values()];
  const g = +project.master.gamma || 1;
  gammaLut = null;
  if (Math.abs(g - 1) > 0.01) { gammaLut = new Uint8Array(256); for (let i = 0; i < 256; i++) gammaLut[i] = Math.round(Math.pow(i / 255, g) * 255); }
  restartTimer();
}

const stats = { fps: 0, pps: 0, frames: 0, sent: 0 };
setInterval(() => {
  stats.fps = stats.frames; stats.pps = stats.sent; stats.frames = 0; stats.sent = 0;
  try { const i = JSON.parse(infoScript.runInContext(sandbox, { timeout: 500 })); liveX = i.x; if (i.err || !/^Efeito parado/.test(fxError)) fxError = i.err; } catch (e) {}
}, 1000);
const syncPacket = header(14, 0x5200);

function frame(forceBlack) {
  const now = Date.now(), dt = Math.min(0.5, (now - lastTick) / 1000); lastTick = now;
  const m = project.master;
  if (!m.output && !forceBlack) return;
  for (const p of packets) p.buf.fill(0, 18);
  let colors = null; // o mixer roda sempre, para os fades continuarem mesmo em blackout
  if (!forceBlack) {
    try { sandbox.__dt = dt; colors = frameScript.runInContext(sandbox, { timeout: 300 }); }
    catch (e) { fxError = 'Efeito parado: ' + e.message; try { loadMixer(true); } catch (e2) {} log(fxError); colors = null; }
  }
  if (!m.blackout && !forceBlack && sceneN > 0 && sceneN === pixelMap.length) {
    if (colors) {
      const bri = Math.max(0, Math.min(1, +m.brightness)), hl = highlightRange;
      for (let k = 0; k < sceneN; k++) {
        const pm = pixelMap[k]; if (!pm) continue;
        let r, g, b;
        if (hl) { if (k < hl[0] || k >= hl[1]) continue; if (k === hl[0]) { r = 0; g = 255; b = 0; } else { r = g = b = 255; } }
        else { r = colors[k * 3]; g = colors[k * 3 + 1]; b = colors[k * 3 + 2]; }
        r = Math.round(r * bri); g = Math.round(g * bri); b = Math.round(b * bri);
        if (gammaLut) { r = gammaLut[r]; g = gammaLut[g]; b = gammaLut[b]; }
        let w = 0; const o = pm.order, buf = pm.p.buf;
        if (o.length === 4) { w = Math.min(r, g, b); r -= w; g -= w; b -= w; }
        for (let c = 0; c < o.length; c++) { const ch = o.charCodeAt(c); buf[pm.off + c] = ch === 82 ? r : ch === 71 ? g : ch === 66 ? b : w; }
      }
    }
  }
  const bc = broadcastTargets();
  for (const p of packets) {
    p.seq = (p.seq % 255) + 1; p.buf[12] = p.seq;
    if (p.ip) { send(p.buf, p.ip); stats.sent++; } else for (const ip of bc) { send(p.buf, ip); stats.sent++; }
  }
  if (m.sync && packets.length) for (const ip of bc) send(syncPacket, ip);
  stats.frames++;
}
let timer = null, timerFps = 0;
function restartTimer() {
  const fps = Math.max(1, Math.min(60, +project.master.fps || 40));
  if (timer && fps === timerFps) return;
  clearInterval(timer); timerFps = fps; timer = setInterval(frame, 1000 / fps);
}

// ---------------- HTTP ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json' };
function json(res, obj, code) { res.writeHead(code || 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > 30e6) { fail(new Error('muito grande')); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { ok(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch (e) { fail(e); } });
    req.on('error', fail);
  });
}
const repoll = () => { setTimeout(poll, 400); setTimeout(poll, 1500); };
let updater = null; // só existe no programa de janela
const api = {
  'GET /api/update': () => updater ? updater.status() : { supported: false },
  'POST /api/update/check': () => { if (updater) updater.check(); return { ok: true }; },
  'POST /api/update/restart': () => { if (updater && updater.status().state === 'ready') setTimeout(() => updater.restart(), 200); return { ok: true }; },
  'POST /api/update/page': () => { if (updater) updater.openPage(); return { ok: true }; },
  'GET /api/state': () => ({ nodes: [...nodes.values()].map(n => Object.assign({ online: Date.now() - n.lastSeen < 10000 }, n)), interfaces: interfaces(), bound, lan: LAN,
    stats: { fps: stats.fps, pps: stats.pps, universes: packets.length, pixels: sceneN, fxError, x: liveX }, log: logs.slice(-30) }),
  'GET /api/project': () => project,
  'POST /api/project': b => { const x = project.live.x; project = normalize(b); project.live.x = x; rebuild(); saveProject(); return { ok: true, fxError }; },
  'POST /api/live': b => { // crossfader: posição direta {x} ou fade automático {to, time}
    if (b.to != null) { setX(0, b.to, b.time); project.live.x = Math.max(0, Math.min(1, +b.to)); }
    else { setX(b.x); project.live.x = Math.max(0, Math.min(1, +b.x || 0)); }
    saveProject(); return { ok: true };
  },
  'POST /api/scan': b => { poll(b.ip); return { ok: true }; },
  'POST /api/nodes/clear': () => { nodes.clear(); poll(); return { ok: true }; },
  'POST /api/node/address': b => {
    if (!validIp(b.ip)) return { error: 'IP inválido' };
    sendAddress(b.ip, b); log('Endereço enviado para ' + b.ip + (b.net != null ? ' (Net ' + b.net + ', Sub ' + b.sub + ', portas ' + (b.swOut || []).join(',') + ')' : '')); repoll(); return { ok: true };
  },
  'POST /api/node/identify': b => { if (!validIp(b.ip)) return { error: 'IP inválido' }; sendAddress(b.ip, { bindIndex: b.bindIndex, command: b.on ? 0x04 : 0x02 }); return { ok: true }; },
  'POST /api/node/ipprog': b => {
    if (!validIp(b.ip)) return { error: 'IP inválido' };
    if (!b.dhcp && !validIp(b.newIp) && !validIp(b.mask) && !validIp(b.gateway)) return { error: 'Informe o novo IP, máscara ou gateway' };
    sendIpProg(b.ip, b); log('Configuração de IP enviada para ' + b.ip + (b.dhcp ? ' (DHCP)' : ' → ' + (b.newIp || 'mesmo IP'))); repoll(); return { ok: true };
  },
  'POST /api/sequence/universes': b => {
    const plan = planUniverses(b.keys || [], b.start);
    if (!b.dry) { for (const p of plan) sendAddress(p.ip, p); log('Universos em sequência: ' + plan.length + ' dispositivo(s) a partir do universo ' + (b.start | 0)); repoll(); }
    return { plan };
  },
  'POST /api/sequence/ips': b => {
    if (!validIp(b.startIp)) return { error: 'IP inicial inválido' };
    let next = ipNum(b.startIp); const map = {};
    for (const ip of (b.ips || [])) { if (!validIp(ip) || map[ip]) continue; map[ip] = numIp(next++); }
    if (!b.dry) {
      for (const ip in map) sendIpProg(ip, { newIp: map[ip], mask: b.mask, gateway: b.gateway });
      log('IPs em sequência: ' + Object.keys(map).length + ' dispositivo(s) a partir de ' + b.startIp);
      setTimeout(() => { nodes.clear(); poll(); }, 1500);
    }
    return { map };
  }
};
const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0], h = api[req.method + ' ' + url];
  if (h) {
    try { json(res, h(req.method === 'POST' ? await readBody(req) : {}) || {}); }
    catch (e) { json(res, { error: e.message }, 400); }
    return;
  }
  const file = path.join(PUBLIC, url === '/' ? 'index.html' : path.normalize(url).replace(/^([/\\]|\.\.)+/, ''));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Não encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data);
  });
});
server.on('error', e => { console.error('Não foi possível abrir a interface na porta ' + HTTP_PORT + ': ' + e.message); process.exit(1); });
server.listen(HTTP_PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('\n  LTPIXEL\n  Abra no navegador:  http://localhost:' + server.address().port);
  if (LAN) for (const i of interfaces()) console.log('  No celular/tablet:  http://' + i.ip + ':' + HTTP_PORT);
  console.log('  Para encerrar: Ctrl+C\n');
});

rebuild();
openSocket(ARTNET);
let closing = false;
function shutdown(done) { if (closing) return; closing = true; try { frame(true); frame(true); } catch (e) {} try { fs.writeFileSync(PROJECT_FILE, JSON.stringify(project)); } catch (e) {} setTimeout(() => (typeof done === 'function' ? done() : process.exit(0)), 150); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
module.exports = { server, shutdown, setUpdater: u => { updater = u; } };
