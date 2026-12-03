import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_IGNORE_PATTERNS,
  getFolderDisplayName,
  isLocalPermissionMode,
  MAX_ACCOUNTS,
  type Account,
  type AccountProject,
  type AccountStatus,
  type AppSettings,
  type ChangedFileEntry,
  type ChangeReviewState,
  type ChangeSet,
  type EffortLevel,
  type LocalPermissionMode,
  type Message,
  type MessageRole,
  type PairedDevice,
  type QueuedTaskFolder,
  type QueuedTaskItem,
  type Task,
  type TaskState,
  type UsageRecord,
  type WorkspacePreset,
  type WorkspacePresetSlot,
  type WorkspaceRoot,
  type WorkspaceRootMode,
} from '@multigravity/shared';
import { redactSecrets, redactUnknown } from '../engine/profile-manager.js';
import { queryAll, queryOne, runInTransaction } from './sqlite.js';

export { getFolderDisplayName as deriveFolderDisplayName };

interface AccountRow {
  id: string;
  label: string;
  profile_folder: string;
  status: AccountStatus;
  created_at: number;
  updated_at: number;
}

interface TaskRow {
  id: string;
  account_id: string;
  title: string;
  state: TaskState;
  model: string;
  effort: EffortLevel;
  permission_mode?: string | null;
  conversation_id: string | null;
  project_folder: string | null;
  created_at: number;
  finished_at: number | null;
}

interface MessageRow {
  id: string;
  task_id: string;
  role: MessageRole;
  content: string;
  metadata_json: string | null;
  timestamp: number;
}

