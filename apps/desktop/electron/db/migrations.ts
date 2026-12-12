import type { Migration } from './sqlite.js';

export const MIGRATION_001_INITIAL: Migration = {
  version: 1,
  name: '001_initial_entities',
  sql: `
    CREATE TABLE accounts (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL UNIQUE,
      profile_folder TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'idle',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      state TEXT NOT NULL,
      model TEXT NOT NULL,
      effort TEXT NOT NULL,
      conversation_id TEXT,
      created_at INTEGER NOT NULL,
      finished_at INTEGER
    );

    CREATE INDEX idx_tasks_account_id ON tasks(account_id, created_at DESC);

    CREATE TABLE workspace_roots (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      folder_path TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('editable', 'read_only')),
      worktree_path TEXT,
      branch_name TEXT,
      ignore_patterns_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE INDEX idx_workspace_roots_task_id ON workspace_roots(task_id);

    CREATE TABLE messages (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      metadata_json TEXT,
      timestamp INTEGER NOT NULL
    );

    CREATE INDEX idx_messages_task_id ON messages(task_id, timestamp ASC);

    CREATE TABLE change_sets (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      files_json TEXT NOT NULL DEFAULT '[]',
      diff TEXT NOT NULL DEFAULT '',
      review_state TEXT NOT NULL DEFAULT 'pending',
      review_comment TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX idx_change_sets_task_id ON change_sets(task_id);

    CREATE TABLE usage_records (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      thinking_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      effort TEXT NOT NULL,
      folder_path TEXT,
      timestamp INTEGER NOT NULL
    );

    CREATE INDEX idx_usage_records_account_id ON usage_records(account_id, timestamp DESC);
    CREATE INDEX idx_usage_records_task_id ON usage_records(task_id);

    CREATE TABLE paired_devices (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      public_key TEXT NOT NULL UNIQUE,
      paired_at INTEGER NOT NULL,
      last_seen INTEGER,
      revoked INTEGER NOT NULL DEFAULT 0
    );
  `,
};

export const MIGRATION_002_APP_SETTINGS: Migration = {
  version: 2,
  name: '002_app_settings',
  sql: `
    CREATE TABLE app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `,
};

export const MIGRATION_003_TASK_QUEUE: Migration = {
  version: 3,
  name: '003_task_queue',
  sql: `
    CREATE TABLE task_queue (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      model TEXT NOT NULL,
      effort TEXT NOT NULL,
      folders_json TEXT NOT NULL DEFAULT '[]',
      position INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX idx_task_queue_account_pos ON task_queue(account_id, position ASC, created_at ASC);
  `,
};

export const MIGRATION_004_PAIRED_DEVICES_META: Migration = {
  version: 4,
  name: '004_paired_devices_meta',
  sql: `
    ALTER TABLE paired_devices ADD COLUMN signing_key TEXT;
    ALTER TABLE paired_devices ADD COLUMN session_ttl_ms INTEGER NOT NULL DEFAULT 604800000;
    ALTER TABLE paired_devices ADD COLUMN push_subscription_json TEXT;
  `,
};

export const MIGRATION_005_WORKSPACE_PRESETS: Migration = {
  version: 5,
  name: '005_workspace_presets',
  sql: `
    CREATE TABLE workspace_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slots_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `,
};

export const MIGRATION_006_ACCOUNT_PROJECTS: Migration = {
  version: 6,
  name: '006_account_projects',
  sql: `
    CREATE TABLE account_projects (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      folder_path TEXT NOT NULL,
      display_name TEXT NOT NULL,
      default_mode TEXT NOT NULL DEFAULT 'editable' CHECK (default_mode IN ('editable', 'read_only')),
      created_at INTEGER NOT NULL,
      last_used_at INTEGER NOT NULL,
      UNIQUE(account_id, folder_path)
    );

    CREATE INDEX idx_account_projects_account ON account_projects(account_id, last_used_at DESC);

    ALTER TABLE tasks ADD COLUMN project_folder TEXT;

    CREATE INDEX idx_tasks_account_project ON tasks(account_id, project_folder, created_at DESC);

    UPDATE tasks
    SET project_folder = (
      SELECT wr.folder_path
      FROM workspace_roots wr
      WHERE wr.task_id = tasks.id
      ORDER BY wr.rowid ASC
      LIMIT 1
    )
    WHERE project_folder IS NULL
      AND EXISTS (SELECT 1 FROM workspace_roots wr WHERE wr.task_id = tasks.id);

    INSERT OR IGNORE INTO account_projects (
      id,
      account_id,
      folder_path,
      display_name,
      default_mode,
      created_at,
      last_used_at
    )
    SELECT
      lower(hex(randomblob(16))),
      t.account_id,
      wr.folder_path,
      '',
      CASE WHEN MAX(wr.mode) = 'read_only' AND MIN(wr.mode) = 'read_only' THEN 'read_only' ELSE 'editable' END,
      MIN(t.created_at),
      MAX(t.created_at)
    FROM workspace_roots wr
    JOIN tasks t ON t.id = wr.task_id
    GROUP BY t.account_id, wr.folder_path;
  `,
};

export const MIGRATION_007_TASK_PERMISSION_MODE: Migration = {
  version: 7,
  name: '007_task_permission_mode',
  sql: `
    ALTER TABLE tasks ADD COLUMN permission_mode TEXT NOT NULL DEFAULT 'default';
  `,
};

export const MIGRATION_008_ACCOUNT_AUTH_METHOD: Migration = {
  version: 8,
  name: '008_account_auth_method',
  sql: `
    ALTER TABLE accounts ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'oauth-personal';
  `,
};

export const MIGRATION_009_TASK_PIN_ARCHIVE: Migration = {
  version: 9,
  name: '009_task_pin_archive',
  sql: `
    ALTER TABLE tasks ADD COLUMN pinned_at INTEGER;
    ALTER TABLE tasks ADD COLUMN archived_at INTEGER;
  `,
};

export const ALL_MIGRATIONS: readonly Migration[] = [
  MIGRATION_001_INITIAL,
  MIGRATION_002_APP_SETTINGS,
  MIGRATION_003_TASK_QUEUE,
  MIGRATION_004_PAIRED_DEVICES_META,
  MIGRATION_005_WORKSPACE_PRESETS,
  MIGRATION_006_ACCOUNT_PROJECTS,
  MIGRATION_007_TASK_PERMISSION_MODE,
  MIGRATION_008_ACCOUNT_AUTH_METHOD,
  MIGRATION_009_TASK_PIN_ARCHIVE,
];
