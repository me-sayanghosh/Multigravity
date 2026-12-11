import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_MIGRATIONS } from '../db/migrations.js';
import { AccountRepository } from '../db/repositories.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { NotificationService, type NotificationDriver } from './notification-service.js';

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

describe('NotificationService (FR13)', () => {
  it('fires deduplicated, throttled notifications on task_done, approval_needed, and quota_hit with click-to-focus', () => {
    const dir = makeTempDir('mg-notif-');
    const conn = openSqliteDatabase(path.join(dir, 'test.sqlite'));
    try {
      conn.runMigrations(ALL_MIGRATIONS);
      const accounts = new AccountRepository(conn.db);
      const acc = accounts.create({ label: 'Work', profileFolder: path.join(dir, 'p1') });

      const shown: Array<{ title: string; body: string; onClick: () => void }> = [];
      const driver: NotificationDriver = {
        isSupported: () => true,
        show: (opts) => shown.push(opts),
      };
      const focusSpy = vi.fn();
      let clock = 10_000;

      const svc = new NotificationService({
        driver,
        accounts,
        onFocusTask: focusSpy,
        cooldownMs: 3000,
        nowFn: () => clock,
      });

      // Running -> done triggers task_done once; duplicate finished event is ignored
      svc.handleEvent({
        type: 'task:updated',
        task: {
          id: 't1',
          accountId: acc.id,
          title: 'Build notification pipeline',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 1,
          finishedAt: null,
        },
      });
      const doneEvent = {
        type: 'task:updated' as const,
        task: {
          id: 't1',
          accountId: acc.id,
          title: 'Build notification pipeline',
          state: 'done' as const,
          model: 'gemini-4-hydrogen',
          effort: 'medium' as const,
          conversationId: null,
          createdAt: 1,
          finishedAt: 50,
        },
      };
      expect(svc.handleEvent(doneEvent)).toBe(true);
      expect(svc.handleEvent(doneEvent)).toBe(false);
      expect(shown[0]?.title).toContain('Task completed');

      // Approval needed triggers notification + click focuses account & task
      expect(
        svc.handleEvent({
          type: 'approval:requested',
          approval: {
            id: 'apr-1',
            accountId: acc.id,
            taskId: 't1',
            title: 'Run test',
            kind: 'execute',
            riskLevel: 'high',
            commandOrPath: 'rm -rf dist',
            createdAt: 2,
          },
        })
      ).toBe(true);
      // Throttled within cooldown window even with distinct approval id
      expect(
        svc.handleEvent({
          type: 'approval:requested',
          approval: {
            id: 'apr-2',
            accountId: acc.id,
            taskId: 't1',
            title: 'Run test 2',
            kind: 'execute',
            riskLevel: 'high',
            commandOrPath: 'rm -rf tmp',
            createdAt: 3,
          },
        })
      ).toBe(false);

      // Advance clock past cooldown -> quota_hit fires cleanly
      clock += 4000;
      expect(
        svc.handleEvent({
          type: 'engine:error',
          accountId: acc.id,
          taskId: 't1',
          code: 'QUOTA_HIT',
          message: 'Quota exceeded',
        })
      ).toBe(true);
      expect(shown).toHaveLength(3);

      shown[1]!.onClick();
      expect(focusSpy).toHaveBeenCalledWith(acc.id, 't1');

      // Respects disabled state cleanly
      svc.setEnabled(false);
      expect(svc.isEnabled()).toBe(false);
      expect(
        svc.handleEvent({
          type: 'approval:requested',
          approval: {
            id: 'apr-3',
            accountId: acc.id,
            taskId: 't1',
            title: 'Should be suppressed',
            kind: 'execute',
            riskLevel: 'medium',
            commandOrPath: 'ls',
            createdAt: 4,
          },
        })
      ).toBe(false);
      expect(shown).toHaveLength(3);
    } finally {
      conn.close();
    }
  });
});