function mapAccount(row: AccountRow): Account {
  return {
    id: row.id,
    label: row.label,
    profileFolder: row.profile_folder,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    accountId: row.account_id,
    title: row.title,
    state: row.state,
    model: row.model,
    effort: row.effort,
    permissionMode:
      row.permission_mode && isLocalPermissionMode(row.permission_mode)
        ? row.permission_mode
        : 'default',
    conversationId: row.conversation_id,
    projectFolder: row.project_folder ?? null,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}

function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    taskId: row.task_id,
    role: row.role,
    content: row.content,
    metadata: row.metadata_json
      ? (JSON.parse(row.metadata_json) as Record<string, unknown>)
      : undefined,
    timestamp: row.timestamp,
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

  create(input: { id?: string; label: string; profileFolder: string }): Account {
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
    this.db
      .prepare(
        'INSERT INTO accounts (id, label, profile_folder, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, trimmedLabel, input.profileFolder, 'idle', now, now);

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

export class TaskRepository {
  constructor(private readonly db: DatabaseSync) {}

  listAll(): Task[] {
    return queryAll<TaskRow>(this.db, 'SELECT * FROM tasks ORDER BY created_at DESC').map(mapTask);
  }

  listByAccount(accountId: string): Task[] {
    return queryAll<TaskRow>(
      this.db,
      'SELECT * FROM tasks WHERE account_id = ? ORDER BY created_at DESC',
      accountId
    ).map(mapTask);
  }

  getById(id: string): Task | null {
    const row = queryOne<TaskRow>(this.db, 'SELECT * FROM tasks WHERE id = ?', id);
    return row ? mapTask(row) : null;
  }

  create(input: {
    id?: string;
    accountId: string;
    title: string;
    model: string;
    effort: EffortLevel;
    permissionMode?: LocalPermissionMode;
    projectFolder?: string | null;
    state?: TaskState;
  }): Task {
    const id = input.id ?? randomUUID();
    const now = Date.now();
    const permissionMode =
      input.permissionMode && isLocalPermissionMode(input.permissionMode)
        ? input.permissionMode
        : 'default';
    this.db
      .prepare(
        'INSERT INTO tasks (id, account_id, title, state, model, effort, permission_mode, conversation_id, project_folder, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)'
      )
      .run(
        id,
        input.accountId,
        input.title,
        input.state ?? 'running',
        input.model,
        input.effort,
        permissionMode,
        input.projectFolder ?? null,
        now
      );
    return this.getById(id)!;
  }

  clearProjectFolder(accountId: string, folderPath: string): number {
    const info = this.db
      .prepare('UPDATE tasks SET project_folder = NULL WHERE account_id = ? AND project_folder = ?')
      .run(accountId, folderPath);
    return Number(info.changes);
  }

  updateState(id: string, state: TaskState, finishedAt?: number | null): Task {
    const terminal =
      state === 'done' || state === 'quota_hit' || state === 'error' || state === 'cancelled';
    const nextFinished = finishedAt !== undefined ? finishedAt : terminal ? Date.now() : null;
    this.db
      .prepare('UPDATE tasks SET state = ?, finished_at = ? WHERE id = ?')
      .run(state, nextFinished, id);
    const updated = this.getById(id);
    if (!updated) throw new Error(`Task not found: ${id}`);
    return updated;
  }

  updateModelAndEffort(id: string, model: string, effort: EffortLevel): Task {
    const trimmedModel = model.trim();
    if (!trimmedModel) {
      throw new Error('Model ID cannot be empty.');
    }
    const info = this.db
      .prepare('UPDATE tasks SET model = ?, effort = ? WHERE id = ?')
      .run(trimmedModel, effort, id);
    if (info.changes === 0) {
      throw new Error(`Task not found: ${id}`);
    }
    return this.getById(id)!;
  }

  updatePermissionMode(id: string, permissionMode: LocalPermissionMode): Task {
    const info = this.db
      .prepare('UPDATE tasks SET permission_mode = ? WHERE id = ?')
      .run(permissionMode, id);
    if (info.changes === 0) {
      throw new Error(`Task not found: ${id}`);
    }
    return this.getById(id)!;
  }

  setConversationId(id: string, conversationId: string): void {
    this.db.prepare('UPDATE tasks SET conversation_id = ? WHERE id = ?').run(conversationId, id);
  }

  markInterruptedTasksAsError(): number {
    const now = Date.now();
    const info = this.db
      .prepare(
        "UPDATE tasks SET state = 'error', finished_at = ? WHERE state IN ('running', 'waiting_approval')"
      )
      .run(now);
    return Number(info.changes);
  }
}

export class MessageRepository {
  constructor(private readonly db: DatabaseSync) {}

  listByTask(taskId: string): Message[] {
    return queryAll<MessageRow>(
      this.db,
      'SELECT * FROM messages WHERE task_id = ? ORDER BY timestamp ASC',
      taskId
    ).map(mapMessage);
  }

  append(input: {
    id?: string;
    taskId: string;
    role: MessageRole;
    content: string;
    metadata?: Record<string, unknown>;
    timestamp?: number;
  }): Message {
    const id = input.id ?? randomUUID();
    const ts = input.timestamp ?? Date.now();
    const safeContent = redactSecrets(input.content);
    const safeMetadata = input.metadata
      ? (redactUnknown(input.metadata) as Record<string, unknown>)
      : undefined;
    const metaJson = safeMetadata ? JSON.stringify(safeMetadata) : null;
    this.db
      .prepare(
        'INSERT INTO messages (id, task_id, role, content, metadata_json, timestamp) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, input.taskId, input.role, safeContent, metaJson, ts);
    return {
      id,
      taskId: input.taskId,
      role: input.role,
      content: safeContent,
      metadata: safeMetadata,
      timestamp: ts,
    };
  }

  updateContent(id: string, content: string): void {
    const safeContent = redactSecrets(content);
    this.db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(safeContent, id);
  }

  replaceWithCompactedSummary(
    taskId: string,
    deleteIds: readonly string[],
    summary: { content: string; metadata?: Record<string, unknown>; timestamp: number }
  ): Message {
    if (deleteIds.length === 0) {
      return this.append({
        taskId,
        role: 'system',
        content: summary.content,
        metadata: summary.metadata,
        timestamp: summary.timestamp,
      });
    }

    return runInTransaction(this.db, () => {
      const delStmt = this.db.prepare('DELETE FROM messages WHERE task_id = ? AND id = ?');
      for (const id of deleteIds) {
        delStmt.run(taskId, id);
      }
      return this.append({
        taskId,
        role: 'system',
        content: summary.content,
        metadata: summary.metadata,
        timestamp: summary.timestamp,
      });
    });
  }
}

interface WorkspaceRootRow {
  id: string;
  task_id: string;
  folder_path: string;
  mode: WorkspaceRootMode;
  worktree_path: string | null;
  branch_name: string | null;
  ignore_patterns_json: string;
}

function mapWorkspaceRoot(row: WorkspaceRootRow): WorkspaceRoot {
  return {
    id: row.id,
    taskId: row.task_id,
    folderPath: row.folder_path,
    mode: row.mode,
    worktreePath: row.worktree_path,
    branchName: row.branch_name,
    ignorePatterns: JSON.parse(row.ignore_patterns_json) as string[],
  };
}

export class WorkspaceRootRepository {
  constructor(private readonly db: DatabaseSync) {}

  listByTask(taskId: string): WorkspaceRoot[] {
    return queryAll<WorkspaceRootRow>(
      this.db,
      'SELECT * FROM workspace_roots WHERE task_id = ?',
      taskId
    ).map(mapWorkspaceRoot);
  }

  attach(input: {
    id?: string;
    taskId: string;
    folderPath: string;
    mode: WorkspaceRootMode;
    ignorePatterns?: string[];
  }): WorkspaceRoot {
    const id = input.id ?? randomUUID();
    const patterns = input.ignorePatterns ?? DEFAULT_IGNORE_PATTERNS;
    this.db
      .prepare(
        'INSERT INTO workspace_roots (id, task_id, folder_path, mode, worktree_path, branch_name, ignore_patterns_json) VALUES (?, ?, ?, ?, NULL, NULL, ?)'
      )
      .run(id, input.taskId, input.folderPath, input.mode, JSON.stringify(patterns));
    return this.listByTask(input.taskId).find((r) => r.id === id)!;
  }

  updateWorktree(id: string, worktreePath: string | null, branchName: string | null): void {
    this.db
      .prepare('UPDATE workspace_roots SET worktree_path = ?, branch_name = ? WHERE id = ?')
      .run(worktreePath, branchName, id);
  }

  updateMode(id: string, mode: WorkspaceRootMode): void {
    this.db.prepare('UPDATE workspace_roots SET mode = ? WHERE id = ?').run(mode, id);
  }

  updateIgnorePatterns(
    taskId: string,
    folderPath: string,
    ignorePatterns: string[]
  ): WorkspaceRoot[] {
    this.db
      .prepare(
        'UPDATE workspace_roots SET ignore_patterns_json = ? WHERE task_id = ? AND folder_path = ?'
      )
      .run(JSON.stringify(ignorePatterns), taskId, folderPath);
    return this.listByTask(taskId);
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM workspace_roots WHERE id = ?').run(id);
  }
}

interface ChangeSetRow {
  id: string;
  task_id: string;
  files_json: string;
  diff: string;
  review_state: ChangeReviewState;
  review_comment: string | null;
  created_at: number;
  updated_at: number;
}

function mapChangeSet(row: ChangeSetRow): ChangeSet {
  return {
    id: row.id,
    taskId: row.task_id,
    files: JSON.parse(row.files_json) as ChangedFileEntry[],
    diff: row.diff,
    reviewState: row.review_state,
    reviewComment: row.review_comment,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ChangeSetRepository {
  constructor(private readonly db: DatabaseSync) {}

  getById(id: string): ChangeSet | null {
    const row = queryOne<ChangeSetRow>(this.db, 'SELECT * FROM change_sets WHERE id = ?', id);
    return row ? mapChangeSet(row) : null;
  }

  getLatestByTask(taskId: string): ChangeSet | null {
    const row = queryOne<ChangeSetRow>(
      this.db,
      'SELECT * FROM change_sets WHERE task_id = ? ORDER BY updated_at DESC LIMIT 1',
      taskId
    );
    return row ? mapChangeSet(row) : null;
  }

  upsertForTask(input: { taskId: string; files: ChangedFileEntry[]; diff: string }): ChangeSet {
    const existing = this.getLatestByTask(input.taskId);
    const now = Date.now();
    if (existing && existing.reviewState === 'pending') {
      this.db
        .prepare('UPDATE change_sets SET files_json = ?, diff = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(input.files), input.diff, now, existing.id);
      return this.getById(existing.id)!;
    }

    const id = randomUUID();
    this.db
      .prepare(
        "INSERT INTO change_sets (id, task_id, files_json, diff, review_state, review_comment, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', NULL, ?, ?)"
      )
      .run(id, input.taskId, JSON.stringify(input.files), input.diff, now, now);
    return this.getById(id)!;
  }

  updateReviewState(
    id: string,
    reviewState: ChangeReviewState,
    comment?: string | null
  ): ChangeSet {
    const now = Date.now();
    this.db
      .prepare(
        'UPDATE change_sets SET review_state = ?, review_comment = ?, updated_at = ? WHERE id = ?'
      )
      .run(reviewState, comment ?? null, now, id);
    const updated = this.getById(id);
    if (!updated) throw new Error(`ChangeSet not found: ${id}`);
    return updated;
  }
}

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  getSettings(): AppSettings {
    const row = this.db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get('app') as
      { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_APP_SETTINGS };
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return {
        keepAwake: Boolean(parsed.keepAwake),
        customAgyPath: typeof parsed.customAgyPath === 'string' ? parsed.customAgyPath : null,
        trustedFolders: Array.isArray(parsed.trustedFolders)
          ? parsed.trustedFolders.filter((x): x is string => typeof x === 'string')
          : [],
        remoteRelayUrl: typeof parsed.remoteRelayUrl === 'string' ? parsed.remoteRelayUrl : null,
        remoteDirectHost:
          typeof parsed.remoteDirectHost === 'string' ? parsed.remoteDirectHost : null,
        permissionMode:
          typeof parsed.permissionMode === 'string' && isLocalPermissionMode(parsed.permissionMode)
            ? parsed.permissionMode
            : 'default',
      };
    } catch {
      return { ...DEFAULT_APP_SETTINGS };
    }
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next: AppSettings = {
      ...this.getSettings(),
      ...patch,
    };
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value_json, updated_at)
         VALUES ('app', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(next), now);
    return next;
  }
}

interface UsageRow {
  id: string;
  account_id: string;
  task_id: string;
  tokens_in: number;
  tokens_out: number;
  thinking_tokens: number;
  cache_read_tokens: number;
  effort: EffortLevel;
  folder_path: string | null;
  timestamp: number;
}

function mapUsageRow(row: UsageRow): UsageRecord {
  return {
    id: row.id,
    accountId: row.account_id,
    taskId: row.task_id,
    tokensIn: row.tokens_in,
    tokensOut: row.tokens_out,
    thinkingTokens: row.thinking_tokens,
    cacheReadTokens: row.cache_read_tokens,
    effort: row.effort,
    folderPath: row.folder_path,
    timestamp: row.timestamp,
  };
}

export interface UsageSummary {
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface FolderUsageSummary extends UsageSummary {
  folderPath: string;
}

export class UsageRepository {
  constructor(private readonly db: DatabaseSync) {}

  record(input: {
    id?: string;
    accountId: string;
    taskId: string;
    tokensIn: number;
    tokensOut: number;
    thinkingTokens?: number;
    cacheReadTokens?: number;
    effort: EffortLevel;
    folderPath?: string | null;
    timestamp?: number;
  }): UsageRecord {
    const id = input.id ?? randomUUID();
    const ts = input.timestamp ?? Date.now();
    const thinking = input.thinkingTokens ?? 0;
    const cacheRead = input.cacheReadTokens ?? 0;
    const folderPath = input.folderPath ?? null;
    this.db
      .prepare(
        `INSERT INTO usage_records
         (id, account_id, task_id, tokens_in, tokens_out, thinking_tokens, cache_read_tokens, effort, folder_path, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.accountId,
        input.taskId,
        input.tokensIn,
        input.tokensOut,
        thinking,
        cacheRead,
        input.effort,
        folderPath,
        ts
      );

    return {
      id,
      accountId: input.accountId,
      taskId: input.taskId,
      tokensIn: input.tokensIn,
      tokensOut: input.tokensOut,
      thinkingTokens: thinking,
      cacheReadTokens: cacheRead,
      effort: input.effort,
      folderPath,
      timestamp: ts,
    };
  }

  listByTask(taskId: string): UsageRecord[] {
    return queryAll<UsageRow>(
      this.db,
      'SELECT * FROM usage_records WHERE task_id = ? ORDER BY timestamp ASC',
      taskId
    ).map(mapUsageRow);
  }

  listByAccount(accountId: string, sinceTimestamp = 0): UsageRecord[] {
    return queryAll<UsageRow>(
      this.db,
      'SELECT * FROM usage_records WHERE account_id = ? AND timestamp >= ? ORDER BY timestamp DESC',
      accountId,
      sinceTimestamp
    ).map(mapUsageRow);
  }

  private summarizeWhere(whereClause: string, ...params: SQLInputValue[]): UsageSummary {
    const row = queryOne<{
      tokens_in: number;
      tokens_out: number;
      thinking_tokens: number;
      cache_read_tokens: number;
    }>(
      this.db,
      `SELECT
         COALESCE(SUM(tokens_in), 0) AS tokens_in,
         COALESCE(SUM(tokens_out), 0) AS tokens_out,
         COALESCE(SUM(thinking_tokens), 0) AS thinking_tokens,
         COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens
       FROM usage_records WHERE ${whereClause}`,
      ...params
    )!;
    return {
      tokensIn: row.tokens_in,
      tokensOut: row.tokens_out,
      thinkingTokens: row.thinking_tokens,
      cacheReadTokens: row.cache_read_tokens,
      totalTokens: row.tokens_in + row.tokens_out + row.thinking_tokens,
    };
  }

  summarizeByTask(taskId: string): UsageSummary {
    return this.summarizeWhere('task_id = ?', taskId);
  }

  summarizeByAccount(accountId: string, sinceTimestamp = 0): UsageSummary {
    return this.summarizeWhere('account_id = ? AND timestamp >= ?', accountId, sinceTimestamp);
  }

  summarizeByFolderForTask(taskId: string): FolderUsageSummary[] {
    const rows = this.db
      .prepare(
        `SELECT
           COALESCE(folder_path, '(general)') AS folder_path,
           COALESCE(SUM(tokens_in), 0) AS tokens_in,
           COALESCE(SUM(tokens_out), 0) AS tokens_out,
           COALESCE(SUM(thinking_tokens), 0) AS thinking_tokens,
           COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens
         FROM usage_records
         WHERE task_id = ?
         GROUP BY COALESCE(folder_path, '(general)')
         ORDER BY (COALESCE(SUM(tokens_in), 0) + COALESCE(SUM(tokens_out), 0) + COALESCE(SUM(thinking_tokens), 0)) DESC`
      )
      .all(taskId) as Array<{
      folder_path: string;
      tokens_in: number;
      tokens_out: number;
      thinking_tokens: number;
      cache_read_tokens: number;
    }>;

    return rows.map((r) => ({
      folderPath: r.folder_path,
      tokensIn: r.tokens_in,
      tokensOut: r.tokens_out,
      thinkingTokens: r.thinking_tokens,
      cacheReadTokens: r.cache_read_tokens,
      totalTokens: r.tokens_in + r.tokens_out + r.thinking_tokens,
    }));
  }
}

interface TaskQueueRow {
  id: string;
  account_id: string;
  title: string;
  prompt: string;
  model: string;
  effort: EffortLevel;
  folders_json: string;
  position: number;
  created_at: number;
}

function mapQueueRow(row: TaskQueueRow): QueuedTaskItem {
  return {
    id: row.id,
    accountId: row.account_id,
    title: row.title,
    prompt: row.prompt,
    model: row.model,
    effort: row.effort,
    folders: JSON.parse(row.folders_json) as QueuedTaskFolder[],
    position: row.position,
    createdAt: row.created_at,
  };
}

export class TaskQueueRepository {
  constructor(private readonly db: DatabaseSync) {}

  listByAccount(accountId: string): QueuedTaskItem[] {
    return queryAll<TaskQueueRow>(
      this.db,
      'SELECT * FROM task_queue WHERE account_id = ? ORDER BY position ASC, created_at ASC',
      accountId
    ).map(mapQueueRow);
  }

  enqueue(input: {
    id?: string;
    accountId: string;
    title: string;
    prompt: string;
    model: string;
    effort: EffortLevel;
    folders: QueuedTaskFolder[];
  }): QueuedTaskItem {
    const id = input.id ?? randomUUID();
    const now = Date.now();
    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM task_queue WHERE account_id = ?')
      .get(input.accountId) as { max_pos: number };
    const position = maxRow.max_pos + 1;

    this.db
      .prepare(
        `INSERT INTO task_queue (id, account_id, title, prompt, model, effort, folders_json, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.accountId,
        redactSecrets(input.title),
        redactSecrets(input.prompt),
        input.model,
        input.effort,
        JSON.stringify(input.folders),
        position,
        now
      );

    return this.listByAccount(input.accountId).find((item) => item.id === id)!;
  }

  reorder(accountId: string, orderedIds: readonly string[]): QueuedTaskItem[] {
    runInTransaction(this.db, () => {
      const existing = this.listByAccount(accountId);
      const idToOrder = new Map(orderedIds.map((id, idx) => [id, idx]));
      const sorted = [...existing].sort((a, b) => {
        const oa = idToOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const ob = idToOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        return oa !== ob ? oa - ob : a.position - b.position;
      });
      const stmt = this.db.prepare(
        'UPDATE task_queue SET position = ? WHERE id = ? AND account_id = ?'
      );
      sorted.forEach((item, idx) => stmt.run(idx, item.id, accountId));
    });
    return this.listByAccount(accountId);
  }

  remove(accountId: string, itemId: string): QueuedTaskItem[] {
    this.db
      .prepare('DELETE FROM task_queue WHERE id = ? AND account_id = ?')
      .run(itemId, accountId);
    const remaining = this.listByAccount(accountId);
    return this.reorder(
      accountId,
      remaining.map((r) => r.id)
    );
  }

  shiftNext(accountId: string): QueuedTaskItem | null {
    const first = this.listByAccount(accountId)[0] ?? null;
    if (!first) return null;
    this.remove(accountId, first.id);
    return first;
  }
}

const DEFAULT_DEVICE_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface PairedDeviceRow {
  id: string;
  label: string;
  public_key: string;
  signing_key: string | null;
  paired_at: number;
  last_seen: number | null;
  session_ttl_ms: number;
  push_subscription_json: string | null;
  revoked: number;
}

function mapPairedDeviceRow(row: PairedDeviceRow): PairedDevice {
  return {
    id: row.id,
    label: row.label,
    publicKey: row.public_key,
    signingKey: row.signing_key,
    pairedAt: row.paired_at,
    lastSeen: row.last_seen,
    sessionTtlMs: row.session_ttl_ms,
    expiresAt: row.paired_at + row.session_ttl_ms,
    pushSubscriptionJson: row.push_subscription_json,
    revoked: row.revoked !== 0,
  };
}

export class PairedDeviceRepository {
  constructor(private readonly db: DatabaseSync) {}

  listAll(includeRevoked = true): PairedDevice[] {
    const sql = includeRevoked
      ? 'SELECT * FROM paired_devices ORDER BY paired_at DESC'
      : 'SELECT * FROM paired_devices WHERE revoked = 0 ORDER BY paired_at DESC';
    return queryAll<PairedDeviceRow>(this.db, sql).map(mapPairedDeviceRow);
  }

  getById(id: string): PairedDevice | null {
    const row = queryOne<PairedDeviceRow>(this.db, 'SELECT * FROM paired_devices WHERE id = ?', id);
    return row ? mapPairedDeviceRow(row) : null;
  }

  getByPublicKey(publicKey: string): PairedDevice | null {
    const row = queryOne<PairedDeviceRow>(
      this.db,
      'SELECT * FROM paired_devices WHERE public_key = ?',
      publicKey
    );
    return row ? mapPairedDeviceRow(row) : null;
  }

  register(input: {
    id?: string;
    label: string;
    publicKey: string;
    signingKey?: string | null;
    sessionTtlMs?: number;
  }): PairedDevice {
    const now = Date.now();
    const id = input.id ?? randomUUID();
    const label = redactSecrets(input.label.trim() || 'Mobile Device');
    const ttl = Math.max(60_000, input.sessionTtlMs ?? DEFAULT_DEVICE_SESSION_TTL_MS);

    const existing = this.getByPublicKey(input.publicKey);
    if (existing) {
      this.db
        .prepare(
          `UPDATE paired_devices
           SET label = ?, signing_key = ?, paired_at = ?, last_seen = ?, session_ttl_ms = ?, revoked = 0
           WHERE id = ?`
        )
        .run(label, input.signingKey ?? null, now, now, ttl, existing.id);
      return this.getById(existing.id)!;
    }

    this.db
      .prepare(
        `INSERT INTO paired_devices (id, label, public_key, signing_key, paired_at, last_seen, session_ttl_ms, revoked)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(id, label, input.publicKey, input.signingKey ?? null, now, now, ttl);
    return this.getById(id)!;
  }

  private updateDeviceField(id: string, column: string, value: SQLInputValue): PairedDevice {
    const existing = this.getById(id);
    if (!existing) throw new Error(`Paired device not found: ${id}`);
    this.db.prepare(`UPDATE paired_devices SET ${column} = ? WHERE id = ?`).run(value, id);
    return this.getById(id)!;
  }

  rename(id: string, label: string): PairedDevice {
    const existing = this.getById(id);
    if (!existing) throw new Error(`Paired device not found: ${id}`);
    return this.updateDeviceField(id, 'label', redactSecrets(label.trim() || existing.label));
  }

  touchLastSeen(id: string, timestamp = Date.now()): void {
    this.db.prepare('UPDATE paired_devices SET last_seen = ? WHERE id = ?').run(timestamp, id);
  }

  updateSessionTtl(id: string, sessionTtlMs: number): PairedDevice {
    return this.updateDeviceField(id, 'session_ttl_ms', Math.max(60_000, Math.round(sessionTtlMs)));
  }

  savePushSubscription(id: string, pushSubscriptionJson: string | null): PairedDevice {
    return this.updateDeviceField(id, 'push_subscription_json', pushSubscriptionJson);
  }

  revoke(id: string): PairedDevice {
    return this.updateDeviceField(id, 'revoked', 1);
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM paired_devices WHERE id = ?').run(id);
  }

  isActive(id: string, now = Date.now()): boolean {
    const device = this.getById(id);
    if (!device || device.revoked) return false;
    const expiresAt = device.expiresAt ?? device.pairedAt + DEFAULT_DEVICE_SESSION_TTL_MS;
    return now <= expiresAt;
  }
}

interface WorkspacePresetRow {
  id: string;
  name: string;
  slots_json: string;
  created_at: number;
  updated_at: number;
}

function mapPresetRow(row: WorkspacePresetRow): WorkspacePreset {
  return {
    id: row.id,
    name: row.name,
    slots: JSON.parse(row.slots_json) as WorkspacePresetSlot[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WorkspacePresetRepository {
  constructor(private readonly db: DatabaseSync) {}

  list(): WorkspacePreset[] {
    return queryAll<WorkspacePresetRow>(
      this.db,
      'SELECT * FROM workspace_presets ORDER BY updated_at DESC, created_at DESC'
    ).map(mapPresetRow);
  }

  getById(id: string): WorkspacePreset | null {
    const row = queryOne<WorkspacePresetRow>(
      this.db,
      'SELECT * FROM workspace_presets WHERE id = ?',
      id
    );
    return row ? mapPresetRow(row) : null;
  }

  save(input: { id?: string; name: string; slots: WorkspacePresetSlot[] }): WorkspacePreset {
    const now = Date.now();
    const id = input.id ?? randomUUID();
    const name = redactSecrets(input.name.trim() || 'Saved Workspace Preset');
    const slotsJson = JSON.stringify(input.slots);

    const existing = this.getById(id);
    if (existing) {
      this.db
        .prepare(
          'UPDATE workspace_presets SET name = ?, slots_json = ?, updated_at = ? WHERE id = ?'
        )
        .run(name, slotsJson, now, id);
      return this.getById(id)!;
    }

    this.db
      .prepare(
        `INSERT INTO workspace_presets (id, name, slots_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, name, slotsJson, now, now);
    return this.getById(id)!;
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM workspace_presets WHERE id = ?').run(id);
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
