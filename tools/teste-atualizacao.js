/* Teste de ponta a ponta da atualização, usado na geração do programa:
   1) publica uma versão falsa 99.0.0 num servidor local; 2) abre o programa, que deve baixar e instalar;
   3) abre de novo e confere que está rodando a 99.0.0.   Uso: node tools/teste-atualizacao.js "caminho do exe" [args] */
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process');
const exe = process.argv[2], args = process.argv.slice(3);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-teste-')), pkgFile = path.join(tmp, 'atualizacao.json'), out = path.join(tmp, 'resultado.json');
execFileSync(process.execPath, [path.join(__dirname, 'gerar-atualizacao.js'), pkgFile, '99.0.0'], { stdio: 'inherit' });
const srv = http.createServer((req, res) => {
  const port = srv.address().port;
  if (req.url === '/latest') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ tag_name: 'v99.0.0', html_url: 'https://github.com/', assets: [{ name: 'atualizacao.json', browser_download_url: 'http://127.0.0.1:' + port + '/pacote' }] })); }
  else if (req.url === '/pacote') { res.setHeader('Content-Type', 'application/json'); res.end(fs.readFileSync(pkgFile)); }
  else { res.statusCode = 404; res.end(); }
});
function run(mode) {
  return new Promise(ok => {
    try { fs.rmSync(out, { force: true }); } catch (e) {}
    const env = Object.assign({}, process.env, { PIXEL_SMOKE: mode, PIXEL_SMOKE_OUT: out, PIXEL_DATA_DIR: path.join(tmp, 'dados'), PIXEL_UPDATE_FEED: 'http://127.0.0.1:' + srv.address().port + '/latest' });
    const p = spawn(exe, args, { env, stdio: 'inherit', shell: /\.cmd$/i.test(exe) });
    p.on('exit', code => { let r = {}; try { r = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) {} ok({ code, r }); });
  });
}
srv.listen(0, '127.0.0.1', async () => {
  const a = await run('update'); console.log('1a abertura:', JSON.stringify(a));
  const b = await run('1'); console.log('2a abertura:', JSON.stringify(b));
  srv.close();
  const ok = a.code === 0 && a.r.update && a.r.update.state === 'ready' && a.r.version !== '99.0.0' && b.code === 0 && b.r.version === '99.0.0' && b.r.updated === true;
  console.log(ok ? 'ATUALIZACAO OK' : 'ATUALIZACAO FALHOU'); process.exit(ok ? 0 : 1);
});
