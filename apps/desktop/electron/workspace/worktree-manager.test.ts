import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { describe, expect, it } from 'vitest';
import { GitWorktreeManager } from './worktree-manager.js';

describe('GitWorktreeManager (FR9)', () => {
  it('creates isolated worktrees per task on separate branches and removes them cleanly', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-wt-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'appdata');
    fs.mkdirSync(repoDir, { recursive: true });

    try {
      const git = simpleGit(repoDir);
      await git.init();
      await git.addConfig('user.name', 'Test User');
      await git.addConfig('user.email', 'test@example.com');
      fs.writeFileSync(path.join(repoDir, 'README.md'), '# Repo\n');
      await git.add('README.md');
      await git.commit('Initial commit');

      const mgr = new GitWorktreeManager(dataDir);
      const wt1 = await mgr.createTaskWorktree('task-alpha', 0, repoDir);
      const wt2 = await mgr.createTaskWorktree('task-beta', 0, repoDir);

      expect(wt1.isGitRepo).toBe(true);
      expect(wt2.isGitRepo).toBe(true);
      expect(wt1.worktreePath).not.toBe(wt2.worktreePath);
      expect(wt1.branchName).not.toBe(wt2.branchName);
      expect(fs.existsSync(path.join(wt1.worktreePath, 'README.md'))).toBe(true);
      expect(fs.existsSync(path.join(wt2.worktreePath, 'README.md'))).toBe(true);

      await mgr.removeTaskWorktree(wt1.repoTopLevel!, wt1.worktreePath, wt1.branchName);
      await mgr.removeTaskWorktree(wt2.repoTopLevel!, wt2.worktreePath, wt2.branchName);
      expect(fs.existsSync(wt1.worktreePath)).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
