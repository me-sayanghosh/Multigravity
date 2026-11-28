import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppCore } from './app-core.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { PowerManager, type PowerSaveBlockerDriver } from './power-manager.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function createSpyDriver() {
  const active = new Set<number>();
  let nextId = 100;
  const driver: PowerSaveBlockerDriver = {
    start: vi.fn(() => {
      const id = nextId++;
      active.add(id);
      return id;
    }),
    stop: vi.fn((id: number) => {
      active.delete(id);
    }),
    isStarted: (id: number) => active.has(id),
  };
  return driver;
}

describe('PowerManager & keepAwake toggle (Step 059)', () => {
  it('starts powerSaveBlocker only when enabled AND tasks are running, and stops when idle', () => {
    const driver = createSpyDriver();
    const pm = new PowerManager(driver);

    // Disabled even with running tasks -> stays inactive
    pm.reconcile(2);
    expect(pm.getStatus().blockerActive).toBe(false);
    expect(driver.start).not.toHaveBeenCalled();

    // Enabled while 2 tasks running -> activates
    pm.setKeepAwakeEnabled(true);
    expect(pm.getStatus().blockerActive).toBe(true);
    expect(driver.start).toHaveBeenCalledTimes(1);

    // Reconcile while still running -> does not double-start
    pm.reconcile(1);
    expect(pm.getStatus().blockerActive).toBe(true);
    expect(driver.start).toHaveBeenCalledTimes(1);

    // All tasks go idle -> stops blocker
    pm.reconcile(0);
    expect(pm.getStatus().blockerActive).toBe(false);
    expect(driver.stop).toHaveBeenCalledTimes(1);

    // New running task -> restarts blocker, and toggling keepAwake off stops it
    pm.reconcile(1);
    expect(pm.getStatus().blockerActive).toBe(true);
    pm.setKeepAwakeEnabled(false);
    expect(pm.getStatus().blockerActive).toBe(false);
  });

  it('persists keepAwake in AppCore settings and releases blocker on task completion/shutdown', async () => {
    const dataDir = makeTempDir('mg-power-core-');
    const driver = createSpyDriver();
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter, powerDriver: driver });

    try {
      expect(core.getSettings().keepAwake).toBe(false);
      core.updateSettings({ keepAwake: true });
      expect(core.getSettings().keepAwake).toBe(true);
      expect(core.powerManager.getStatus().blockerActive).toBe(false);

      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Run work',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });

      const approvalSeen = new Promise<string>((resolve) => {
        const unsub = core.bus.subscribe((event) => {
          if (event.type === 'approval:requested') {
            unsub();
            resolve(event.approval.id);
          }
        });
      });

      const promptPromise = core.sendPrompt(task.id, 'build something');
      const approvalId = await approvalSeen;
      expect(core.powerManager.getStatus().blockerActive).toBe(true);

      await core.respondToApproval(approvalId, false);
      await promptPromise;
      expect(core.powerManager.getStatus().blockerActive).toBe(false);
    } finally {
      await core.shutdown();
    }
  });
});
