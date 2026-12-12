import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  isLocalPermissionMode,
  type EffortLevel,
  type LocalPermissionMode,
  type Message,
  type MessageRole,
  type QueuedTaskFolder,
  type QueuedTaskItem,
  type Task,
  type TaskState,
} from '@multigravity/shared';
import { redactSecrets, redactUnknown } from '../engine/profile-manager.js';
import { queryAll, queryOne, runInTransaction } from './sqlite.js';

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
  pinned_at?: number | null;
  archived_at?: number | null;
}

interface MessageRow {
  id: string;
  task_id: string;
  role: MessageRole;
  content: string;
  metadata_json: string | null;
  timestamp: number;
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
    pinnedAt: row.pinned_at ?? null,
    archivedAt: row.archived_at ?? null,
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

  rename(id: string, title: string): Task {
    const clean = title.trim().replace(/\s+/g, ' ');
    if (!clean) throw new Error('A chat needs a name.');
    this.db.prepare('UPDATE tasks SET title = ? WHERE id = ?').run(clean.slice(0, 200), id);
    return this.requireExisting(id);
  }

  setPinned(id: string, pinned: boolean): Task {
    this.db
      .prepare('UPDATE tasks SET pinned_at = ? WHERE id = ?')
      .run(pinned ? Date.now() : null, id);
    return this.requireExisting(id);
  }

  setArchived(id: string, archived: boolean): Task {
    this.db
      .prepare(
        'UPDATE tasks SET archived_at = ?, pinned_at = CASE WHEN ? THEN NULL ELSE pinned_at END WHERE id = ?'
      )
      .run(archived ? Date.now() : null, archived ? 1 : 0, id);
    return this.requireExisting(id);
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  }

  private requireExisting(id: string): Task {
    const task = this.getById(id);
    if (!task) throw new Error(`Task not found: ${id}`);
    return task;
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
