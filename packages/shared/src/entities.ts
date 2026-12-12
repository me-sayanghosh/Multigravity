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

export const INTERFACE_LAYOUTS = ['knowledge', 'engineering'] as const;
export type InterfaceLayout = (typeof INTERFACE_LAYOUTS)[number];

export const QUEUED_MESSAGE_BEHAVIORS = ['queue', 'send_immediately'] as const;
export type QueuedMessageBehavior = (typeof QUEUED_MESSAGE_BEHAVIORS)[number];

export const SEND_MESSAGE_KEYS = ['enter', 'cmd_enter'] as const;
export type SendMessageKey = (typeof SEND_MESSAGE_KEYS)[number];

export const CONVERSATION_STEP_DETAILS = ['default', 'verbose'] as const;
export type ConversationStepDetail = (typeof CONVERSATION_STEP_DETAILS)[number];

export const APPEARANCE_THEME_MODES = ['system', 'light', 'dark'] as const;
export type AppearanceThemeMode = (typeof APPEARANCE_THEME_MODES)[number];

export const APPEARANCE_CONTRAST_MODES = ['default', 'strong'] as const;
export type AppearanceContrastMode = (typeof APPEARANCE_CONTRAST_MODES)[number];

export interface ToolPermissionsConfig {
  fileRead: boolean;
  fileWrite: boolean;
  terminal: boolean;
  mcpTools: boolean;
  browserControl: boolean;
}

export const DEFAULT_TOOL_PERMISSIONS: ToolPermissionsConfig = {
  fileRead: true,
  fileWrite: true,
  terminal: true,
  mcpTools: true,
  browserControl: true,
};

export interface NetworkAccessRulesConfig {
  mode: 'allow_all' | 'allowlist' | 'denylist';
  allowedDomains: string[];
  deniedDomains: string[];
}

export const DEFAULT_NETWORK_ACCESS_RULES: NetworkAccessRulesConfig = {
  mode: 'allow_all',
  allowedDomains: [],
  deniedDomains: [],
};

export interface VoiceModeSettings {
  voice: string;
  microphoneId: string;
  volume: number;
}

export const AVAILABLE_VOICES = ['Fola', 'Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck'] as const;

export const DEFAULT_VOICE_SETTINGS: VoiceModeSettings = {
  voice: 'Fola',
  microphoneId: 'default',
  volume: 100,
};

export interface ThemePaletteSettings {
  preset: string;
  background: string;
  foreground: string;
  accent: string;
}

export const LIGHT_THEME_PRESETS: Record<string, Omit<ThemePaletteSettings, 'preset'>> = {
  'Default Light': { background: '#FFFFFF', foreground: '#0A0A0C', accent: '#2F75C3' },
  'Warm Paper': { background: '#FAF8F5', foreground: '#18181B', accent: '#2563EB' },
  'Crisp Slate': { background: '#F8FAFC', foreground: '#0F172A', accent: '#0284C7' },
};

export const DARK_THEME_PRESETS: Record<string, Omit<ThemePaletteSettings, 'preset'>> = {
  'Default Dark': { background: '#070708', foreground: '#FFFFFF', accent: '#3B82F6' },
  'Midnight Blue': { background: '#090D16', foreground: '#F1F5F9', accent: '#60A5FA' },
  'Pure OLED': { background: '#000000', foreground: '#F4F4F5', accent: '#2F75C3' },
};

export interface AppearanceSettings {
  conversationSteps: ConversationStepDetail;
  theme: AppearanceThemeMode;
  contrast: AppearanceContrastMode;
  font: string;
  fontSize: number;
  seasonalTouches: boolean;
  lightTheme: ThemePaletteSettings;
  darkTheme: ThemePaletteSettings;
}

export const AVAILABLE_APPEARANCE_FONTS = [
  'Google Sans',
  'Inter',
  'SF Pro Text',
  'System UI',
  'JetBrains Mono',
] as const;

export const AVAILABLE_APPEARANCE_FONT_SIZES = [12, 13, 14, 15, 16] as const;

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  conversationSteps: 'default',
  theme: 'dark',
  contrast: 'default',
  font: 'Google Sans',
  fontSize: 14,
  seasonalTouches: false,
  lightTheme: {
    preset: 'Default Light',
    ...LIGHT_THEME_PRESETS['Default Light']!,
  },
  darkTheme: {
    preset: 'Default Dark',
    ...DARK_THEME_PRESETS['Default Dark']!,
  },
};

