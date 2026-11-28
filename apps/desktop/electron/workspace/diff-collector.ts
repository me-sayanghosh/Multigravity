import fs from 'node:fs';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import type { ChangedFileEntry } from '@multigravity/shared';

export interface CollectedDiff {
  files: ChangedFileEntry[];
  diff: string;
}

function countDiffLines(diffText: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) continue;
    if (line.startsWith('+')) additions += 1;
    else if (line.startsWith('-')) deletions += 1;
  }
  return { additions, deletions };
}

function buildUntrackedFileDiff(relPosix: string, content: string): string {
  const lines = content.split('\n');
  const body = lines.map((l) => `+${l}`).join('\n');
  return [
    `diff --git a/${relPosix} b/${relPosix}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${relPosix}`,
    `@@ -0,0 +1,${lines.length} @@`,
    body,
  ].join('\n');
}

export async function collectWorktreeDiff(worktreePath: string): Promise<CollectedDiff> {
  const resolved = path.resolve(worktreePath);
  if (!fs.existsSync(resolved)) {
    return { files: [], diff: '' };
  }

  const git = simpleGit(resolved);
  const isRepo = await git.checkIsRepo().catch(() => false);
  if (!isRepo) {
    return { files: [], diff: '' };
  }

  const status = await git.status();
  const files: ChangedFileEntry[] = [];
  const diffChunks: string[] = [];

  for (const file of status.files) {
    const filePath = file.path;
    const isUntracked = file.working_dir === '?' || file.index === '?';
    const isDeleted = file.working_dir === 'D' || file.index === 'D';
    const isAdded = isUntracked || file.index === 'A';
    const isRenamed = file.index === 'R';

    if (isUntracked) {
      const fullPath = path.join(resolved, filePath);
      let patch = '';
      let additions = 0;
      try {
        const raw = fs.readFileSync(fullPath, 'utf8');
        patch = buildUntrackedFileDiff(filePath, raw);
        additions = raw.split('\n').length;
      } catch {
        patch = `diff --git a/${filePath} b/${filePath}\nnew binary file\n`;
      }
      diffChunks.push(patch);
      files.push({ path: filePath, status: 'added', additions, deletions: 0 });
      continue;
    }

    const filePatch = await git.diff(['HEAD', '--', filePath]).catch(() => '');
    if (filePatch) diffChunks.push(filePatch.trimEnd());
    const counts = countDiffLines(filePatch);

    files.push({
      path: filePath,
      status: isDeleted ? 'deleted' : isAdded ? 'added' : isRenamed ? 'renamed' : 'modified',
      additions: counts.additions,
      deletions: counts.deletions,
    });
  }

  return {
    files,
    diff: diffChunks.filter(Boolean).join('\n\n'),
  };
}

export async function readWorktreeFileSides(
  worktreePath: string,
  relFilePath: string
): Promise<{ before: string; after: string }> {
  const resolved = path.resolve(worktreePath);
  const git = simpleGit(resolved);
  const before = await git.show([`HEAD:${relFilePath}`]).catch(() => '');
  const fullAfterPath = path.resolve(resolved, relFilePath);
  const rel = path.relative(resolved, fullAfterPath);
  const safe = rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  const after =
    safe && fs.existsSync(fullAfterPath) && fs.statSync(fullAfterPath).isFile()
      ? fs.readFileSync(fullAfterPath, 'utf8')
      : '';
  return { before, after };
}
