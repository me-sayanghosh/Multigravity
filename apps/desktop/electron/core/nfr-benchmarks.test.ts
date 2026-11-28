import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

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

describe('Backend NFR Benchmarks (Step 069)', () => {
  it('boots AppCore + SQLite + migrations in well under 5000ms', async () => {
    const dataDir = makeTempDir('mg-nfr-boot-');
    const t0 = performance.now();
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    const boot = await core.getBootState();
    const bootMs = performance.now() - t0;

    expect(boot.accounts).toEqual([]);
    expect(bootMs).toBeLessThan(5000);
    await core.shutdown();
  });

  it('persists accounts, tasks, messages, and settings cleanly across restart and isolates crashes', async () => {
    const dataDir = makeTempDir('mg-nfr-persist-');
    const adapter1 = new MockEngineAdapter();
    const core1 = new AppCore({ dataDir, adapter: adapter1 });

    const acc1 = await core1.addAccount('Alpha');
    const acc2 = await core1.addAccount('Beta');
    core1.updateSettings({ keepAwake: true });

    const t1 = await core1.createTask({
      accountId: acc1.id,
      title: 'Task Alpha',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });
    const t2 = await core1.createTask({
      accountId: acc2.id,
      title: 'Task Beta',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });

    adapter1.failAccountNextPrompt.set(acc1.id, 'crash');
    await Promise.all([
      core1.sendPrompt(t1.id, 'Will crash'),
      core1.sendPrompt(t2.id, 'Healthy run'),
    ]);

    expect(core1.accounts.getById(acc1.id)?.status).toBe('error');
    expect(core1.accounts.getById(acc2.id)?.status).toBe('done');
    await core1.shutdown();

    const core2 = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const boot = await core2.getBootState();
      expect(boot.accounts).toHaveLength(2);
      expect(boot.tasks).toHaveLength(2);
      expect(boot.settings?.keepAwake).toBe(true);
      expect(core2.listMessages(t2.id).some((m) => m.content.includes('Healthy run'))).toBe(true);
    } finally {
      await core2.shutdown();
    }
  });
});
