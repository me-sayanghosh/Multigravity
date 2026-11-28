import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppCore } from '../core/app-core.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';

describe('WorkspacePresetRepository & Multi-Account Launch (Step 111)', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('saves 4-account workspace preset to SQLite and launches tasks restoring accounts, folders, model, and effort', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-presets-'));
    dirs.push(tmp);
    const dataDir = path.join(tmp, 'appdata');

    const repoDirs = [1, 2, 3, 4].map((idx) => {
      const dir = path.join(tmp, `repo-${idx}`);
      fs.mkdirSync(dir, { recursive: true });
      execFileSync('git', ['init'], { cwd: dir });
      execFileSync('git', ['config', 'user.name', 'Preset Test'], { cwd: dir });
      execFileSync('git', ['config', 'user.email', 'preset@example.com'], { cwd: dir });
      fs.writeFileSync(path.join(dir, 'README.md'), `# Repo ${idx}\n`);
      execFileSync('git', ['add', 'README.md'], { cwd: dir });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: dir });
      return dir;
    });

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const a1 = await core.addAccount('Acc 1');
      const a2 = await core.addAccount('Acc 2');
      const a3 = await core.addAccount('Acc 3');
      const a4 = await core.addAccount('Acc 4');

      const saved = core.presets.save({
        name: 'Open my 4 workspaces',
        slots: [
          {
            accountId: a1.id,
            model: 'gemini-4-hydrogen',
            effort: 'high',
            folders: [{ folderPath: repoDirs[0]!, mode: 'editable' }],
          },
          {
            accountId: a2.id,
            model: 'gemini-4-hydrogen',
            effort: 'medium',
            folders: [{ folderPath: repoDirs[1]!, mode: 'read_only' }],
          },
          {
            accountId: a3.id,
            model: 'gemini-4-hydrogen',
            effort: 'low',
            folders: [{ folderPath: repoDirs[2]!, mode: 'editable' }],
          },
          {
            accountId: a4.id,
            model: 'gemini-4-hydrogen',
            effort: 'xhigh',
            folders: [{ folderPath: repoDirs[3]!, mode: 'editable' }],
          },
        ],
      });

      expect(core.presets.list()).toHaveLength(1);
      expect(core.presets.getById(saved.id)?.slots).toHaveLength(4);

      const launched = await core.launchWorkspacePreset(saved.id);
      expect(launched).toHaveLength(4);
      expect(launched.map((t) => t.effort)).toEqual(['high', 'medium', 'low', 'xhigh']);
      expect(launched.map((t) => t.accountId)).toEqual([a1.id, a2.id, a3.id, a4.id]);

      const a2Roots = core.workspaceRoots.listByTask(launched[1]!.id);
      expect(a2Roots[0]?.mode).toBe('read_only');
      expect(a2Roots[0]?.folderPath).toBe(repoDirs[1]);

      const a1Roots = core.workspaceRoots.listByTask(launched[0]!.id);
      expect(a1Roots[0]?.worktreePath).toBeTruthy();

      core.presets.delete(saved.id);
      expect(core.presets.list()).toHaveLength(0);
    } finally {
      await core.shutdown();
    }
  });
});
