import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { describe, expect, it } from 'vitest';
import { AppCore } from '../core/app-core.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';

describe('Parallel task worktree isolation (FR9)', () => {
  it('gives two parallel accounts separate editable worktrees on the same repo without overwriting each other', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-parallel-wt-'));
    const repoDir = path.join(tmp, 'shared-repo');
    const dataDir = path.join(tmp, 'appdata');
    fs.mkdirSync(repoDir, { recursive: true });

    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Test User');
    await git.addConfig('user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'shared.txt'), 'initial\n');
    await git.add('shared.txt');
    await git.commit('Initial commit');

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const acc1 = await core.addAccount('Account 1');
      const acc2 = await core.addAccount('Account 2');

      const [task1, task2] = await Promise.all([
        core.createTask({
          accountId: acc1.id,
          title: 'Edit shared.txt #1',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          folders: [{ folderPath: repoDir, mode: 'editable' }],
        }),
        core.createTask({
          accountId: acc2.id,
          title: 'Edit shared.txt #2',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          folders: [{ folderPath: repoDir, mode: 'editable' }],
        }),
      ]);

      const roots1 = core.workspaceRoots.listByTask(task1.id);
      const roots2 = core.workspaceRoots.listByTask(task2.id);
      const wt1 = roots1[0]!.worktreePath!;
      const wt2 = roots2[0]!.worktreePath!;

      expect(wt1).toBeTruthy();
      expect(wt2).toBeTruthy();
      expect(wt1).not.toBe(wt2);
      expect(wt1).not.toBe(repoDir);

      // Simulate both agents editing the exact same file concurrently
      fs.writeFileSync(path.join(wt1, 'shared.txt'), 'account-1 edit\n');
      fs.writeFileSync(path.join(wt2, 'shared.txt'), 'account-2 edit\n');

      expect(fs.readFileSync(path.join(repoDir, 'shared.txt'), 'utf8')).toBe('initial\n');
      expect(fs.readFileSync(path.join(wt1, 'shared.txt'), 'utf8')).toBe('account-1 edit\n');
      expect(fs.readFileSync(path.join(wt2, 'shared.txt'), 'utf8')).toBe('account-2 edit\n');
    } finally {
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
