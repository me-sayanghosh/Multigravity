import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_IGNORE_PATTERNS,
  type ChangedFileEntry,
  type ChangeReviewState,
  type ChangeSet,
  type WorkspacePreset,
  type WorkspacePresetSlot,
  type WorkspaceRoot,
  type WorkspaceRootMode,
} from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import { queryAll, queryOne } from './sqlite.js';

interface WorkspaceRootRow {
  id: string;
  task_id: string;
  folder_path: string;
  mode: WorkspaceRootMode;
  worktree_path: string | null;
  branch_name: string | null;
  ignore_patterns_json: string;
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

interface WorkspacePresetRow {
  id: string;
  name: string;
  slots_json: string;
  created_at: number;
  updated_at: number;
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

function mapPresetRow(row: WorkspacePresetRow): WorkspacePreset {
  return {
    id: row.id,
    name: row.name,
    slots: JSON.parse(row.slots_json) as WorkspacePresetSlot[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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
