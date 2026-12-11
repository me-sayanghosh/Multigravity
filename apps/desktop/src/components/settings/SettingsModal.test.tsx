import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_APP_SETTINGS,
  type Account,
  type AccountProject,
  type Task,
} from '@multigravity/shared';
import { SettingsModal } from './SettingsModal';
import { SettingsSidebar } from './SettingsSidebar';

const account: Account = {
  id: 'acc-1',
  label: 'Sayan Ghosh',
  authMethod: 'oauth-personal',
  profileFolder: '/tmp/p1',
  status: 'done',
  createdAt: 1,
  updatedAt: 1,
};

const projects: AccountProject[] = [
  {
    id: 'p1',
    accountId: 'acc-1',
    folderPath: '/work/Multigravity',
    displayName: 'Multigravity',
    defaultMode: 'editable',
    createdAt: 1,
    lastUsedAt: 1,
  },
  {
    id: 'p2',
    accountId: 'acc-1',
    folderPath: '/work/aicottonist',
    displayName: 'aicottonist new',
    defaultMode: 'editable',
    createdAt: 2,
    lastUsedAt: 2,
  },
  {
    id: 'p3',
    accountId: 'acc-1',
    folderPath: '/work/AgriSath',
    displayName: 'AgriSath',
    defaultMode: 'editable',
    createdAt: 3,
    lastUsedAt: 3,
  },
  {
    id: 'p4',
    accountId: 'acc-1',
    folderPath: '/work/CakeFantasy',
    displayName: 'CakeFantasy',
    defaultMode: 'editable',
    createdAt: 4,
    lastUsedAt: 4,
  },
];

const tasks: Task[] = [
  {
    id: 't1',
    accountId: 'acc-1',
    title: 'Standalone question',
    state: 'done',
    model: 'gemini-4-hydrogen',
    effort: 'medium',
    projectFolder: null,
    conversationId: null,
    createdAt: 10,
    finishedAt: 20,
  },
];

describe('SettingsSidebar & SettingsModal', () => {
  it('renders left sidebar sections, capped projects with Show All, Not in Project Conversations, Give Feedback, and user profile', () => {
    const html = renderToStaticMarkup(
      <SettingsSidebar
        activeTab="general"
        selectedProjectPath={null}
        searchQuery=""
        onSearchChange={vi.fn()}
        onSelectTab={vi.fn()}
        projects={projects}
        activeAccount={account}
      />
    );

    expect(html).toContain('Search settings');
    for (const label of [
      'General',
      'Application',
      'Appearance',
      'Shortcuts',
      'Notifications',
      'Models',
      'Browser',
      'Projects',
      'Multigravity',
      'aicottonist new',
      'AgriSath',
      'Show All',
      'Not in Project',
      'Conversations',
      'Give Feedback',
      'Sayan Ghosh',
    ]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain('CakeFantasy');
  });

  it('renders closed when open=false and renders modal dialog sections when open=true', () => {
    const baseProps = {
      onClose: vi.fn(),
      settings: DEFAULT_APP_SETTINGS,
      appVersion: '2.39.0',
      accounts: [account],
      activeAccount: account,
      projects,
      tasks,
      modelsByAccount: {},
      engineHealth: null,
      updateState: null,
      pairedDevices: [],
      remoteStatus: { connected: false, relayUrl: null },
      onUpdateSettings: vi.fn(),
      onCheckForUpdates: vi.fn(),
      onDownloadUpdate: vi.fn(),
      onInstallUpdate: vi.fn(),
      onExportDiagnostics: vi.fn(),
      onCreatePairing: async () => ({
        pairingUrl: 'https://multigravity.app/pair#1',
        qrDataUrl: '',
        expiresAt: 1000,
        roomId: 'r1',
        relayUrl: 'wss://r.example',
      }),
      onConnectRelay: vi.fn(),
      onDisconnectRelay: vi.fn(),
      onStartDirectRemote: vi.fn(),
      onStopDirectRemote: vi.fn(),
      onRenamePairedDevice: vi.fn(),
      onUpdatePairedDeviceTtl: vi.fn(),
      onRevokePairedDevice: vi.fn(),
      onAddAccount: vi.fn(),
      onRenameAccount: vi.fn(),
      onReauthAccount: vi.fn(),
      onRemoveAccount: vi.fn(),
      onRefreshModels: vi.fn(),
      onConnectProjectFolder: vi.fn(),
      onDisconnectProjectFolder: vi.fn(),
      onSelectConversation: vi.fn(),
    };

    expect(renderToStaticMarkup(<SettingsModal open={false} {...baseProps} />)).toBe('');

    const feedbackHtml = renderToStaticMarkup(
      <SettingsModal open={true} initialTab="feedback" {...baseProps} />
    );
    expect(feedbackHtml).toContain('role="dialog"');
    expect(feedbackHtml).toContain('aria-modal="true"');
    expect(feedbackHtml).toContain('Send Feedback');

    const convHtml = renderToStaticMarkup(
      <SettingsModal open={true} initialTab="conversations" {...baseProps} />
    );
    expect(convHtml).toContain('Standalone question');
  });
});
