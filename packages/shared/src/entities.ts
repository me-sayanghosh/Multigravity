/**
 * Core domain entities and account status definitions for MultiGravity.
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

export const ACCOUNT_AUTH_METHODS = ['oauth-personal', 'oauth-business'] as const;

export type AccountAuthMethod = (typeof ACCOUNT_AUTH_METHODS)[number];

export function isAccountAuthMethod(value: string): value is AccountAuthMethod {
  return (ACCOUNT_AUTH_METHODS as readonly string[]).includes(value);
}

export function isGenericAccountLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return true;
  if (/^(?:google|business)\s+account(?:\s+\d+)?$/i.test(trimmed)) return true;
  return trimmed.includes('@');
}

function normalizeAlphaTokens(input: string): string {
  return input.toLowerCase().replace(/[^a-z]/g, '');
}

function emailLocalMatchesCandidateName(localPart: string, candidateName: string): boolean {
  const cleanLocal = localPart
    .replace(/\d+/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  const words = candidateName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z]/g, ''))
    .filter(Boolean);
  if (!cleanLocal || words.length === 0) return false;
  const joined = words.join('');
  if (cleanLocal === joined) return true;
  if (words.length >= 2) {
    const firstInitialLast = `${words[0]![0]}${words[words.length - 1]}`;
    const firstLastInitial = `${words[0]}${words[words.length - 1]![0]}`;
    if (cleanLocal === firstInitialLast || cleanLocal === firstLastInitial) return true;
  }
  return false;
}

/**
 * Formats an email address into a human-readable display name (never returning the raw email).
 * When `matchingCandidateName` (e.g., OS real name) matches the email's local part, preserves its exact spacing.
 */
export function formatDisplayNameFromEmail(
  email: string,
  matchingCandidateName?: string | null
): string {
  const trimmedEmail = email.trim();
  const atIdx = trimmedEmail.indexOf('@');
  const localPart = (atIdx >= 0 ? trimmedEmail.slice(0, atIdx) : trimmedEmail).trim();
  if (!localPart) return 'Google Account';

  const candidate = matchingCandidateName?.trim();
  if (
    candidate &&
    !candidate.includes('@') &&
    normalizeAlphaTokens(candidate).length > 0 &&
    emailLocalMatchesCandidateName(localPart, candidate)
  ) {
    return candidate;
  }

  const withoutPlus = localPart.split('+')[0] ?? localPart;
  const spacedCamel = withoutPlus.replace(/([a-z])([A-Z])/g, '$1 $2');
  const rawTokens = spacedCamel
    .split(/[._\-\s]+/)
    .map((t) => t.replace(/\d+$/g, '').replace(/^\d+/g, ''))
    .filter((t) => /[a-zA-Z]/.test(t));

  if (rawTokens.length === 0) {
    return 'Google Account';
  }

  return rawTokens.map((tok) => tok.charAt(0).toUpperCase() + tok.slice(1).toLowerCase()).join(' ');
}

/**
 * Picks a unique default display label when signing in directly without typing a custom name.
 * Prefers the user's Google/Gmail display name and never falls back to a raw email address.
 */
export function deriveDefaultAccountLabel(
  authMethod: AccountAuthMethod,
  existingLabels: readonly string[],
  email?: string | null,
  displayName?: string | null,
  matchingCandidateName?: string | null
): string {
  const taken = new Set(existingLabels.map((l) => l.trim().toLowerCase()).filter(Boolean));
  const cleanName = displayName?.trim();
  const emailTrimmed = email?.trim();

  let base: string;
  if (cleanName && cleanName.length > 0) {
    base = cleanName.includes('@')
      ? formatDisplayNameFromEmail(cleanName, matchingCandidateName)
      : cleanName;
  } else if (emailTrimmed && emailTrimmed.length > 0) {
    base = formatDisplayNameFromEmail(emailTrimmed, matchingCandidateName);
  } else {
    base = authMethod === 'oauth-business' ? 'Business Account' : 'Google Account';
  }

  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base} ${suffix}`;
}

export interface Account {
  id: string;
  label: string;
  profileFolder: string;
  status: AccountStatus;
  authMethod?: AccountAuthMethod;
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

export const DEFAULT_IGNORE_PATTERNS: readonly string[] = [
  'node_modules',
  'dist',
  'build',
  'out',
  '.git',
  '.multigravity',
];

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/png',
};

const TEXT_MIME_BY_EXT: Record<string, string> = {
  '.json': 'application/json',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
};

const BINARY_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.zip': 'application/octet-stream',
  '.gz': 'application/octet-stream',
  '.tar': 'application/octet-stream',
  '.tgz': 'application/octet-stream',
  '.dmg': 'application/octet-stream',
  '.exe': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.woff': 'application/octet-stream',
  '.woff2': 'application/octet-stream',
  '.mp3': 'application/octet-stream',
  '.mp4': 'application/octet-stream',
  '.mov': 'application/octet-stream',
  '.webm': 'application/octet-stream',
};

/** Infers attachment kind and MIME type from a filename and optional browser-reported MIME type. */
export function inferAttachmentKindAndMime(
  name: string,
  explicitMimeType = ''
): { kind: AttachmentKind; mimeType: string } {
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';

  if (explicitMimeType.startsWith('image/') || ext in IMAGE_MIME_BY_EXT) {
    return {
      kind: 'image',
      mimeType: explicitMimeType || IMAGE_MIME_BY_EXT[ext] || 'image/png',
    };
  }
  if (ext in BINARY_MIME_BY_EXT) {
    return {
      kind: 'binary',
      mimeType: explicitMimeType || BINARY_MIME_BY_EXT[ext] || 'application/octet-stream',
    };
  }
  return {
    kind: 'text',
    mimeType: explicitMimeType || TEXT_MIME_BY_EXT[ext] || 'text/plain',
  };
}

/** Returns the trailing segment of a POSIX or Windows folder path. */
export function getFolderDisplayName(folderPath: string): string {
  const parts = folderPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? folderPath;
}
