import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerSaveBlocker,
  Tray,
} from 'electron';
import electronUpdater from 'electron-updater';
import fs from 'node:fs';
import path from 'node:path';
import { APP_NAME, type AppSettings } from '@multigravity/shared';
import { AppCore } from './core/app-core.js';
import { AgyCliAdapter } from './engine/agy-adapter.js';
import { MockEngineAdapter } from './engine/mock-adapter.js';
import { registerAppIpcHandlers } from './ipc-handlers.js';
import { isAllowedElectronNavigation, resolveRendererHtmlPath } from './window-policy.js';

let mainWindow: BrowserWindow | null = null;
let appCore: AppCore | null = null;
let unsubscribeBus: (() => void) | null = null;
let tray: Tray | null = null;
let keepInMenuBarEnabled = true;
let quitting = false;

function resolveTrayIcon() {
  const candidates = [
    path.resolve(__dirname, '../assets/icon.png'),
    path.resolve(__dirname, '../../assets/icon.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) {
        return img.resize({ width: 18, height: 18 });
      }
    }
  }
  return nativeImage.createEmpty();
}

function syncMenuBarTray(enabled: boolean): void {
  keepInMenuBarEnabled = enabled;
  if (process.env['MG_SMOKE_BOOT'] === '1' || process.env['MG_HEADLESS'] === '1') {
    return;
  }
  if (!enabled) {
    if (tray) {
      tray.destroy();
      tray = null;
    }
    return;
  }
  if (tray) return;
  try {
    tray = new Tray(resolveTrayIcon());
    tray.setToolTip(APP_NAME);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: `Show ${APP_NAME}`,
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) {
              mainWindow = createMainWindow();
            }
            restoreAndFocusMainWindow();
          },
        },
        { type: 'separator' },
        {
          label: `Quit ${APP_NAME}`,
          click: () => {
            quitting = true;
            app.quit();
          },
        },
      ])
    );
    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        mainWindow = createMainWindow();
      }
      restoreAndFocusMainWindow();
    });
  } catch {
    tray = null;
  }
}

function restoreAndFocusMainWindow(): void {
  if (process.env['MG_SMOKE_BOOT'] === '1' || process.env['MG_HEADLESS'] === '1') {
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (process.platform === 'darwin') {
      app.focus({ steal: true });
    }
  }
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

  if (process.env['MG_SMOKE_BOOT'] !== '1' && process.env['MG_HEADLESS'] !== '1') {
    win.once('ready-to-show', () => {
      win.show();
    });
  }

  const rendererHtmlPath = resolveRendererHtmlPath(__dirname);

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedElectronNavigation(targetUrl, rendererHtmlPath)) {
      event.preventDefault();
    }
  });

  void win.loadFile(rendererHtmlPath);

  win.on('close', (event) => {
    if (
      !quitting &&
      keepInMenuBarEnabled &&
      process.env['MG_SMOKE_BOOT'] !== '1' &&
      process.env['MG_HEADLESS'] !== '1'
    ) {
      event.preventDefault();
      win.hide();
    }
  });

  return win;
}

const bootStartMs = Date.now();

app.whenReady().then(async () => {
  const dataDir = process.env['MG_DATA_DIR'] || app.getPath('userData');
  const useMock = !app.isPackaged && process.env['MG_E2E_MOCK'] === '1';
  const adapter = useMock ? new MockEngineAdapter() : new AgyCliAdapter();
  if (useMock && adapter instanceof MockEngineAdapter && process.env['MG_E2E_PERMISSION'] === '1') {
    adapter.requirePermissionOnPrompt = true;
  }
  appCore = new AppCore({
    dataDir,
    appVersion: app.getVersion(),
    adapter,
    powerDriver: {
      start: (type) => powerSaveBlocker.start(type),
      stop: (id) => {
        powerSaveBlocker.stop(id);
      },
      isStarted: (id) => powerSaveBlocker.isStarted(id),
    },
    updaterDriver: app.isPackaged ? electronUpdater.autoUpdater : undefined,
    notificationDriver: {
      isSupported: () => Notification.isSupported(),
      show: ({ title, body, onClick }) => {
        const n = new Notification({ title, body });
        n.on('click', onClick);
        n.show();
      },
    },
    onNotificationFocus: () => {
      restoreAndFocusMainWindow();
    },
    onAuthFocus: () => {
      restoreAndFocusMainWindow();
    },
    onSettingsUpdated: (nextSettings: AppSettings) => {
      syncMenuBarTray(nextSettings.keepInMenuBar ?? true);
    },
    confirmRemoteCommand: async ({ deviceId, accountId, prompt, reasons }) => {
      const device = appCore?.pairedDevices.getById(deviceId);
      const account = appCore?.accounts.getById(accountId);
      const detail = [
        `Device: ${device?.label ?? deviceId}`,
        `Account: ${account?.label ?? accountId}`,
        `Risk flags: ${reasons.join(', ')}`,
        '',
        `Prompt preview: ${prompt.slice(0, 280)}`,
      ].join('\n');
      const opts = {
        type: 'warning' as const,
        buttons: ['Deny', 'Allow Remote Command'],
        defaultId: 0,
        cancelId: 0,
        title: 'Confirm Remote Command Execution',
        message: 'A remote mobile device requested a sensitive or destructive command.',
        detail,
      };
      const res =
        mainWindow && !mainWindow.isDestroyed()
          ? await dialog.showMessageBox(mainWindow, opts)
          : await dialog.showMessageBox(opts);
      return res.response === 1;
    },
  });

  unsubscribeBus = registerAppIpcHandlers(ipcMain, appCore, () => mainWindow);
  syncMenuBarTray(appCore.getSettings().keepInMenuBar ?? true);
  mainWindow = createMainWindow();
  if (process.env['MG_SMOKE_BOOT'] !== '1' && process.env['MG_HEADLESS'] !== '1') {
    void appCore.restoreRemoteConnections();
    appCore.startAutomationScheduler();
  }

  if (process.env['MG_SMOKE_BOOT'] === '1') {
    const loadDone = new Promise<void>((resolve) => {
      // Safety timeout in case navigation finished before this listener attached
      mainWindow!.webContents.once('did-finish-load', () => resolve());
      if (!mainWindow!.webContents.isLoadingMainFrame()) {
        setTimeout(resolve, 250);
      }
    });
    const boot = await appCore.getBootState();
    await loadDone;
    const bootMs = Date.now() - bootStartMs;
    const smokePayload = {
      smokeOk: true,
      bootMs,
      appVersion: boot.version,
      accountCount: boot.accounts.length,
      engineHealth: boot.engineHealth,
      dataDir,
    };
    if (process.env['MG_SMOKE_OUT']) {
      fs.writeFileSync(process.env['MG_SMOKE_OUT'], JSON.stringify(smokePayload));
    }
    console.log(JSON.stringify(smokePayload));
    await appCore.shutdown();
    app.exit(0);
    return;
  }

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
  if (!keepInMenuBarEnabled && process.platform !== 'darwin') {
    app.quit();
  }
});

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
