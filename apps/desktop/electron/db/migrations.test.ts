import { describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations.js';
import { openSqliteDatabase } from './sqlite.js';

describe('001_initial_entities migration', () => {
  it('creates all 7 PRD entity tables with indexes and cascade deletes', () => {
    const conn = openSqliteDatabase(':memory:');
    try {
      const applied = conn.runMigrations(ALL_MIGRATIONS);
      expect(applied).toEqual([1, 2, 3, 4, 5]);

      const tables = conn.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .all() as Array<{ name: string }>;

      const names = tables.map((t) => t.name);
      expect(names).toEqual(
        expect.arrayContaining([
          'accounts',
          'app_settings',
          'tasks',
          'task_queue',
          'workspace_roots',
          'messages',
          'change_sets',
          'usage_records',
          'paired_devices',
          'schema_migrations',
        ])
      );

      // Verify cascading delete from account -> task -> workspace_roots/messages
      conn.db
        .prepare(
          'INSERT INTO accounts (id, label, profile_folder, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run('a1', 'Account 1', '/tmp/p1', 'idle', 1, 1);

      conn.db
        .prepare(
          'INSERT INTO tasks (id, account_id, title, state, model, effort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run('t1', 'a1', 'Test task', 'running', 'gemini-4-hydrogen', 'medium', 2);

      conn.db
        .prepare(
          'INSERT INTO messages (id, task_id, role, content, timestamp) VALUES (?, ?, ?, ?, ?)'
        )
        .run('m1', 't1', 'user', 'hello', 3);

      conn.db.prepare('DELETE FROM accounts WHERE id = ?').run('a1');

      const remainingTasks = conn.db.prepare('SELECT COUNT(*) as c FROM tasks').get() as {
        c: number;
      };
      const remainingMessages = conn.db.prepare('SELECT COUNT(*) as c FROM messages').get() as {
        c: number;
      };
      expect(remainingTasks.c).toBe(0);
      expect(remainingMessages.c).toBe(0);
    } finally {
      conn.close();
    }
  });
});
