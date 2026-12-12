import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_AUTH_METHODS,
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_META,
  clampVolumePercent,
  DARK_THEME_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  DEFAULT_BROWSER_SETTINGS,
  DEFAULT_IGNORE_PATTERNS,
  DEFAULT_NETWORK_ACCESS_RULES,
  DEFAULT_TOOL_PERMISSIONS,
  DEFAULT_VOICE_SETTINGS,
  deriveDefaultAccountLabel,
  formatDisplayNameFromEmail,
  getErrorMessage,
  getFolderDisplayName,
  summarizeChatTitle,
  inferAttachmentKindAndMime,
  isAccountAuthMethod,
  isAccountStatus,
  isAppearanceContrastMode,
  isAppearanceThemeMode,
  isConversationStepDetail,
  isGenericAccountLabel,
  isInterfaceLayout,
  isLocalPermissionMode,
  isQueuedMessageBehavior,
  isSendMessageKey,
  LIGHT_THEME_PRESETS,
  LOCAL_PERMISSION_META,
  LOCAL_PERMISSION_MODES,
  normalizeHexColor,
  type Account,
  type AccountProject,
  type ChangeSet,
  type Message,
  type PairedDevice,
  type Task,
  type UsageRecord,
  type WorkspaceRoot,
} from './entities.js';

