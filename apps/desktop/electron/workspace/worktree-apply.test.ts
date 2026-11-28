import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { describe, expect, it } from 'vitest';
import { WorktreeApplyConflictError, applyWorktreeChangesToTarget } from './worktree-apply.js';
import { GitWorktreeManager } from './worktree-manager.js';

describe('WorktreeApplyService (FR8 / FR9)', () => {
  it('applies approved worktree modifications and new files cleanly to the target repo', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-apply-ok-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'appdata');
    fs.mkdirSync(repoDir, { recursive: true });

    try {
      const git = simpleGit(repoDir);
      await git.init();
      await git.addConfig('user.name', 'Test User');
      await git.addConfig('user.email', 'test@example.com');
      fs.writeFileSync(path.join(repoDir, 'file.txt'), 'line 1\nline 2\n');
      await git.add('.');
      await git.commit('initial');

      const mgr = new GitWorktreeManager(dataDir);
      const wt = await mgr.createTaskWorktree('task-1', 0, repoDir);

      fs.writeFileSync(path.join(wt.worktreePath, 'file.txt'), 'line 1\nline 2 edited\n');
      fs.writeFileSync(path.join(wt.worktreePath, 'created.txt'), 'brand new\n');

      const applied = await applyWorktreeChangesToTarget(wt.worktreePath, repoDir);
      expect(applied).toEqual(expect.arrayContaining(['file.txt', 'created.txt']));
      expect(fs.readFileSync(path.join(repoDir, 'file.txt'), 'utf8')).toBe(
        'line 1\nline 2 edited\n'
      );
      expect(fs.readFileSync(path.join(repoDir, 'created.txt'), 'utf8')).toBe('brand new\n');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects conflicting edits safely without corrupting the target repo', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-apply-conflict-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'appdata');
    fs.mkdirSync(repoDir, { recursive: true });

    try {
      const git = simpleGit(repoDir);
      await git.init();
      await git.addConfig('user.name', 'Test User');
      await git.addConfig('user.email', 'test@example.com');
      fs.writeFileSync(path.join(repoDir, 'file.txt'), 'base line\n');
      await git.add('.');
      await git.commit('initial');

      const mgr = new GitWorktreeManager(dataDir);
      const wt = await mgr.createTaskWorktree('task-c', 0, repoDir);

      // Agent edits worktree, user edits original repo differently
      fs.writeFileSync(path.join(wt.worktreePath, 'file.txt'), 'agent version\n');
      fs.writeFileSync(path.join(repoDir, 'file.txt'), 'user conflicting version\n');

      await expect(applyWorktreeChangesToTarget(wt.worktreePath, repoDir)).rejects.toThrow(
        WorktreeApplyConflictError
      );
      expect(fs.readFileSync(path.join(repoDir, 'file.txt'), 'utf8')).toBe(
        'user conflicting version\n'
      );
      // Verify temporary `git add -A` inside applyWorktreeChangesToTarget was rolled back cleanly
      const wtStatus = await simpleGit(wt.worktreePath).status();
      expect(wtStatus.staged).toEqual([]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
