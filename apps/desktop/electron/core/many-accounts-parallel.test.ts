import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { simpleGit } from 'simple-git';
import { afterEach, describe, expect, it } from 'vitest';
import { type Account, type Task } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

const ACCOUNT_COUNT = 6;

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

describe('Many accounts running in parallel', () => {
  it('onboards up to 6 accounts in well under 2 minutes and executes parallel worktrees with zero cross-account sign-outs', async () => {
    const tmp = makeTempDir('mg-gate3-');
    const dataDir = path.join(tmp, 'appdata');
    const repoDir = path.join(tmp, 'repo');
    fs.mkdirSync(repoDir, { recursive: true });

    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Parallel accounts');
    await git.addConfig('user.email', 'gate3@example.com');
    fs.writeFileSync(path.join(repoDir, 'main.ts'), 'export const gate = 3;\n');
    await git.add('main.ts');
    await git.commit('init');

    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });

    try {
      const onboardStart = performance.now();
      const accounts: Account[] = [];
      for (let i = 0; i < ACCOUNT_COUNT; i++) {
        accounts.push(await core.addAccount(`Gate3-Acc-${i + 1}`));
      }
      const onboardMs = performance.now() - onboardStart;
      expect(onboardMs).toBeLessThan(120_000);
      expect(new Set(accounts.map((a) => a.profileFolder)).size).toBe(ACCOUNT_COUNT);

      const tasks: Task[] = [];
      for (const acc of accounts) {
        tasks.push(
          await core.createTask({
            accountId: acc.id,
            title: `Parallel Gate3 ${acc.label}`,
            model: 'gemini-4-hydrogen',
            effort: 'medium',
            folders: [{ folderPath: repoDir, mode: 'editable' }],
          })
        );
      }

      // Trigger fault on account 0 & quota on account 1; accounts 2..5 must finish unaffected
      adapter.failAccountNextPrompt.set(accounts[0]!.id, 'crash');
      adapter.failAccountNextPrompt.set(accounts[1]!.id, 'quota_hit');

      await Promise.all(tasks.map((t, i) => core.sendPrompt(t.id, `Parallel task ${i + 1}`)));

      expect(core.accounts.getById(accounts[0]!.id)?.status).toBe('error');
      expect(core.accounts.getById(accounts[1]!.id)?.status).toBe('quota_hit');

      const healthyStatuses = accounts.slice(2).map((a) => core.accounts.getById(a.id)?.status);
      expect(healthyStatuses).toEqual(['done', 'done', 'done', 'done']);

      // All 6 isolated profile directories remain intact (0 forced sign-outs)
      for (const acc of accounts) {
        expect(fs.existsSync(acc.profileFolder)).toBe(true);
      }
    } finally {
      await core.shutdown();
    }
  });
});
