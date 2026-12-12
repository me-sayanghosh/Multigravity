import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_SETTINGS, IPC_CHANNELS, type AppEvent } from './ipc.js';

describe('IPC contracts and Event Bus payloads', () => {
  it('defines unique channel identifiers under mg: namespace', () => {
    const values = Object.values(IPC_CHANNELS);
    expect(new Set(values).size).toBe(values.length);
    for (const ch of values) {
      expect(ch.startsWith('mg:')).toBe(true);
    }
  });

  it('narrows AppEvent discriminated union cleanly', () => {
    const event: AppEvent = {
      type: 'account:status',
      accountId: 'acc-1',
      status: 'running',
      timestamp: 1234,
    };
    expect(event.type).toBe('account:status');
    if (event.type === 'account:status') {
      expect(event.status).toBe('running');
    }

    const projectEvent: AppEvent = {
      type: 'account:project-added',
      accountId: 'acc-1',
      project: {
        id: 'proj-1',
        accountId: 'acc-1',
        folderPath: '/repo',
        displayName: 'repo',
        defaultMode: 'editable',
        createdAt: 10,
        lastUsedAt: 10,
      },
    };
    expect(projectEvent.type).toBe('account:project-added');
    expect(IPC_CHANNELS.FOLDERS_CONNECT_ACCOUNT).toBe('mg:folders:connect-account');
    expect(IPC_CHANNELS.TASKS_UPDATE_PERMISSION).toBe('mg:tasks:update-permission');
    expect(IPC_CHANNELS.SHELL_OPEN_EXTERNAL).toBe('mg:shell:open-external');
    expect(IPC_CHANNELS.SYSTEM_OPEN_NOTIFICATION_PREFS).toBe('mg:system:open-notification-prefs');
    expect(IPC_CHANNELS.ACCOUNTS_CANCEL_AUTH).toBe('mg:accounts:cancel-auth');
    expect(DEFAULT_APP_SETTINGS.permissionMode).toBe('default');
    expect(DEFAULT_APP_SETTINGS.interfaceLayout).toBe('engineering');
    expect(DEFAULT_APP_SETTINGS.notificationsEnabled).toBe(true);
    expect(DEFAULT_APP_SETTINGS.appearance?.theme).toBe('dark');
    expect(DEFAULT_APP_SETTINGS.voiceMode?.voice).toBe('Fola');
  });
});

describe('applyMessageDelta', () => {
  it('appends normally and dedupes deltas already contained in a snapshot', async () => {
    const { applyMessageDelta } = await import('./ipc.js');
    expect(applyMessageDelta('ab', 'cd')).toBe('abcd');
    expect(applyMessageDelta('ab', 'cd', 4)).toBe('abcd');
    // snapshot already holds the full text: replayed deltas are no-ops
    expect(applyMessageDelta('abcd', 'cd', 4)).toBe('abcd');
    // snapshot holds part of the delta: only the missing tail is appended
    expect(applyMessageDelta('abc', 'cd', 4)).toBe('abcd');
  });
});
