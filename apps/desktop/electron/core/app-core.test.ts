import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IpcMain } from 'electron';
import { describe, expect, it } from 'vitest';
import { IPC_CHANNELS } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { registerAppIpcHandlers } from '../ipc-handlers.js';
import { AppCore } from './app-core.js';

describe('AppCore isolated sign-in and persistence', () => {
  it('adds account with isolated profile folder, caches models, and stores zero credentials in SQLite', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const account = await core.addAccount('Work Pro');
      expect(fs.existsSync(account.profileFolder)).toBe(true);
      expect(account.status).toBe('idle');

      const models = await core.getAccountModels(account.id);
      expect(models.length).toBeGreaterThan(0);

      // Inspect raw DB columns for accounts to ensure no secrets/tokens exist
      const cols = core.conn.db.prepare('PRAGMA table_info(accounts)').all() as Array<{
        name: string;
      }>;
      const colNames = cols.map((c) => c.name);
      expect(colNames).not.toContain('token');
      expect(colNames).not.toContain('password');

      await core.removeAccount(account.id);
      expect(fs.existsSync(account.profileFolder)).toBe(false);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('records edited commands when approving risky actions (Step 070)', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-edit-'));
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter });

    try {
      const account = await core.addAccount('Ops');
      const task = await core.createTask({
        accountId: account.id,
        title: 'Approval edit flow',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });

      const approvalIdPromise = new Promise<string>((resolve) => {
        const unsub = core.bus.subscribe((event) => {
          if (event.type === 'approval:requested') {
            unsub();
            resolve(event.approval.id);
          }
        });
      });

      const promptPromise = core.sendPrompt(task.id, 'Run cleanup');
      const approvalId = await approvalIdPromise;
      await core.respondToApproval(approvalId, true, 'rm -rf ./dist-only');
      await promptPromise;

      const msgs = core.listMessages(task.id);
      expect(
        msgs.some(
          (m) =>
            m.role === 'approval' &&
            m.content.includes('Approved with edited command: rm -rf ./dist-only')
        )
      ).toBe(true);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('clears stale ChangeSet when modified editable worktree changes are reverted back to clean', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-clean-diff-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'data');
    fs.mkdirSync(repoDir, { recursive: true });
    const { simpleGit } = await import('simple-git');
    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Test User');
    await git.addConfig('user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'file.ts'), 'export const a = 1;\n');
    await git.add('file.ts');
    await git.commit('init');

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Clean diff check',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [{ folderPath: repoDir, mode: 'editable' }],
      });
      const cs1 = await core.writeTaskEditorFile(
        task.id,
        repoDir,
        'file.ts',
        'export const a = 2;\n'
      );
      expect(cs1?.files).toHaveLength(1);

      const cs2 = await core.writeTaskEditorFile(
        task.id,
        repoDir,
        'file.ts',
        'export const a = 1;\n'
      );
      expect(cs2?.files).toEqual([]);
      expect(cs2?.diff).toBe('');
    } finally {
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('keeps reviewTaskDiff idempotent on duplicate approval and rejects invalid IPC arguments', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ipc-diff-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'data');
    fs.mkdirSync(repoDir, { recursive: true });
    const { simpleGit } = await import('simple-git');
    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Test User');
    await git.addConfig('user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'file.ts'), 'export const v = 1;\n');
    await git.add('file.ts');
    await git.commit('init');

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Idempotent approve',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [{ folderPath: repoDir, mode: 'editable' }],
      });

      const cs = await core.writeTaskEditorFile(
        task.id,
        repoDir,
        'file.ts',
        'export const v = 2;\n'
      );
      expect(cs).not.toBeNull();

      const first = await core.reviewTaskDiff(cs!.id, 'approved');
      expect(first.reviewState).toBe('approved');
      // Duplicate approval should not re-apply patch and fail with merge conflict
      const second = await core.reviewTaskDiff(cs!.id, 'approved');
      expect(second.reviewState).toBe('approved');

      // IPC handler preserves rejection contract and rejects malformed inputs
      const handlers = new Map<string, (...args: unknown[]) => unknown>();
      const fakeIpc = {
        handle(channel: string, listener: (...args: unknown[]) => unknown) {
          handlers.set(channel, listener);
        },
      } as unknown as IpcMain;
      const cleanup = registerAppIpcHandlers(fakeIpc, core, () => null);
      try {
        const stopHandler = handlers.get(IPC_CHANNELS.TASKS_STOP)!;
        await expect(stopHandler(null, '   ')).rejects.toThrow(/Invalid IPC argument/);
        const reviewHandler = handlers.get(IPC_CHANNELS.DIFF_REVIEW)!;
        await expect(reviewHandler(null, cs!.id, 'bogus')).rejects.toThrow(
          /Invalid diff review decision/
        );
      } finally {
        cleanup();
      }
    } finally {
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
