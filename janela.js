/* LTPIXEL - janela do programa (Electron). O motor Art-Net roda dentro do programa. */
'use strict';
const fs = require('fs');

exports.start = function (ctx) {
  const { app, BrowserWindow, Menu, net, shell } = require('electron');
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  let win = null, engine = null, updater = null;
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(() => {
    process.env.PIXEL_DATA_DIR = app.getPath('userData'); // onde o projeto fica salvo
    process.env.PORT = '0';                               // porta interna livre, só neste computador
    engine = require('./server.js');
    updater = require('./atualizador.js')({ fetch: (u, o) => net.fetch(u, o), dataDir: app.getPath('userData'), version: ctx.version, shellVersion: ctx.shellVersion,
      feed: process.env.PIXEL_UPDATE_FEED || 'https://api.github.com/repos/Linetape/LTMAPINGPIXEL-/releases/latest' });
    updater.restart = () => { app.relaunch(); engine.shutdown(() => app.exit(0)); };
    updater.openPage = () => { const p = updater.status().page; if (/^https:\/\/github\.com\//.test(p)) shell.openExternal(p); };
    engine.setUpdater(updater);

    const open = () => {
      Menu.setApplicationMenu(null);
      win = new BrowserWindow({ width: 1280, height: 840, minWidth: 380, minHeight: 500, backgroundColor: '#0d0f14', title: 'LTPIXEL',
        webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
      win.loadURL('http://127.0.0.1:' + engine.server.address().port + '/');
      win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.once('did-finish-load', () => { ctx.bootOk(); if (!process.env.PIXEL_SMOKE || process.env.PIXEL_SMOKE === 'update') setTimeout(() => updater.check(), 4000); });
      win.on('closed', () => { win = null; });
      if (process.env.PIXEL_SMOKE) smokeTest(win); // teste automático usado na geração do programa
    };
    if (engine.server.listening) open(); else engine.server.once('listening', open);
  });

  function smokeTest(w) {
    const end = (ok, info) => {
      const out = Object.assign({ ok, version: ctx.version, updated: ctx.updated }, info);
      console.log((ok ? 'TESTE OK: ' : 'TESTE FALHOU: ') + JSON.stringify(out));
      if (process.env.PIXEL_SMOKE_OUT) { try { fs.writeFileSync(process.env.PIXEL_SMOKE_OUT, JSON.stringify(out)); } catch (e) {} }
      app.exit(ok ? 0 : 1);
    };
    setTimeout(() => end(false, { erro: 'tempo esgotado', update: updater && updater.status() }), 60000);
    w.webContents.on('did-fail-load', (e, code, desc) => end(false, { erro: 'a tela não carregou: ' + desc }));
    w.webContents.on('did-finish-load', () => setTimeout(async () => {
      try {
        const o = JSON.parse(await w.webContents.executeJavaScript("JSON.stringify({ projeto: typeof P !== 'undefined' && !!P, efeitos: document.querySelectorAll('#deckA .places button, #deckB .places button').length, abas: document.querySelectorAll('nav button').length })"));
        const st = await (await fetch('http://127.0.0.1:' + engine.server.address().port + '/api/state')).json();
        o.artnet = st.bound;
        const tela = o.projeto && o.efeitos >= 20 && o.abas === 3 && Array.isArray(st.nodes);
        if (process.env.PIXEL_SMOKE !== 'update') return end(tela, o);
        const t = setInterval(() => { // espera a atualização terminar
          const u = updater.status();
          if (['ready', 'error', 'uptodate', 'manual'].includes(u.state)) { clearInterval(t); o.update = u; end(tela && u.state === 'ready', o); }
        }, 500);
      } catch (err) { end(false, { erro: err.message }); }
    }, 3000));
  }

  // ao fechar a janela: apaga os pixels, salva o projeto e encerra
  app.on('window-all-closed', () => { if (engine) engine.shutdown(() => app.exit(0)); else app.quit(); });
};
