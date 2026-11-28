import { describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations.js';
import { AccountRepository, TaskRepository, UsageRepository } from './repositories.js';
import { openSqliteDatabase } from './sqlite.js';

describe('UsageRepository (Step 079 / FR11)', () => {
  it('persists and aggregates per-account, per-task, and per-folder token metrics accurately', () => {
    const conn = openSqliteDatabase(':memory:');
    try {
      conn.runMigrations(ALL_MIGRATIONS);
      const accounts = new AccountRepository(conn.db);
      const tasks = new TaskRepository(conn.db);
      const usage = new UsageRepository(conn.db);

      const acc1 = accounts.create({ label: 'Work', profileFolder: '/tmp/p1' });
      const acc2 = accounts.create({ label: 'Side', profileFolder: '/tmp/p2' });
      const t1 = tasks.create({
        accountId: acc1.id,
        title: 'Refactor API',
        model: 'gemini-4-hydrogen',
        effort: 'high',
      });
      const t2 = tasks.create({
        accountId: acc1.id,
        title: 'Docs pass',
        model: 'gemini-4-hydrogen',
        effort: 'low',
      });
      const t3 = tasks.create({
        accountId: acc2.id,
        title: 'Other account work',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
      });

      usage.record({
        accountId: acc1.id,
        taskId: t1.id,
        tokensIn: 1200,
        tokensOut: 300,
        thinkingTokens: 500,
        cacheReadTokens: 100,
        effort: 'high',
        folderPath: '/repo/backend',
        timestamp: 1000,
      });
      usage.record({
        accountId: acc1.id,
        taskId: t1.id,
        tokensIn: 400,
        tokensOut: 100,
        thinkingTokens: 50,
        effort: 'high',
        folderPath: '/repo/shared',
        timestamp: 2000,
      });
      usage.record({
        accountId: acc1.id,
        taskId: t2.id,
        tokensIn: 200,
        tokensOut: 50,
        effort: 'low',
        folderPath: '/repo/docs',
        timestamp: 3000,
      });
      usage.record({
        accountId: acc2.id,
        taskId: t3.id,
        tokensIn: 9999,
        tokensOut: 1000,
        effort: 'medium',
        timestamp: 3000,
      });

      expect(usage.summarizeByTask(t1.id)).toEqual({
        tokensIn: 1600,
        tokensOut: 400,
        thinkingTokens: 550,
        cacheReadTokens: 100,
        totalTokens: 2550,
      });

      expect(usage.summarizeByAccount(acc1.id)).toEqual({
        tokensIn: 1800,
        tokensOut: 450,
        thinkingTokens: 550,
        cacheReadTokens: 100,
        totalTokens: 2800,
      });

      expect(usage.summarizeByAccount(acc1.id, 2500).totalTokens).toBe(250);
      expect(usage.summarizeByAccount(acc2.id).totalTokens).toBe(10999);

      const byFolder = usage.summarizeByFolderForTask(t1.id);
      expect(byFolder).toHaveLength(2);
      expect(byFolder[0]?.folderPath).toBe('/repo/backend');
      expect(byFolder[0]?.totalTokens).toBe(2000);
      expect(byFolder[1]?.folderPath).toBe('/repo/shared');
      expect(byFolder[1]?.totalTokens).toBe(550);
    } finally {
      conn.close();
    }
  });
});
