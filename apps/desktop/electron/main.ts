import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import {
  APP_NAME,
  IPC_CHANNELS,
  type BootStatePayload,
  type EngineHealthStatus,
} from '@multigravity/shared';

let mainWindow: BrowserWindow | null = null;

function createDefaultEngineHealth(): EngineHealthStatus {
  return {
    installed: false,
    binaryPath: null,
    version: null,
    pinnedVersion: '1.5.19',
    compatible: false,
  };
}

export function registerCoreIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.PING, async () => {
    return { ok: true as const, timestamp: Date.now() };
  });

  ipcMain.handle(IPC_CHANNELS.APP_BOOT_STATE, async (): Promise<BootStatePayload> => {
    return {
      appName: APP_NAME,
      version: app.getVersion(),
      engineHealth: createDefaultEngineHealth(),
      accounts: [],
      tasks: [],
      pendingApprovals: [],
    };
  });
}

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
  registerCoreIpcHandlers();
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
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
