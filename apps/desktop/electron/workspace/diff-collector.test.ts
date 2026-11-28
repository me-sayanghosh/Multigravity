import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { describe, expect, it } from 'vitest';
import { collectWorktreeDiff, readWorktreeFileSides } from './diff-collector.js';

describe('GitDiffCollector (FR8)', () => {
  it('detects added, modified, and deleted files in a task worktree with accurate diffs', async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-diff-'));
    try {
      const git = simpleGit(repo);
      await git.init();
      await git.addConfig('user.name', 'Test User');
      await git.addConfig('user.email', 'test@example.com');
      fs.writeFileSync(path.join(repo, 'keep.ts'), 'const x = 1;\n');
      fs.writeFileSync(path.join(repo, 'remove.ts'), 'const y = 2;\n');
      await git.add('.');
      await git.commit('Initial');

      // Agent edits keep.ts, deletes remove.ts, adds brandNew.ts
      fs.writeFileSync(path.join(repo, 'keep.ts'), 'const x = 42;\n');
      fs.unlinkSync(path.join(repo, 'remove.ts'));
      fs.writeFileSync(path.join(repo, 'brandNew.ts'), 'export const added = true;\n');

      const collected = await collectWorktreeDiff(repo);
      const byPath = new Map(collected.files.map((f) => [f.path, f]));

      expect(byPath.get('keep.ts')?.status).toBe('modified');
      expect(byPath.get('remove.ts')?.status).toBe('deleted');
      expect(byPath.get('brandNew.ts')?.status).toBe('added');
      expect(collected.diff).toContain('const x = 42;');
      expect(collected.diff).toContain('export const added = true;');

      const sides = await readWorktreeFileSides(repo, 'keep.ts');
      expect(sides.before).toBe('const x = 1;\n');
      expect(sides.after).toBe('const x = 42;\n');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
