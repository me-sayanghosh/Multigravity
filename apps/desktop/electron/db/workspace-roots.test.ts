import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppCore } from '../core/app-core.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';

describe('WorkspaceRootRepository (FR7)', () => {
  it('persists multiple editable and read-only folders per task with ignore patterns', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-roots-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Multi-folder task',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [
          { folderPath: '/repo/app', mode: 'editable' },
          { folderPath: '/repo/docs', mode: 'read_only', ignorePatterns: ['dist', '*.pdf'] },
        ],
      });

      const roots = core.workspaceRoots.listByTask(task.id);
      expect(roots).toHaveLength(2);
      expect(roots[0]?.mode).toBe('editable');
      expect(roots[1]?.mode).toBe('read_only');
      expect(roots[1]?.ignorePatterns).toEqual(['dist', '*.pdf']);

      core.workspaceRoots.updateMode(roots[1]!.id, 'editable');
      core.workspaceRoots.updateWorktree(roots[0]!.id, '/wt/task-1', 'mg/task-1');
      core.workspaceRoots.updateIgnorePatterns(task.id, '/repo/docs', [
        'dist',
        '*.log',
        'coverage',
      ]);

      const updated = core.workspaceRoots.listByTask(task.id);
      expect(updated[0]?.worktreePath).toBe('/wt/task-1');
      expect(updated[1]?.mode).toBe('editable');
      expect(updated[1]?.ignorePatterns).toEqual(['dist', '*.log', 'coverage']);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
