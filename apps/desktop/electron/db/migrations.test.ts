import { describe, expect, it } from 'vitest';
import {
  ALL_MIGRATIONS,
  MIGRATION_001_INITIAL,
  MIGRATION_002_APP_SETTINGS,
  MIGRATION_003_TASK_QUEUE,
  MIGRATION_004_PAIRED_DEVICES_META,
  MIGRATION_005_WORKSPACE_PRESETS,
  MIGRATION_006_ACCOUNT_PROJECTS,
  MIGRATION_007_TASK_PERMISSION_MODE,
  MIGRATION_008_ACCOUNT_AUTH_METHOD,
} from './migrations.js';
import { openSqliteDatabase } from './sqlite.js';

describe('001_initial_entities migration', () => {
  it('creates all PRD entity tables with indexes and cascade deletes', () => {
    const conn = openSqliteDatabase(':memory:');
    try {
      const applied = conn.runMigrations(ALL_MIGRATIONS);
      expect(applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);

      const tables = conn.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .all() as Array<{ name: string }>;

      const names = tables.map((t) => t.name);
      expect(names).toEqual(
        expect.arrayContaining([
          'accounts',
          'account_projects',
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

      // Verify cascading delete from account -> task -> workspace_roots/messages & account_projects
      conn.db
        .prepare(
          'INSERT INTO accounts (id, label, profile_folder, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run('a1', 'Account 1', '/tmp/p1', 'idle', 1, 1);

      conn.db
        .prepare(
          'INSERT INTO account_projects (id, account_id, folder_path, display_name, default_mode, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run('p1', 'a1', '/repo/app', 'app', 'editable', 2, 2);

      conn.db
        .prepare(
          'INSERT INTO tasks (id, account_id, title, state, model, effort, project_folder, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run('t1', 'a1', 'Test task', 'running', 'gemini-4-hydrogen', 'medium', '/repo/app', 2);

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
      const remainingProjects = conn.db
        .prepare('SELECT COUNT(*) as c FROM account_projects')
        .get() as { c: number };
      expect(remainingTasks.c).toBe(0);
      expect(remainingMessages.c).toBe(0);
      expect(remainingProjects.c).toBe(0);
    } finally {
      conn.close();
    }
  });

  it('backfills tasks.project_folder and account_projects when upgrading from v5 to v6', () => {
    const conn = openSqliteDatabase(':memory:');
    try {
      conn.runMigrations([
        MIGRATION_001_INITIAL,
        MIGRATION_002_APP_SETTINGS,
        MIGRATION_003_TASK_QUEUE,
        MIGRATION_004_PAIRED_DEVICES_META,
        MIGRATION_005_WORKSPACE_PRESETS,
      ]);

      conn.db
        .prepare(
          'INSERT INTO accounts (id, label, profile_folder, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run('a1', 'sayan@gmail.com', '/tmp/p1', 'idle', 1, 1);

      conn.db
        .prepare(
          'INSERT INTO tasks (id, account_id, title, state, model, effort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run('t1', 'a1', 'Check portfolio', 'done', 'gemini-4-hydrogen', 'medium', 100);

      conn.db
        .prepare('INSERT INTO workspace_roots (id, task_id, folder_path, mode) VALUES (?, ?, ?, ?)')
        .run('wr1', 't1', '/Users/sayan/portfolio-2.0', 'editable');

      const upgraded = conn.runMigrations([
        MIGRATION_006_ACCOUNT_PROJECTS,
        MIGRATION_007_TASK_PERMISSION_MODE,
        MIGRATION_008_ACCOUNT_AUTH_METHOD,
      ]);
      expect(upgraded).toEqual([6, 7, 8]);

      const accountRow = conn.db
        .prepare('SELECT auth_method FROM accounts WHERE id = ?')
        .get('a1') as { auth_method: string };
      expect(accountRow.auth_method).toBe('oauth-personal');

      const taskRow = conn.db
        .prepare('SELECT project_folder, permission_mode FROM tasks WHERE id = ?')
        .get('t1') as {
        project_folder: string | null;
        permission_mode: string;
      };
      expect(taskRow.project_folder).toBe('/Users/sayan/portfolio-2.0');
      expect(taskRow.permission_mode).toBe('default');

      const projRows = conn.db
        .prepare('SELECT account_id, folder_path, default_mode FROM account_projects')
        .all() as Array<{ account_id: string; folder_path: string; default_mode: string }>;
      expect(projRows).toEqual([
        { account_id: 'a1', folder_path: '/Users/sayan/portfolio-2.0', default_mode: 'editable' },
      ]);
    } finally {
      conn.close();
    }
  });
});
