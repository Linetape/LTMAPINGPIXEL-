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
    };
    if (engine.server.listening) open(); else engine.server.once('listening', open);
  });
  // ao fechar a janela: apaga os pixels, salva o projeto e encerra
  app.on('window-all-closed', () => { if (engine) engine.shutdown(); else app.quit(); });
}
