import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  MAX_ACCOUNTS,
  type Account,
  type AccountStatus,
  type EffortLevel,
  type Message,
  type MessageRole,
  type Task,
  type TaskState,
  type WorkspaceRoot,
  type WorkspaceRootMode,
} from '@multigravity/shared';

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
  conversation_id: string | null;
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
    conversationId: row.conversation_id,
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
    const rows = this.db
      .prepare('SELECT * FROM accounts ORDER BY created_at ASC')
      .all() as unknown as AccountRow[];
    return rows.map(mapAccount);
  }

  getById(id: string): Account | null {
    const row = this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as unknown as
      AccountRow | undefined;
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
    const rows = this.db
      .prepare('SELECT * FROM tasks ORDER BY created_at DESC')
      .all() as unknown as TaskRow[];
    return rows.map(mapTask);
  }

  listByAccount(accountId: string): Task[] {
    const rows = this.db
      .prepare('SELECT * FROM tasks WHERE account_id = ? ORDER BY created_at DESC')
      .all(accountId) as unknown as TaskRow[];
    return rows.map(mapTask);
  }

  getById(id: string): Task | null {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as unknown as
      TaskRow | undefined;
    return row ? mapTask(row) : null;
  }

  create(input: {
    id?: string;
    accountId: string;
    title: string;
    model: string;
    effort: EffortLevel;
    state?: TaskState;
  }): Task {
    const id = input.id ?? randomUUID();
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO tasks (id, account_id, title, state, model, effort, conversation_id, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL)'
      )
      .run(
        id,
        input.accountId,
        input.title,
        input.state ?? 'running',
        input.model,
        input.effort,
        now
      );
    return this.getById(id)!;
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
    const rows = this.db
      .prepare('SELECT * FROM messages WHERE task_id = ? ORDER BY timestamp ASC')
      .all(taskId) as unknown as MessageRow[];
    return rows.map(mapMessage);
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
    const metaJson = input.metadata ? JSON.stringify(input.metadata) : null;
    this.db
      .prepare(
        'INSERT INTO messages (id, task_id, role, content, metadata_json, timestamp) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, input.taskId, input.role, input.content, metaJson, ts);
    return {
      id,
      taskId: input.taskId,
      role: input.role,
      content: input.content,
      metadata: input.metadata,
      timestamp: ts,
    };
  }

  updateContent(id: string, content: string): void {
    this.db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(content, id);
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

export const DEFAULT_IGNORE_PATTERNS = [
  'node_modules',
  'dist',
  'build',
  'out',
  '.git',
  '.multigravity',
];

export class WorkspaceRootRepository {
  constructor(private readonly db: DatabaseSync) {}

  listByTask(taskId: string): WorkspaceRoot[] {
    const rows = this.db
      .prepare('SELECT * FROM workspace_roots WHERE task_id = ?')
      .all(taskId) as unknown as WorkspaceRootRow[];
    return rows.map(mapWorkspaceRoot);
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

  remove(id: string): void {
    this.db.prepare('DELETE FROM workspace_roots WHERE id = ?').run(id);
  }
}
