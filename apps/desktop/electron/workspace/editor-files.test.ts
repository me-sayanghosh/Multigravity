import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppCore } from '../core/app-core.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';

describe('WorkspaceCodeEditor FS IPC & Live Diff Refresh (Step 110)', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('reads/writes editable git worktree, auto-refreshes ChangeSet diff, and blocks read-only writes and path escapes', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-editor-fs-'));
    dirs.push(tmp);
    const dataDir = path.join(tmp, 'appdata');
    const editRepo = path.join(tmp, 'edit-repo');
    const refDir = path.join(tmp, 'ref-docs');
    fs.mkdirSync(editRepo, { recursive: true });
    fs.mkdirSync(refDir, { recursive: true });

    execFileSync('git', ['init'], { cwd: editRepo });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: editRepo });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: editRepo });
    fs.writeFileSync(path.join(editRepo, 'app.ts'), 'export const port = 3000;\n');
    execFileSync('git', ['add', 'app.ts'], { cwd: editRepo });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: editRepo });

    fs.writeFileSync(path.join(refDir, 'guide.md'), '# Reference Only\n');

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const account = await core.addAccount('Editor User');
      const task = await core.createTask({
        accountId: account.id,
        title: 'Edit Port Task',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [
          { folderPath: editRepo, mode: 'editable' },
          { folderPath: refDir, mode: 'read_only' },
        ],
      });

      const files = await core.listTaskEditorFiles(task.id);
      const editableEntry = files.find((f) => f.relativePath === 'app.ts');
      const refEntry = files.find((f) => f.relativePath === 'guide.md');
      expect(editableEntry?.readOnly).toBe(false);
      expect(refEntry?.readOnly).toBe(true);

      const original = await core.readTaskEditorFile(
        task.id,
        editableEntry!.rootFolderPath,
        'app.ts'
      );
      expect(original).toContain('3000');

      // Saving editable worktree file automatically refreshes ChangeSet diff
      const updatedChangeSet = await core.writeTaskEditorFile(
        task.id,
        editableEntry!.rootFolderPath,
        'app.ts',
        'export const port = 8080;\n'
      );
      expect(updatedChangeSet).not.toBeNull();
      expect(updatedChangeSet!.diff).toContain('-export const port = 3000;');
      expect(updatedChangeSet!.diff).toContain('+export const port = 8080;');
      // Primary repo stays clean until DiffReview approval!
      expect(fs.readFileSync(path.join(editRepo, 'app.ts'), 'utf8')).toContain('3000');

      // Read-only reference folder write blocked
      await expect(
        core.writeTaskEditorFile(task.id, refEntry!.rootFolderPath, 'guide.md', '# Hacked\n')
      ).rejects.toThrowError(/Read-only lock/);

      // Path traversal blocked
      await expect(
        core.readTaskEditorFile(task.id, refEntry!.rootFolderPath, '../edit-repo/app.ts')
      ).rejects.toThrowError(/escapes attached workspace root boundary/);
    } finally {
      await core.shutdown();
    }
  });
});