export interface BrowserSettings {
  defaultBrowser: 'system' | 'builtin';
  confirmExternalLinks: boolean;
  restoreFocusOnOAuth: boolean;
}

export const DEFAULT_BROWSER_SETTINGS: BrowserSettings = {
  defaultBrowser: 'system',
  confirmExternalLinks: false,
  restoreFocusOnOAuth: true,
};

export type ShortcutOverridesMap = Record<string, string[]>;

export function isInterfaceLayout(value: unknown): value is InterfaceLayout {
  return typeof value === 'string' && (INTERFACE_LAYOUTS as readonly string[]).includes(value);
}

export function isQueuedMessageBehavior(value: unknown): value is QueuedMessageBehavior {
  return (
    typeof value === 'string' && (QUEUED_MESSAGE_BEHAVIORS as readonly string[]).includes(value)
  );
}

export function isSendMessageKey(value: unknown): value is SendMessageKey {
  return typeof value === 'string' && (SEND_MESSAGE_KEYS as readonly string[]).includes(value);
}

export function isConversationStepDetail(value: unknown): value is ConversationStepDetail {
  return (
    typeof value === 'string' && (CONVERSATION_STEP_DETAILS as readonly string[]).includes(value)
  );
}

export function isAppearanceThemeMode(value: unknown): value is AppearanceThemeMode {
  return typeof value === 'string' && (APPEARANCE_THEME_MODES as readonly string[]).includes(value);
}

export function isAppearanceContrastMode(value: unknown): value is AppearanceContrastMode {
  return (
    typeof value === 'string' && (APPEARANCE_CONTRAST_MODES as readonly string[]).includes(value)
  );
}

export function clampVolumePercent(value: unknown, fallback = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return fallback;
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
  /** Set when the chat is pinned to the top of the sidebar. */
  pinnedAt?: number | null;
  /** Set when the chat is archived (hidden from the default sidebar). */
  archivedAt?: number | null;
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

/**
 * Builds the short chat name shown in the sidebar, history and top bar from the first prompt:
 * strips markdown/code fences/URLs, uses the first meaningful line and trims at a word boundary.
 */
export function summarizeChatTitle(prompt: string, maxLength = 48): string {
  const cleaned = prompt
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[`*_>#~]+/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const firstLine =
    cleaned
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .find((line) => line.length > 0) ?? '';
  if (!firstLine) return 'New chat';
  const sentence = firstLine.split(/(?<=[.!?])\s/)[0] ?? firstLine;
  const base = sentence.length >= 12 ? sentence : firstLine;
  const capitalized = base.charAt(0).toUpperCase() + base.slice(1);
  if (capitalized.length <= maxLength) return capitalized.replace(/[.!?]+$/, '');
  const cut = capitalized.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLength * 0.5 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

/** A skill from the shared, account-independent library. */
export interface InstalledSkill {
  name: string;
  description: string;
  /** GitHub link it was installed from; null when it was dropped into the folder manually. */
  sourceUrl: string | null;
  installedAt: number;
  path: string;
}

/** One plugin as reported by `agy plugin list --json` for a single account profile. */
export interface EnginePluginInfo {
  name: string;
  enabled: boolean;
  version: string | null;
  source: string | null;
  skills: string[];
}

/** A plugin merged across all accounts. */
export interface InstalledPlugin extends EnginePluginInfo {
  /** Labels of accounts that have it installed. */
  installedOn: string[];
  /** Labels of accounts where it is installed but disabled. */
  disabledOn: string[];
}

export interface PluginActionResult {
  /** Number of accounts the action succeeded for. */
  succeeded: number;
  failures: Array<{ accountId: string; accountLabel: string; error: string }>;
}

/** Who an account is signed in as, as reported by the engine. */
export interface AccountIdentity {
  email?: string;
  displayName?: string;
}

/** A plugin offered by an Antigravity marketplace catalog (not necessarily installed). */
export interface MarketplacePlugin {
  /** `<marketplace>/<name>` — unique across catalogs. */
  id: string;
  name: string;
  displayName: string;
  version: string;
  description: string;
  logo: string | null;
  marketplace: string;
  author: string | null;
  homepage: string | null;
  keywords: string[];
  suggestedPrompts: string[];
  /** Section the plugin is grouped under in the marketplace view. */
  category: string;
}
