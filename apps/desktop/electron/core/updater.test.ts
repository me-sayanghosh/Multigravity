import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { AppEvent } from '@multigravity/shared';
import { AppEventBus } from './event-bus.js';
import { AppUpdaterManager, type AutoUpdaterDriver } from './updater.js';

class MockAutoUpdaterDriver extends EventEmitter implements AutoUpdaterDriver {
  autoDownload = false;
  checkForUpdates = vi.fn(async () => undefined);
  downloadUpdate = vi.fn(async () => undefined);
  quitAndInstall = vi.fn();
}

describe('AppUpdaterManager (Step 063)', () => {
  it('tracks available, downloading progress, downloaded, and restart install transitions', async () => {
    const bus = new AppEventBus();
    const driver = new MockAutoUpdaterDriver();
    const mgr = new AppUpdaterManager('0.1.0', bus, driver);

    const seen: AppEvent[] = [];
    const unsub = bus.subscribe((e) => seen.push(e));

    await mgr.checkForUpdates();
    expect(driver.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(mgr.getState().status).toBe('checking');

    driver.emit('update-available', { version: '0.2.0' });
    expect(mgr.getState()).toMatchObject({
      status: 'available',
      currentVersion: '0.1.0',
      availableVersion: '0.2.0',
    });

    await mgr.downloadUpdate();
    expect(driver.downloadUpdate).toHaveBeenCalledTimes(1);
    driver.emit('download-progress', { percent: 42.6 });
    expect(mgr.getState()).toMatchObject({
      status: 'downloading',
      progressPercent: 43,
    });

    driver.emit('update-downloaded', { version: '0.2.0' });
    expect(mgr.getState()).toMatchObject({
      status: 'downloaded',
      availableVersion: '0.2.0',
      progressPercent: 100,
    });

    mgr.quitAndInstall();
    expect(driver.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(seen.some((e) => e.type === 'updater:status')).toBe(true);
    unsub();
  });

  it('tracks up-to-date and redacted error states cleanly', async () => {
    const bus = new AppEventBus();
    const driver = new MockAutoUpdaterDriver();
    const mgr = new AppUpdaterManager('0.1.0', bus, driver);

    await mgr.checkForUpdates();
    driver.emit('update-not-available', { version: '0.1.0' });
    expect(mgr.getState().status).toBe('not_available');

    driver.checkForUpdates.mockRejectedValueOnce(
      new Error('Failed fetch Bearer ya29.secret_token_value')
    );
    await mgr.checkForUpdates();
    expect(mgr.getState().status).toBe('error');
    expect(mgr.getState().errorMessage).not.toContain('ya29.secret_token_value');
    expect(mgr.getState().errorMessage).toContain('[REDACTED]');
  });
});
