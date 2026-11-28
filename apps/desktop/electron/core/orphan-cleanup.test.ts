import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { PidRegistry } from './orphan-cleanup.js';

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

describe('Startup Orphan PID & Worktree Cleanup (Step 071)', () => {
  it('terminates stale orphan PIDs and removes abandoned worktree folders safely on startup', async () => {
    const dataDir = makeTempDir('mg-orphan-');

    // Simulate a previous crash leaving stale PIDs + abandoned worktree dir + active task dir
    const preCore = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    const acc = await preCore.addAccount('Ops');
    const activeTask = await preCore.createTask({
      accountId: acc.id,
      title: 'Surviving Task',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });
    const activeShort = activeTask.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
    const activeWtDir = path.join(preCore.worktrees.worktreesRoot, activeShort);
    const abandonedWtDir = path.join(preCore.worktrees.worktreesRoot, 'abandoned-999');
    fs.mkdirSync(activeWtDir, { recursive: true });
    fs.mkdirSync(abandonedWtDir, { recursive: true });
    await preCore.shutdown();

    const preRegistry = new PidRegistry(dataDir);
    preRegistry.register({ pid: 41234, accountId: acc.id, taskId: activeTask.id, startedAt: 1 });
    preRegistry.register({ pid: 41235, accountId: acc.id, taskId: 'dead-task', startedAt: 1 });

    const killSpy = vi.fn((pid: number, signal?: NodeJS.Signals | number) => {
      if (pid === 41235 && signal === 0) {
        throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' });
      }
      return true;
    });

    const recoveredCore = new AppCore({
      dataDir,
      adapter: new MockEngineAdapter(),
      killFn: killSpy,
    });

    try {
      // Live stale child got probed + SIGTERM, already-dead child threw on probe safely
      expect(killSpy).toHaveBeenCalledWith(41234, 0);
      expect(killSpy).toHaveBeenCalledWith(41234, 'SIGTERM');
      expect(killSpy).toHaveBeenCalledWith(41235, 0);
      expect(killSpy).not.toHaveBeenCalledWith(41235, 'SIGTERM');
      expect(recoveredCore.pidRegistry.readPersisted()).toEqual([]);

      // Abandoned worktree removed, active task worktree preserved
      expect(fs.existsSync(abandonedWtDir)).toBe(false);
      expect(fs.existsSync(activeWtDir)).toBe(true);
    } finally {
      await recoveredCore.shutdown();
    }
  });
});
