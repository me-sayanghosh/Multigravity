import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_AUTH_METHODS,
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_META,
  DEFAULT_IGNORE_PATTERNS,
  deriveDefaultAccountLabel,
  formatDisplayNameFromEmail,
  getErrorMessage,
  getFolderDisplayName,
  inferAttachmentKindAndMime,
  isAccountAuthMethod,
  isAccountStatus,
  isGenericAccountLabel,
  isLocalPermissionMode,
  LOCAL_PERMISSION_META,
  LOCAL_PERMISSION_MODES,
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
});
