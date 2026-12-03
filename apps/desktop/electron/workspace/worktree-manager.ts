import fs from 'node:fs';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { getErrorMessage } from '@multigravity/shared';

interface GitRepoInspection {
  isGitRepo: boolean;
  topLevel: string | null;
  hasCommits: boolean;
  headCommit: string | null;
  isDirty: boolean;
  isDetachedHead: boolean;
}

function emptyRepoInfo(partial: Partial<GitRepoInspection> = {}): GitRepoInspection {
  return {
    isGitRepo: false,
    topLevel: null,
    hasCommits: false,
    headCommit: null,
    isDirty: false,
    isDetachedHead: false,
    ...partial,
  };
}

export interface WorktreeAllocation {
  isGitRepo: boolean;
  repoTopLevel: string | null;
  worktreePath: string;
  branchName: string | null;
  baseCommit: string | null;
  hasUncommittedChanges?: boolean;
  warning?: string;
}

export class GitWorktreeManager {
  readonly worktreesRoot: string;

  constructor(baseDataDir: string) {
    this.worktreesRoot = path.resolve(baseDataDir, 'worktrees');
    fs.mkdirSync(this.worktreesRoot, { recursive: true, mode: 0o700 });
  }

  async inspectGitRepo(folderPath: string): Promise<GitRepoInspection> {
    const resolved = path.resolve(folderPath);
    if (!fs.existsSync(resolved)) {
      return emptyRepoInfo();
    }
    const git = simpleGit(resolved);
    try {
      const isRepo = await git.checkIsRepo();
      if (!isRepo) {
        return emptyRepoInfo();
      }
      const topLevel = (await git.revparse(['--show-toplevel'])).trim();
      const status = await git.status();
      const isDirty = !status.isClean();
      try {
        const headCommit = (await git.revparse(['HEAD'])).trim();
        const ref = (await git.revparse(['--abbrev-ref', 'HEAD'])).trim();
        return {
          isGitRepo: true,
          topLevel,
          hasCommits: true,
          headCommit,
          isDirty,
          isDetachedHead: ref === 'HEAD',
        };
      } catch {
        return emptyRepoInfo({ isGitRepo: true, topLevel, isDirty });
      }
    } catch {
      return emptyRepoInfo();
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

    const git = simpleGit(info.topLevel);
    try {
      fs.mkdirSync(path.dirname(worktreeRoot), { recursive: true });
      await git.raw(['worktree', 'add', '-b', branchName, worktreeRoot, info.headCommit]);
    } catch (err) {
      try {
        fs.rmSync(worktreeRoot, { recursive: true, force: true });
      } catch {
        // ignore cleanup error when parent path was blocked
      }
      const msg = getErrorMessage(err);
      return {
        isGitRepo: true,
        repoTopLevel: info.topLevel,
        worktreePath: resolvedFolder,
        branchName: null,
        baseCommit: info.headCommit,
        hasUncommittedChanges: info.isDirty,
        warning: `Git worktree isolation fell back to direct folder (${msg}).`,
      };
    }

    const relSubdir = path.relative(info.topLevel, resolvedFolder);
    const effectivePath =
      relSubdir && !relSubdir.startsWith('..') ? path.join(worktreeRoot, relSubdir) : worktreeRoot;

    const warnings: string[] = [];
    if (info.isDirty) {
      warnings.push('Source repo has uncommitted changes; worktree started from committed HEAD.');
    }
    if (info.isDetachedHead) {
      warnings.push('Source repo is on a detached HEAD; worktree branched from HEAD commit.');
    }

    return {
      isGitRepo: true,
      repoTopLevel: info.topLevel,
      worktreePath: effectivePath,
      branchName,
      baseCommit: info.headCommit,
      hasUncommittedChanges: info.isDirty,
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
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

  pruneStaleDirectories(activeShortTaskIds: ReadonlySet<string>): string[] {
    if (!fs.existsSync(this.worktreesRoot)) return [];
    const removed: string[] = [];
    for (const entry of fs.readdirSync(this.worktreesRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && !activeShortTaskIds.has(entry.name)) {
        const target = path.join(this.worktreesRoot, entry.name);
        fs.rmSync(target, { recursive: true, force: true });
        removed.push(entry.name);
      }
    }
    return removed;
  }
}
