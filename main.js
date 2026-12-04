/* PIXEL LINE TAPE - programa de janela própria (Electron). O motor Art-Net roda dentro do programa. */
'use strict';
const { app, BrowserWindow, Menu } = require('electron');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null, engine = null;
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    process.env.PIXEL_DATA_DIR = app.getPath('userData'); // onde o projeto fica salvo
    process.env.PORT = '0';                               // porta interna livre, só neste computador
    engine = require('./server.js');
    const open = () => {
      Menu.setApplicationMenu(null);
      win = new BrowserWindow({ width: 1280, height: 840, minWidth: 380, minHeight: 500, backgroundColor: '#0d0f14', title: 'Pixel Line Tape',
        webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
      win.loadURL('http://127.0.0.1:' + engine.server.address().port + '/');
      win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
      win.on('closed', () => { win = null; });
      if (process.env.PIXEL_SMOKE) smokeTest(win); // teste automático usado na geração do programa
    };
    if (engine.server.listening) open(); else engine.server.once('listening', open);
  });
  function smokeTest(w) {
    const end = (ok, msg) => { console.log((ok ? 'TESTE OK: ' : 'TESTE FALHOU: ') + msg); app.exit(ok ? 0 : 1); };
    setTimeout(() => end(false, 'tempo esgotado'), 40000);
    w.webContents.on('did-fail-load', (e, code, desc) => end(false, 'a tela não carregou: ' + desc));
    w.webContents.on('did-finish-load', () => setTimeout(async () => {
      try {
        const r = await w.webContents.executeJavaScript("JSON.stringify({ projeto: typeof P !== 'undefined' && !!P, efeitos: document.querySelectorAll('#fxg button').length, abas: document.querySelectorAll('nav button').length })");
        const st = await (await fetch('http://127.0.0.1:' + engine.server.address().port + '/api/state')).json();
        const o = JSON.parse(r);
        end(o.projeto && o.efeitos >= 20 && o.abas === 3 && Array.isArray(st.nodes), r + ' artnet=' + st.bound);
      } catch (err) { end(false, err.message); }
    }, 3000));
  }
  // ao fechar a janela: apaga os pixels, salva o projeto e encerra
  app.on('window-all-closed', () => { if (engine) engine.shutdown(); else app.quit(); });
}
