import { app, BrowserWindow, ipcMain, powerSaveBlocker } from 'electron';
import electronUpdater from 'electron-updater';
import path from 'node:path';
import { APP_NAME } from '@multigravity/shared';
import { AppCore } from './core/app-core.js';
import { AgyCliAdapter } from './engine/agy-adapter.js';
import { registerAppIpcHandlers } from './ipc-handlers.js';

let mainWindow: BrowserWindow | null = null;
let appCore: AppCore | null = null;
let unsubscribeBus: (() => void) | null = null;
let quitting = false;

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  const devUrl =
    process.env['VITE_DEV_SERVER_URL'] || (app.isPackaged ? undefined : 'http://localhost:5173');
  if (devUrl && !app.isPackaged && process.env['MG_LOAD_FILE'] !== '1') {
    void win.loadURL(devUrl).catch(() => {
      void win.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return win;
}

app.whenReady().then(() => {
  appCore = new AppCore({
    dataDir: app.getPath('userData'),
    appVersion: app.getVersion(),
    adapter: new AgyCliAdapter(),
    powerDriver: {
      start: (type) => powerSaveBlocker.start(type),
      stop: (id) => {
        powerSaveBlocker.stop(id);
      },
      isStarted: (id) => powerSaveBlocker.isStarted(id),
    },
    updaterDriver: app.isPackaged ? electronUpdater.autoUpdater : undefined,
  });

  unsubscribeBus = registerAppIpcHandlers(ipcMain, appCore, () => mainWindow);
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('before-quit', (event) => {
  if (quitting || !appCore) return;
  event.preventDefault();
  quitting = true;
  unsubscribeBus?.();
  void appCore.shutdown().finally(() => {
    app.exit(0);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
