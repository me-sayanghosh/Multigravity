import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { describe, expect, it } from 'vitest';
import { GitWorktreeManager } from './worktree-manager.js';

describe('GitWorktreeManager edge cases', () => {
  it('handles non-git folder, empty git repo, dirty repo, detached HEAD, and stale pruning', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-wt-edge-'));
    const dataDir = path.join(tmp, 'appdata');
    const nonGit = path.join(tmp, 'plain-dir');
    const emptyRepo = path.join(tmp, 'empty-repo');
    const dirtyRepo = path.join(tmp, 'dirty-repo');
    fs.mkdirSync(nonGit, { recursive: true });
    fs.mkdirSync(emptyRepo, { recursive: true });
    fs.mkdirSync(dirtyRepo, { recursive: true });

    try {
      const mgr = new GitWorktreeManager(dataDir);

      // 1. Non-git folder fallback
      const nonGitAlloc = await mgr.createTaskWorktree('task-1', 0, nonGit);
      expect(nonGitAlloc.isGitRepo).toBe(false);
      expect(nonGitAlloc.warning).toContain('not a git repository');

      // 2. Empty git repo (0 commits)
      await simpleGit(emptyRepo).init();
      const emptyAlloc = await mgr.createTaskWorktree('task-2', 0, emptyRepo);
      expect(emptyAlloc.isGitRepo).toBe(true);
      expect(emptyAlloc.branchName).toBeNull();
      expect(emptyAlloc.warning).toContain('no commits yet');

      // 3. Dirty repo + detached HEAD
      const git = simpleGit(dirtyRepo);
      await git.init();
      await git.addConfig('user.name', 'Test');
      await git.addConfig('user.email', 'test@example.com');
      fs.writeFileSync(path.join(dirtyRepo, 'a.txt'), 'v1\n');
      await git.add('a.txt');
      await git.commit('c1');
      const head = (await git.revparse(['HEAD'])).trim();
      await git.checkout(head); // detached HEAD
      fs.writeFileSync(path.join(dirtyRepo, 'a.txt'), 'dirty\n');

      const dirtyAlloc = await mgr.createTaskWorktree('task-3', 0, dirtyRepo);
      expect(dirtyAlloc.hasUncommittedChanges).toBe(true);
      expect(dirtyAlloc.warning).toContain('uncommitted changes');
      expect(dirtyAlloc.warning).toContain('detached HEAD');
      expect(fs.readFileSync(path.join(dirtyAlloc.worktreePath, 'a.txt'), 'utf8')).toBe('v1\n');

      // 4. Stale pruning
      const pruned = mgr.pruneStaleDirectories(new Set());
      expect(pruned).toContain('task-3');

      // 5. Fallback when `git worktree add` fails (e.g., invalid/non-writable target parent)
      const blockingFile = path.join(dataDir, 'worktrees', 'task-4');
      fs.writeFileSync(blockingFile, 'blocker');
      const fallbackAlloc = await mgr.createTaskWorktree('task-4', 0, dirtyRepo);
      expect(fallbackAlloc.worktreePath).toBe(path.resolve(dirtyRepo));
      expect(fallbackAlloc.branchName).toBeNull();
      expect(fallbackAlloc.warning).toContain('fell back to direct folder');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
