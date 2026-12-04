/* LTPIXEL - inicializador. Escolhe entre o código que veio no programa e uma atualização já baixada.
   Este arquivo é fixo; todo o resto (janela.js, server.js, public/) pode ser atualizado sem reinstalar. */
'use strict';
const { app } = require('electron');
const path = require('path'), fs = require('fs');

if (process.env.PIXEL_DATA_DIR) app.setPath('userData', process.env.PIXEL_DATA_DIR);
else { // o programa se chamava "Pixel Line Tape": traz o projeto salvo da pasta antiga na primeira abertura
  try {
    const novo = path.join(app.getPath('userData'), 'projeto.json'), antigo = path.join(app.getPath('appData'), 'Pixel Line Tape', 'projeto.json');
    if (!fs.existsSync(novo) && fs.existsSync(antigo)) { fs.mkdirSync(path.dirname(novo), { recursive: true }); fs.copyFileSync(antigo, novo); }
  } catch (e) {}
}
const root = path.join(app.getPath('userData'), 'atualizacoes'), flag = path.join(root, 'iniciando');
const num = v => String(v || '0').split('.').map(n => parseInt(n, 10) || 0);
const cmp = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; return 0; };
const bundled = { dir: __dirname, version: app.getVersion() };

function pick() {
  try {
    if (fs.existsSync(flag)) throw new Error('a atualização não abriu da última vez'); // volta para a versão original
    const cur = JSON.parse(fs.readFileSync(path.join(root, 'atual.json'), 'utf8')), dir = path.join(root, cur.version);
    if (cmp(cur.version, bundled.version) > 0 && cmp(bundled.version, cur.minShell) >= 0 && fs.existsSync(path.join(dir, 'janela.js'))) return { dir, version: cur.version };
  } catch (e) { /* sem atualização válida */ }
  try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) {}
  return bundled;
}
function load(s) {
  const updated = s !== bundled;
  if (updated) fs.writeFileSync(flag, '1');
  else { try { for (const d of fs.readdirSync(root)) fs.rmSync(path.join(root, d), { recursive: true, force: true }); } catch (e) {} }
  require(path.join(s.dir, 'janela.js')).start({ version: s.version, shellVersion: bundled.version, updated,
    bootOk: () => { // a janela abriu: confirma a versão e apaga as antigas
      try { fs.rmSync(flag, { force: true }); for (const d of fs.readdirSync(root)) if (d !== 'atual.json' && d !== s.version) fs.rmSync(path.join(root, d), { recursive: true, force: true }); } catch (e) {}
    } });
}
const sel = pick();
try { load(sel); }
catch (e) {
  if (sel === bundled) throw e;
  try { fs.rmSync(root, { recursive: true, force: true }); } catch (e2) {}
  app.relaunch(); app.exit(0);
}
