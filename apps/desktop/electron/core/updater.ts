import type { UpdateStatePayload } from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { AppEventBus } from './event-bus.js';

export interface AutoUpdaterDriver {
  autoDownload: boolean;
  on(event: 'checking-for-update', listener: () => void): unknown;
  on(event: 'update-available', listener: (info: { version: string }) => void): unknown;
  on(event: 'update-not-available', listener: (info?: { version?: string }) => void): unknown;
  on(event: 'download-progress', listener: (progress: { percent: number }) => void): unknown;
  on(event: 'update-downloaded', listener: (info: { version: string }) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(): void;
}

export function createNoopAutoUpdaterDriver(): AutoUpdaterDriver {
  return {
    autoDownload: false,
    on: () => undefined,
    checkForUpdates: async () => undefined,
    downloadUpdate: async () => undefined,
    quitAndInstall: () => undefined,
  };
}

/**
 * Coordinates desktop auto-updates via electron-updater and streams state
 * transitions onto the central AppEventBus.
 */
export class AppUpdaterManager {
  private state: UpdateStatePayload;
  private readonly driver: AutoUpdaterDriver;
  private readonly bus: AppEventBus;

  constructor(
    currentVersion: string,
    bus: AppEventBus,
    driver: AutoUpdaterDriver = createNoopAutoUpdaterDriver()
  ) {
    this.bus = bus;
    this.driver = driver;
    this.driver.autoDownload = false;
    this.state = {
      status: 'idle',
      currentVersion,
    };
    this.bindEvents();
  }

  getState(): UpdateStatePayload {
    return { ...this.state };
  }

  async checkForUpdates(): Promise<UpdateStatePayload> {
    this.publish({
      status: 'checking',
      currentVersion: this.state.currentVersion,
      checkedAt: Date.now(),
    });
    try {
      await this.driver.checkForUpdates();
    } catch (err) {
      this.publish({
        status: 'error',
        currentVersion: this.state.currentVersion,
        errorMessage: redactSecrets(err instanceof Error ? err.message : String(err)),
        checkedAt: Date.now(),
      });
    }
    return this.getState();
  }

  async downloadUpdate(): Promise<void> {
    this.publish({
      ...this.state,
      status: 'downloading',
      progressPercent: this.state.progressPercent ?? 0,
      errorMessage: undefined,
    });
    try {
      await this.driver.downloadUpdate();
    } catch (err) {
      this.publish({
        ...this.state,
        status: 'error',
        errorMessage: redactSecrets(err instanceof Error ? err.message : String(err)),
      });
    }
  }

  quitAndInstall(): void {
    this.driver.quitAndInstall();
  }

  private bindEvents(): void {
    this.driver.on('checking-for-update', () => {
      this.publish({
        status: 'checking',
        currentVersion: this.state.currentVersion,
        checkedAt: Date.now(),
      });
    });

    this.driver.on('update-available', (info) => {
      this.publish({
        status: 'available',
        currentVersion: this.state.currentVersion,
        availableVersion: info.version,
        checkedAt: Date.now(),
      });
    });

    this.driver.on('update-not-available', () => {
      this.publish({
        status: 'not_available',
        currentVersion: this.state.currentVersion,
        checkedAt: Date.now(),
      });
    });

    this.driver.on('download-progress', (progress) => {
      this.publish({
        ...this.state,
        status: 'downloading',
        progressPercent: Math.max(0, Math.min(100, Math.round(progress.percent))),
      });
    });

    this.driver.on('update-downloaded', (info) => {
      this.publish({
        status: 'downloaded',
        currentVersion: this.state.currentVersion,
        availableVersion: info.version,
        progressPercent: 100,
        checkedAt: Date.now(),
      });
    });

    this.driver.on('error', (err) => {
      this.publish({
        ...this.state,
        status: 'error',
        errorMessage: redactSecrets(err.message),
        checkedAt: Date.now(),
      });
    });
  }

  private publish(next: UpdateStatePayload): void {
    this.state = next;
    this.bus.publish({ type: 'updater:status', update: { ...next } });
  }
}
