import fs from 'node:fs';
import path from 'node:path';
import { simpleGit } from 'simple-git';

export interface WorktreeAllocation {
  isGitRepo: boolean;
  repoTopLevel: string | null;
  worktreePath: string;
  branchName: string | null;
  baseCommit: string | null;
  warning?: string;
}

export class GitWorktreeManager {
  readonly worktreesRoot: string;

  constructor(baseDataDir: string) {
    this.worktreesRoot = path.resolve(baseDataDir, 'worktrees');
    fs.mkdirSync(this.worktreesRoot, { recursive: true, mode: 0o700 });
  }

  async inspectGitRepo(folderPath: string): Promise<{
    isGitRepo: boolean;
    topLevel: string | null;
    hasCommits: boolean;
    headCommit: string | null;
  }> {
    const resolved = path.resolve(folderPath);
    if (!fs.existsSync(resolved)) {
      return { isGitRepo: false, topLevel: null, hasCommits: false, headCommit: null };
    }
    const git = simpleGit(resolved);
    try {
      const isRepo = await git.checkIsRepo();
      if (!isRepo) {
        return { isGitRepo: false, topLevel: null, hasCommits: false, headCommit: null };
      }
      const topLevel = (await git.revparse(['--show-toplevel'])).trim();
      try {
        const headCommit = (await git.revparse(['HEAD'])).trim();
        return { isGitRepo: true, topLevel, hasCommits: true, headCommit };
      } catch {
        return { isGitRepo: true, topLevel, hasCommits: false, headCommit: null };
      }
    } catch {
      return { isGitRepo: false, topLevel: null, hasCommits: false, headCommit: null };
    }
  }

  async createTaskWorktree(
    taskId: string,
    rootIndex: number,
    folderPath: string
  ): Promise<WorktreeAllocation> {
    const resolvedFolder = path.resolve(folderPath);
    const info = await this.inspectGitRepo(resolvedFolder);

    if (!info.isGitRepo || !info.topLevel) {
      return {
        isGitRepo: false,
        repoTopLevel: null,
        worktreePath: resolvedFolder,
        branchName: null,
        baseCommit: null,
        warning: 'Folder is not a git repository; parallel worktree isolation is unavailable.',
      };
    }

    if (!info.hasCommits || !info.headCommit) {
      return {
        isGitRepo: true,
        repoTopLevel: info.topLevel,
        worktreePath: resolvedFolder,
        branchName: null,
        baseCommit: null,
        warning: 'Git repository has no commits yet; create an initial commit to enable worktrees.',
      };
    }

    const shortTask = taskId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'task';
    const branchName = `mg/${shortTask}-${rootIndex}-${Date.now().toString(36)}`;
    const worktreeRoot = path.join(this.worktreesRoot, shortTask, `root-${rootIndex}`);
    fs.mkdirSync(path.dirname(worktreeRoot), { recursive: true });

    const git = simpleGit(info.topLevel);
    await git.raw(['worktree', 'add', '-b', branchName, worktreeRoot, info.headCommit]);

    // Preserve sub-folder offset if user attached a subdirectory inside the repo
    const relSubdir = path.relative(info.topLevel, resolvedFolder);
    const effectivePath =
      relSubdir && !relSubdir.startsWith('..') ? path.join(worktreeRoot, relSubdir) : worktreeRoot;

    return {
      isGitRepo: true,
      repoTopLevel: info.topLevel,
      worktreePath: effectivePath,
      branchName,
      baseCommit: info.headCommit,
    };
  }

  async removeTaskWorktree(
    repoTopLevel: string,
    worktreePath: string,
    branchName: string | null
  ): Promise<void> {
    const git = simpleGit(repoTopLevel);
    try {
      await git.raw(['worktree', 'remove', '--force', worktreePath]);
    } catch {
      fs.rmSync(worktreePath, { recursive: true, force: true });
      await git.raw(['worktree', 'prune']).catch(() => undefined);
    }
    if (branchName) {
      await git.raw(['branch', '-D', branchName]).catch(() => undefined);
    }
  }
}
