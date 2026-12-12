import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { describe, expect, it } from 'vitest';
import { type Account, type Task } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

const ACCOUNT_COUNT = 6;

describe('6-account concurrent task orchestration and resume (FR3)', () => {
  it('runs 6 concurrent account engines on isolated worktrees and supports stop + resume across restart', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-six-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'appdata');
    fs.mkdirSync(repoDir, { recursive: true });

    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Test User');
    await git.addConfig('user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'app.ts'), 'export const v = 1;\n');
    await git.add('app.ts');
    await git.commit('init');

    try {
      const core1 = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
      const accounts: Account[] = [];
      const tasks: Task[] = [];

      for (let i = 0; i < ACCOUNT_COUNT; i++) {
        const acc = await core1.addAccount(`Account ${i + 1}`);
        accounts.push(acc);
        const task = await core1.createTask({
          accountId: acc.id,
          title: `Parallel Task ${i + 1}`,
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          folders: [{ folderPath: repoDir, mode: 'editable' }],
        });
        tasks.push(task);
      }

      // Run all 6 prompts concurrently
      await Promise.all(tasks.map((t, i) => core1.sendPrompt(t.id, `Run task ${i + 1}`)));

      expect(core1.supervisor.activeCount()).toBe(6);
      for (const acc of accounts) {
        expect(core1.accounts.getById(acc.id)?.status).toBe('done');
      }

      // Stop task 1 cleanly
      await core1.stopTask(tasks[0]!.id);
      expect(core1.tasks.getById(tasks[0]!.id)?.state).toBe('cancelled');
      await core1.shutdown();

      // Restart and resume task 1 with preserved worktree + conversationId
      const core2 = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
      await core2.sendPrompt(tasks[0]!.id, 'Resume work');
      const resumedTask = core2.tasks.getById(tasks[0]!.id);
      expect(resumedTask?.state).toBe('done');
      const msgs = core2.listMessages(tasks[0]!.id);
      expect(msgs.some((m) => m.content === 'Resume work')).toBe(true);
      await core2.shutdown();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
