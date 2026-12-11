import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  getFolderDisplayName,
  isAccountAuthMethod,
  MAX_ACCOUNTS,
  type Account,
  type AccountAuthMethod,
  type AccountProject,
  type AccountStatus,
  type WorkspaceRootMode,
} from '@multigravity/shared';
import { queryAll, queryOne } from './sqlite.js';

export { getFolderDisplayName as deriveFolderDisplayName };

interface AccountRow {
  id: string;
  label: string;
  profile_folder: string;
  status: AccountStatus;
  auth_method?: string | null;
  created_at: number;
  updated_at: number;
}

function mapAccount(row: AccountRow): Account {
  const authMethod: AccountAuthMethod =
    row.auth_method && isAccountAuthMethod(row.auth_method) ? row.auth_method : 'oauth-personal';
  return {
    id: row.id,
    label: row.label,
    profileFolder: row.profile_folder,
    status: row.status,
    authMethod,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class AccountRepository {
  constructor(private readonly db: DatabaseSync) {}

  list(): Account[] {
    return queryAll<AccountRow>(this.db, 'SELECT * FROM accounts ORDER BY created_at ASC').map(
      mapAccount
    );
  }

  getById(id: string): Account | null {
    const row = queryOne<AccountRow>(this.db, 'SELECT * FROM accounts WHERE id = ?', id);
    return row ? mapAccount(row) : null;
  }

  create(input: {
    id?: string;
    label: string;
    profileFolder: string;
    authMethod?: AccountAuthMethod;
  }): Account {
    const countRow = this.db.prepare('SELECT COUNT(*) AS count FROM accounts').get() as {
      count: number;
    };
    if (countRow.count >= MAX_ACCOUNTS) {
      throw new Error(`Maximum of ${MAX_ACCOUNTS} accounts reached.`);
    }

    const trimmedLabel = input.label.trim();
    if (!trimmedLabel) {
      throw new Error('Account label cannot be empty.');
    }

    const dup = this.db
      .prepare('SELECT id FROM accounts WHERE LOWER(label) = LOWER(?)')
      .get(trimmedLabel) as { id: string } | undefined;
    if (dup) {
      throw new Error(`Account label "${trimmedLabel}" is already in use.`);
    }

    const now = Date.now();
    const id = input.id ?? randomUUID();
    const authMethod: AccountAuthMethod =
      input.authMethod && isAccountAuthMethod(input.authMethod)
        ? input.authMethod
        : 'oauth-personal';
    this.db
      .prepare(
        'INSERT INTO accounts (id, label, profile_folder, status, auth_method, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, trimmedLabel, input.profileFolder, 'idle', authMethod, now, now);

    return this.getById(id)!;
  }

  rename(id: string, label: string): Account {
    const trimmed = label.trim();
    if (!trimmed) {
      throw new Error('Account label cannot be empty.');
    }
    const dup = this.db
      .prepare('SELECT id FROM accounts WHERE LOWER(label) = LOWER(?) AND id != ?')
      .get(trimmed, id) as { id: string } | undefined;
    if (dup) {
      throw new Error(`Account label "${trimmed}" is already in use.`);
    }
    const now = Date.now();
    const info = this.db
      .prepare('UPDATE accounts SET label = ?, updated_at = ? WHERE id = ?')
      .run(trimmed, now, id);
    if (info.changes === 0) {
      throw new Error(`Account not found: ${id}`);
    }
    return this.getById(id)!;
  }

  updateStatus(id: string, status: AccountStatus): Account {
    const now = Date.now();
    const info = this.db
      .prepare('UPDATE accounts SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, now, id);
    if (info.changes === 0) {
      throw new Error(`Account not found: ${id}`);
    }
    return this.getById(id)!;
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
  }
}

interface AccountProjectRow {
  id: string;
  account_id: string;
  folder_path: string;
  display_name: string;
  default_mode: WorkspaceRootMode;
  created_at: number;
  last_used_at: number;
}

function normalizeProjectFolderPath(folderPath: string): string {
  const trimmed = folderPath.trim();
  if (!trimmed || trimmed === '/' || /^[a-zA-Z]:[\\/]?$/.test(trimmed)) {
    return trimmed;
  }
  return trimmed.replace(/[\\/]+$/, '');
}

function mapAccountProjectRow(row: AccountProjectRow): AccountProject {
  const displayName = row.display_name.trim() || getFolderDisplayName(row.folder_path);
  return {
    id: row.id,
    accountId: row.account_id,
    folderPath: row.folder_path,
    displayName,
    defaultMode: row.default_mode,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}

export class AccountProjectRepository {
  constructor(private readonly db: DatabaseSync) {}

  listAll(): AccountProject[] {
    return queryAll<AccountProjectRow>(
      this.db,
      'SELECT * FROM account_projects ORDER BY last_used_at DESC, created_at ASC'
    ).map(mapAccountProjectRow);
  }

  listByAccount(accountId: string): AccountProject[] {
    return queryAll<AccountProjectRow>(
      this.db,
      'SELECT * FROM account_projects WHERE account_id = ? ORDER BY last_used_at DESC, created_at ASC',
      accountId
    ).map(mapAccountProjectRow);
  }

  upsertConnect(input: {
    accountId: string;
    folderPath: string;
    defaultMode?: WorkspaceRootMode;
  }): AccountProject {
    const folderPath = normalizeProjectFolderPath(input.folderPath);
    if (!folderPath) {
      throw new Error('Folder path cannot be empty.');
    }
    const displayName = getFolderDisplayName(folderPath);
    const defaultMode: WorkspaceRootMode = input.defaultMode ?? 'editable';
    const now = Date.now();

    const existing = queryOne<AccountProjectRow>(
      this.db,
      'SELECT * FROM account_projects WHERE account_id = ? AND folder_path = ?',
      input.accountId,
      folderPath
    );

    if (existing) {
      this.db
        .prepare(
          'UPDATE account_projects SET display_name = ?, default_mode = COALESCE(?, default_mode), last_used_at = ? WHERE id = ?'
        )
        .run(displayName, input.defaultMode ?? null, now, existing.id);
      const updated = queryOne<AccountProjectRow>(
        this.db,
        'SELECT * FROM account_projects WHERE id = ?',
        existing.id
      )!;
      return mapAccountProjectRow(updated);
    }

    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO account_projects (id, account_id, folder_path, display_name, default_mode, created_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.accountId, folderPath, displayName, defaultMode, now, now);

    const created = queryOne<AccountProjectRow>(
      this.db,
      'SELECT * FROM account_projects WHERE id = ?',
      id
    )!;
    return mapAccountProjectRow(created);
  }

  touchLastUsed(accountId: string, folderPath: string): void {
    const normalized = normalizeProjectFolderPath(folderPath);
    this.db
      .prepare(
        'UPDATE account_projects SET last_used_at = ? WHERE account_id = ? AND folder_path = ?'
      )
      .run(Date.now(), accountId, normalized);
  }

  disconnect(accountId: string, folderPath: string): void {
    const normalized = normalizeProjectFolderPath(folderPath);
    this.db
      .prepare('DELETE FROM account_projects WHERE account_id = ? AND folder_path = ?')
      .run(accountId, normalized);
  }
}
