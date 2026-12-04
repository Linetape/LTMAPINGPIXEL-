/* PIXEL LINE TAPE - atualização automática.
   Consulta a última versão publicada no GitHub, baixa o pacote atualizacao.json e o instala na pasta de dados.
   O programa passa a usar a versão nova na próxima abertura; nada é reiniciado sozinho. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

function cmp(a, b) {
  const x = String(a || '0').split('.').map(n => parseInt(n, 10) || 0), y = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; }
  return 0;
}
const SAFE = /^[\w.-]+(\/[\w.-]+)*$/;

function create(o) {
  const st = { supported: true, current: o.version, latest: null, state: 'idle', msg: '', page: '' };
  const root = path.join(o.dataDir, 'atualizacoes'), headers = { 'User-Agent': 'PixelLineTape', 'Accept': 'application/vnd.github+json' };
  const set = (state, msg) => { st.state = state; st.msg = msg || ''; return st; };

  function install(pkg) {
    const dir = path.join(root, pkg.version);
    fs.rmSync(dir, { recursive: true, force: true });
    for (const name in pkg.files) {
      if (!SAFE.test(name) || name.includes('..')) throw new Error('arquivo inválido no pacote');
      const f = pkg.files[name], data = Buffer.from(String(f.data), 'utf8');
      if (crypto.createHash('sha256').update(data).digest('hex') !== f.sha256) throw new Error('pacote corrompido (' + name + ')');
      const dest = path.join(dir, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, data);
    }
    if (!fs.existsSync(path.join(dir, 'janela.js')) || !fs.existsSync(path.join(dir, 'server.js'))) throw new Error('pacote incompleto');
    fs.writeFileSync(path.join(root, 'atual.json'), JSON.stringify({ version: pkg.version, minShell: pkg.minShell || '0' }));
  }

  async function check() {
    if (['checking', 'downloading', 'ready'].includes(st.state)) return st;
    try {
      set('checking');
      const r = await o.fetch(o.feed, { headers });
      if (!r.ok) throw new Error('o GitHub respondeu ' + r.status);
      const rel = await r.json(), latest = String(rel.tag_name || '').replace(/^v/, '');
      st.latest = latest; st.page = rel.html_url || '';
      if (!latest || cmp(latest, o.version) <= 0) return set('uptodate');
      const asset = (rel.assets || []).find(a => a.name === 'atualizacao.json');
      if (!asset) return set('manual');
      set('downloading');
      const r2 = await o.fetch(asset.browser_download_url, { headers: { 'User-Agent': 'PixelLineTape' } });
      if (!r2.ok) throw new Error('falha ao baixar (' + r2.status + ')');
      const pkg = await r2.json();
      if (pkg.version !== latest || !pkg.files) throw new Error('pacote inesperado');
      if (cmp(o.shellVersion, pkg.minShell || '0') < 0) return set('manual'); // precisa do programa completo novo
      install(pkg);
      return set('ready');
    } catch (e) { return set('error', e.message); }
  }
  return { status: () => st, check, cmp };
}
create.cmp = cmp;
module.exports = create;
