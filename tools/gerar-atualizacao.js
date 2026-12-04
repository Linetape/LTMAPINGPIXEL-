/* Gera o pacote de atualização (atualizacao.json) com o código que pode ser trocado sem reinstalar.
   Uso: node tools/gerar-atualizacao.js [arquivo de saída] [versão] */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const base = path.join(__dirname, '..'), pkg = require(path.join(base, 'package.json'));
const FILES = ['janela.js', 'server.js', 'atualizador.js', 'public/effects.js', 'public/index.html'];
const out = process.argv[2] || path.join(base, 'dist', 'atualizacao.json'), version = process.argv[3] || pkg.version;
const files = {};
for (const f of FILES) { const data = fs.readFileSync(path.join(base, f), 'utf8'); files[f] = { sha256: crypto.createHash('sha256').update(Buffer.from(data, 'utf8')).digest('hex'), data }; }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ version, minShell: pkg.minShell || '0', files }));
console.log('Pacote ' + version + ' gerado em ' + out);
