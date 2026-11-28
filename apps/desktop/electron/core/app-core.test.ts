import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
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
});
