/**
 * Core domain entities and account status definitions for Multi-Gravity.
 * Covers all 7 entities from the PRD Data Model, strictly keyed by accountId / taskId.
 */

export const ACCOUNT_STATUSES = [
  'idle',
  'running',
  'waiting_approval',
  'done',
  'quota_hit',
  'error',
] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface StatusMetadata {
  status: AccountStatus;
  label: string;
  shortLabel: string;
  iconName:
    'circle-pause' | 'loader' | 'shield-alert' | 'check-circle' | 'gauge' | 'alert-triangle';
  tone: 'neutral' | 'active' | 'warning' | 'success' | 'danger';
}

export const ACCOUNT_STATUS_META: Record<AccountStatus, StatusMetadata> = {
  idle: {
    status: 'idle',
    label: 'Idle',
    shortLabel: 'Idle',
    iconName: 'circle-pause',
    tone: 'neutral',
  },
  running: {
    status: 'running',
    label: 'Running',
    shortLabel: 'Run',
    iconName: 'loader',
    tone: 'active',
  },
  waiting_approval: {
    status: 'waiting_approval',
    label: 'Waiting for Approval',
    shortLabel: 'Approve',
    iconName: 'shield-alert',
    tone: 'warning',
  },
  done: {
    status: 'done',
    label: 'Done',
    shortLabel: 'Done',
    iconName: 'check-circle',
    tone: 'success',
  },
  quota_hit: {
    status: 'quota_hit',
    label: 'Quota Hit',
    shortLabel: 'Quota',
    iconName: 'gauge',
    tone: 'warning',
  },
  error: {
    status: 'error',
    label: 'Error',
    shortLabel: 'Error',
    iconName: 'alert-triangle',
    tone: 'danger',
  },
};

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'fixed';

export const LOCAL_PERMISSION_MODES = ['request_review', 'default', 'auto', 'turbo'] as const;

export type LocalPermissionMode = (typeof LOCAL_PERMISSION_MODES)[number];

export interface LocalPermissionMeta {
  mode: LocalPermissionMode;
  label: string;
  description: string;
  isDefaultBadge?: boolean;
}

export const LOCAL_PERMISSION_META: Record<LocalPermissionMode, LocalPermissionMeta> = {
  request_review: {
    mode: 'request_review',
    label: 'Request Review',
    description: 'Every command requires approval.',
  },
  default: {
    mode: 'default',
    label: 'Default',
    description: 'Ask before sensitive operations.',
  },
  auto: {
    mode: 'auto',
    label: 'Auto',
    description: 'Automatically decide if commands run.',
  },
  turbo: {
    mode: 'turbo',
    label: 'Turbo',
    description: 'Run all commands without restrictions.',
    isDefaultBadge: true,
  },
};

export function isLocalPermissionMode(value: string): value is LocalPermissionMode {
  return (LOCAL_PERMISSION_MODES as readonly string[]).includes(value);
}

export interface Account {
  id: string;
  label: string;
  profileFolder: string;
  status: AccountStatus;
  createdAt: number;
  updatedAt: number;
}

export type TaskState =
  'queued' | 'running' | 'waiting_approval' | 'done' | 'quota_hit' | 'error' | 'cancelled';

export interface Task {
  id: string;
  accountId: string;
  title: string;
  state: TaskState;
  model: string;
  effort: EffortLevel;
  permissionMode?: LocalPermissionMode;
  conversationId: string | null;
  projectFolder?: string | null;
  createdAt: number;
  finishedAt: number | null;
}

export interface AccountProject {
  id: string;
  accountId: string;
  folderPath: string;
  displayName: string;
  defaultMode: WorkspaceRootMode;
  createdAt: number;
  lastUsedAt: number;
}

export type WorkspaceRootMode = 'editable' | 'read_only';

export interface WorkspaceRoot {
  id: string;
  taskId: string;
  folderPath: string;
  mode: WorkspaceRootMode;
  worktreePath: string | null;
  branchName: string | null;
  ignorePatterns: string[];
}

export type MessageRole = 'user' | 'assistant' | 'tool' | 'system' | 'approval';

export interface Message {
  id: string;
  taskId: string;
  role: MessageRole;
  content: string;
  metadata?: Record<string, unknown>;
  timestamp: number;
}

export type ChangeReviewState = 'pending' | 'approved' | 'rejected' | 'changes_requested';

export interface ChangedFileEntry {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
}

export interface ChangeSet {
  id: string;
  taskId: string;
  files: ChangedFileEntry[];
  diff: string;
  reviewState: ChangeReviewState;
  reviewComment: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface UsageRecord {
  id: string;
  accountId: string;
  taskId: string;
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  effort: EffortLevel;
  folderPath: string | null;
  timestamp: number;
}

export interface PairedDevice {
  id: string;
  label: string;
  publicKey: string;
  signingKey?: string | null;
  pairedAt: number;
  lastSeen: number | null;
  sessionTtlMs?: number;
  expiresAt?: number;
  pushSubscriptionJson?: string | null;
  revoked: boolean;
}

export interface QueuedTaskFolder {
  folderPath: string;
  mode: WorkspaceRootMode;
  ignorePatterns?: string[];
}

export interface QueuedTaskItem {
  id: string;
  accountId: string;
  title: string;
  prompt: string;
  model: string;
  effort: EffortLevel;
  folders: QueuedTaskFolder[];
  position: number;
  createdAt: number;
}

export interface WorkspacePresetSlot {
  accountId: string;
  title?: string;
  model: string;
  effort: EffortLevel;
  folders: QueuedTaskFolder[];
}

export interface WorkspacePreset {
  id: string;
  name: string;
  slots: WorkspacePresetSlot[];
  createdAt: number;
  updatedAt: number;
}

export type AttachmentKind = 'image' | 'text' | 'binary';

export interface PromptAttachment {
  id: string;
  name: string;
  filePath?: string;
  mimeType?: string;
  size: number;
  kind: AttachmentKind;
  dataBase64?: string;
  textContent?: string;
}

export interface WorkspaceFileSuggestion {
  id: string;
  rootFolderPath: string;
  relativePath: string;
  fullPath: string;
}

export function isAccountStatus(value: string): value is AccountStatus {
  return (ACCOUNT_STATUSES as readonly string[]).includes(value);
}

/** Extracts a human-readable message from an unknown thrown value. */
export function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Returns the trailing segment of a POSIX or Windows folder path. */
export function getFolderDisplayName(folderPath: string): string {
  const parts = folderPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? folderPath;
}
