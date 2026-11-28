import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import type { WorkspaceRoot } from '@multigravity/shared';

export interface WorktreeApplyResult {
  appliedFiles: string[];
  skippedRoots: string[];
}

export class WorktreeApplyConflictError extends Error {
  constructor(
    public readonly targetRoot: string,
    message: string
  ) {
    super(`Merge conflict in ${targetRoot}: ${message}`);
    this.name = 'WorktreeApplyConflictError';
  }
}

export async function applyWorktreeChangesToTarget(
  worktreePath: string,
  targetFolderPath: string
): Promise<string[]> {
  const resolvedWorktree = path.resolve(worktreePath);
  const resolvedTarget = path.resolve(targetFolderPath);

  if (resolvedWorktree === resolvedTarget) {
    return [];
  }

  const wtGit = simpleGit(resolvedWorktree);
  const targetGit = simpleGit(resolvedTarget);

  const status = await wtGit.status();
  if (status.files.length === 0) {
    return [];
  }

  // Stage all worktree changes temporarily so `git diff --cached` includes added/modified/deleted files cleanly
  await wtGit.add(['-A']);
  let patch = '';
  try {
    patch = await wtGit.raw(['diff', '--cached', '--binary']);
  } finally {
    await wtGit.reset(['HEAD']).catch(() => undefined);
  }

  if (!patch.trim()) {
    return [];
  }

  const tmpPatch = path.join(
    os.tmpdir(),
    `mg-apply-${Date.now()}-${Math.random().toString(36).slice(2)}.patch`
  );
  fs.writeFileSync(tmpPatch, patch, 'utf8');

  try {
    try {
      await targetGit.raw(['apply', '--check', tmpPatch]);
    } catch (err) {
      throw new WorktreeApplyConflictError(
        resolvedTarget,
        err instanceof Error ? err.message : String(err)
      );
    }

    await targetGit.raw(['apply', tmpPatch]);
    return status.files.map((f) => f.path);
  } finally {
    fs.rmSync(tmpPatch, { force: true });
  }
}

export async function applyApprovedTaskRoots(
  roots: readonly WorkspaceRoot[]
): Promise<WorktreeApplyResult> {
  const appliedFiles: string[] = [];
  const skippedRoots: string[] = [];

  for (const root of roots) {
    if (root.mode !== 'editable' || !root.worktreePath) {
      skippedRoots.push(root.folderPath);
      continue;
    }
    const files = await applyWorktreeChangesToTarget(root.worktreePath, root.folderPath);
    appliedFiles.push(...files);
  }

  return { appliedFiles, skippedRoots };
}
