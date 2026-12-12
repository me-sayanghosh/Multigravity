import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { type Account, type Task } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

const ACCOUNT_COUNT = 6;

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('6-Account Concurrency & Fault-Isolation Stress Test', () => {
  it('isolates crashes, quota hits, and auth errors across 6 simultaneous accounts without degrading healthy accounts', async () => {
    const dataDir = makeTempDir('mg-stress-6-');
    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });

    try {
      const accounts: Account[] = [];
      const tasks: Task[] = [];
      for (let i = 0; i < ACCOUNT_COUNT; i++) {
        const acc = await core.addAccount(`Account ${i + 1}`);
        accounts.push(acc);
        const task = await core.createTask({
          accountId: acc.id,
          title: `Concurrent Stress Task ${i + 1}`,
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          folders: [],
        });
        tasks.push(task);
      }

      // Inject 3 distinct simultaneous failures on accounts 0..2 while 3..5 run normally
      adapter.failAccountNextPrompt.set(accounts[0]!.id, 'crash');
      adapter.failAccountNextPrompt.set(accounts[1]!.id, 'quota_hit');
      adapter.failAccountNextPrompt.set(accounts[2]!.id, 'auth_required');

      await Promise.all(tasks.map((t, idx) => core.sendPrompt(t.id, `Stress prompt ${idx + 1}`)));

      // Crashed account -> error, isolated
      expect(core.accounts.getById(accounts[0]!.id)?.status).toBe('error');
      expect(core.tasks.getById(tasks[0]!.id)?.state).toBe('error');

      // Quota-hit account -> quota_hit, other accounts NEVER pooled/affected
      expect(core.accounts.getById(accounts[1]!.id)?.status).toBe('quota_hit');
      expect(core.tasks.getById(tasks[1]!.id)?.state).toBe('quota_hit');

      // Auth-required account -> error with explicit sign-in message
      expect(core.accounts.getById(accounts[2]!.id)?.status).toBe('error');
      const msgs2 = core.listMessages(tasks[2]!.id);
      expect(msgs2.some((m) => m.content.toLowerCase().includes('authentication required'))).toBe(
        true
      );

      // Healthy accounts 3..5 completed cleanly with zero cross-account message leakage
      for (let i = 3; i < ACCOUNT_COUNT; i++) {
        const accId = accounts[i]!.id;
        const tId = tasks[i]!.id;
        expect(core.accounts.getById(accId)?.status).toBe('done');
        expect(core.tasks.getById(tId)?.state).toBe('done');
        const msgs = core.listMessages(tId);
        expect(msgs.some((m) => m.content.includes(`[${accId}]`))).toBe(true);
        expect(msgs.some((m) => m.content.includes(`Stress prompt ${i + 1}`))).toBe(true);
        for (let other = 0; other < ACCOUNT_COUNT; other++) {
          if (other !== i) {
            expect(msgs.some((m) => m.content.includes(`[${accounts[other]!.id}]`))).toBe(false);
          }
        }
      }

      // Recover the crashed account cleanly while other sessions remain intact
      await core.sendPrompt(tasks[0]!.id, 'Recover after crash');
      expect(core.accounts.getById(accounts[0]!.id)?.status).toBe('done');
      expect(core.tasks.getById(tasks[0]!.id)?.state).toBe('done');
    } finally {
      await core.shutdown();
    }
  });
});