describe('core domain entities and account statuses', () => {
  it('provides non-color-only metadata (label + icon) for every account status', () => {
    for (const status of ACCOUNT_STATUSES) {
      const meta = ACCOUNT_STATUS_META[status];
      expect(meta.status).toBe(status);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.iconName.length).toBeGreaterThan(0);
      expect(isAccountStatus(status)).toBe(true);
    }
    expect(isAccountStatus('unknown')).toBe(false);
  });

  it('provides metadata and validation for all LocalPermissionMode values', () => {
    for (const mode of LOCAL_PERMISSION_MODES) {
      const meta = LOCAL_PERMISSION_META[mode];
      expect(meta.mode).toBe(mode);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
      expect(isLocalPermissionMode(mode)).toBe(true);
    }
    expect(isLocalPermissionMode('invalid')).toBe(false);
  });

  it('constructs all 7 PRD entities with account/task keying and no secret fields', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Work Pro',
      profileFolder: '/tmp/profiles/acc-1',
      status: 'idle',
      createdAt: 1000,
      updatedAt: 1000,
    };
    const task: Task = {
      id: 'task-1',
      accountId: account.id,
      title: 'Fix auth bug',
      state: 'running',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      conversationId: null,
      createdAt: 1001,
      finishedAt: null,
    };
    const root: WorkspaceRoot = {
      id: 'root-1',
      taskId: task.id,
      folderPath: '/repo',
      mode: 'editable',
      worktreePath: '/repo/.multigravity/worktrees/task-1',
      branchName: 'mg/task-1',
      ignorePatterns: ['node_modules', 'dist'],
    };
    const msg: Message = {
      id: 'msg-1',
      taskId: task.id,
      role: 'assistant',
      content: 'Inspecting files...',
      timestamp: 1002,
    };
    const changes: ChangeSet = {
      id: 'cs-1',
      taskId: task.id,
      files: [{ path: 'src/a.ts', status: 'modified', additions: 3, deletions: 1 }],
      diff: '@@ -1 +1 @@',
      reviewState: 'pending',
      reviewComment: null,
      createdAt: 1003,
      updatedAt: 1003,
    };
    const usage: UsageRecord = {
      id: 'use-1',
      accountId: account.id,
      taskId: task.id,
      tokensIn: 1200,
      tokensOut: 300,
      thinkingTokens: 100,
      cacheReadTokens: 800,
      effort: 'medium',
      folderPath: '/repo',
      timestamp: 1004,
    };
    const device: PairedDevice = {
      id: 'dev-1',
      label: 'Pixel Phone',
      publicKey: 'base64-pub-key',
      pairedAt: 1005,
      lastSeen: null,
      revoked: false,
    };

    expect(task.accountId).toBe(account.id);
    expect(root.taskId).toBe(task.id);
    expect(msg.taskId).toBe(task.id);
    expect(changes.taskId).toBe(task.id);
    expect(usage.accountId).toBe(account.id);
    expect(device.revoked).toBe(false);
    expect('password' in account).toBe(false);
    expect('token' in account).toBe(false);

    const project: AccountProject = {
      id: 'proj-1',
      accountId: account.id,
      folderPath: '/repo',
      displayName: 'repo',
      defaultMode: 'editable',
      createdAt: 1000,
      lastUsedAt: 1006,
    };
    const scopedTask: Task = { ...task, projectFolder: project.folderPath };
    expect(project.accountId).toBe(account.id);
    expect(scopedTask.projectFolder).toBe('/repo');
  });

  it('extracts error messages and folder display names consistently', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage('raw string')).toBe('raw string');
    expect(getErrorMessage(42)).toBe('42');

    expect(getFolderDisplayName('/Users/dev/Multigravity/')).toBe('Multigravity');
    expect(getFolderDisplayName('C:\\repo\\backend')).toBe('backend');
    expect(getFolderDisplayName('/')).toBe('/');

    expect(DEFAULT_IGNORE_PATTERNS).toContain('node_modules');
    expect(DEFAULT_IGNORE_PATTERNS).toContain('.git');
    expect(inferAttachmentKindAndMime('shot.jpg')).toEqual({
      kind: 'image',
      mimeType: 'image/jpeg',
    });
    expect(inferAttachmentKindAndMime('notes.md')).toEqual({
      kind: 'text',
      mimeType: 'text/markdown',
    });
    expect(inferAttachmentKindAndMime('spec.pdf')).toEqual({
      kind: 'binary',
      mimeType: 'application/pdf',
    });
    expect(inferAttachmentKindAndMime('blob', 'image/webp')).toEqual({
      kind: 'image',
      mimeType: 'image/webp',
    });
  });

  it('validates account auth methods and derives deduplicated default labels', () => {
    for (const method of ACCOUNT_AUTH_METHODS) {
      expect(isAccountAuthMethod(method)).toBe(true);
    }
    expect(isAccountAuthMethod('invalid')).toBe(false);

    expect(deriveDefaultAccountLabel('oauth-personal', [])).toBe('Google Account');
    expect(deriveDefaultAccountLabel('oauth-business', [])).toBe('Business Account');
    expect(deriveDefaultAccountLabel('oauth-personal', ['google account'])).toBe(
      'Google Account 2'
    );
    expect(
      deriveDefaultAccountLabel(
        'oauth-personal',
        [],
        'sayanghosh1887@gmail.com',
        undefined,
        'Sayan Ghosh'
      )
    ).toBe('Sayan Ghosh');
    expect(
      deriveDefaultAccountLabel(
        'oauth-personal',
        [],
        'john.doe99@gmail.com',
        undefined,
        'Sayan Ghosh'
      )
    ).toBe('John Doe');
    expect(
      deriveDefaultAccountLabel('oauth-business', ['Sayan Ghosh'], 'sayan@acme.com', 'Sayan Ghosh')
    ).toBe('Sayan Ghosh 2');
    expect(formatDisplayNameFromEmail('alice_rivera@company.io')).toBe('Alice Rivera');
    expect(isGenericAccountLabel('Google Account')).toBe(true);
    expect(isGenericAccountLabel('user@gmail.com')).toBe(true);
    expect(isGenericAccountLabel('Sayan Ghosh')).toBe(false);
  });

  it('validates settings layout, input, appearance presets, volume clamp, and hex colors', () => {
    expect(isInterfaceLayout('knowledge')).toBe(true);
    expect(isInterfaceLayout('engineering')).toBe(true);
    expect(isInterfaceLayout('invalid')).toBe(false);

    expect(isQueuedMessageBehavior('queue')).toBe(true);
    expect(isQueuedMessageBehavior('send_immediately')).toBe(true);
    expect(isQueuedMessageBehavior('later')).toBe(false);

    expect(isSendMessageKey('enter')).toBe(true);
    expect(isSendMessageKey('cmd_enter')).toBe(true);
    expect(isSendMessageKey('tab')).toBe(false);

    expect(isConversationStepDetail('default')).toBe(true);
    expect(isConversationStepDetail('verbose')).toBe(true);
    expect(isConversationStepDetail('quiet')).toBe(false);

    expect(isAppearanceThemeMode('system')).toBe(true);
    expect(isAppearanceThemeMode('light')).toBe(true);
    expect(isAppearanceThemeMode('dark')).toBe(true);
    expect(isAppearanceThemeMode('neon')).toBe(false);

    expect(isAppearanceContrastMode('default')).toBe(true);
    expect(isAppearanceContrastMode('strong')).toBe(true);
    expect(isAppearanceContrastMode('weak')).toBe(false);

    expect(clampVolumePercent(145)).toBe(100);
    expect(clampVolumePercent(-12)).toBe(0);
    expect(clampVolumePercent(72.6)).toBe(73);
    expect(clampVolumePercent('bad', 80)).toBe(80);

    expect(normalizeHexColor('#2f75c3', '#000000')).toBe('#2F75C3');
    expect(normalizeHexColor('bad-hex', '#FFFFFF')).toBe('#FFFFFF');

    expect(DEFAULT_TOOL_PERMISSIONS.terminal).toBe(true);
    expect(DEFAULT_NETWORK_ACCESS_RULES.mode).toBe('allow_all');
    expect(DEFAULT_VOICE_SETTINGS.voice).toBe('Fola');
    expect(DEFAULT_APPEARANCE_SETTINGS.fontSize).toBe(14);
    expect(DEFAULT_BROWSER_SETTINGS.restoreFocusOnOAuth).toBe(true);
    expect(LIGHT_THEME_PRESETS['Default Light']?.accent).toBe('#2F75C3');
    expect(DARK_THEME_PRESETS['Default Dark']?.background).toBe('#070708');
  });
});

describe('summarizeChatTitle', () => {
  it('turns the first prompt into a short readable chat name', () => {
    expect(summarizeChatTitle('fix the login bug')).toBe('Fix the login bug');
    expect(summarizeChatTitle('')).toBe('New chat');
    expect(summarizeChatTitle('   \n  ')).toBe('New chat');
    expect(summarizeChatTitle('Refactor the auth module. Then add tests for it.')).toBe(
      'Refactor the auth module'
    );
    expect(summarizeChatTitle('```js\nx\n```\nExplain this snippet please')).toBe(
      'Explain this snippet please'
    );
    const long = summarizeChatTitle(
      'Please migrate the entire billing service to the new payment provider and update docs'
    );
    expect(long.length).toBeLessThanOrEqual(48);
    expect(long.endsWith('…')).toBe(true);
    expect(long).not.toMatch(/\s…$/);
  });
});
