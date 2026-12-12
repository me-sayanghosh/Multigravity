import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_META,
  type Account,
  type ApprovalRequestPayload,
  type ChangeSet,
  type EngineHealthStatus,
  type PairedDevice,
  type Task,
  type WorkspacePreset,
} from '@multigravity/shared';
import { AccountRail } from './AccountRail';
import { AccountsSettings } from './AccountsSettings';
import { AntigravityAppStartup } from './AntigravityAppStartup';
import { AppShell } from './AppShell';
import { ApprovalPromptBanner } from './ApprovalPromptBanner';
import { AttachmentPreviewStrip } from './AttachmentPreviewStrip';
import { ComposerPlusMenu } from './ComposerPlusMenu';
import { ConversationHistoryScreen } from './ConversationHistoryScreen';
import { DiffReview } from './DiffReview';
import { EngineCompatibilityModal } from './EngineCompatibilityModal';
import { LocalPermissionsPicker } from './LocalPermissionsPicker';
import { MessageStream } from './MessageStream';
import { ModelAndEffortPicker } from './ModelAndEffortPicker';
import { OverviewScreen } from './OverviewScreen';
import { PairedDevicesSettings } from './PairedDevicesSettings';
import { QrPairingModal } from './QrPairingModal';
import { AutomationsScreen } from './AutomationsScreen';
import { ShortcutHelpModal } from './ShortcutHelpModal';
import { StatusBadge } from './StatusBadge';
import { TaskQueuePanel } from './TaskQueuePanel';
import { VoiceDictationButton } from './VoiceDictationButton';
import { WelcomeSignInScreen } from './WelcomeSignInScreen';
import { WorkspaceCodeEditor } from './WorkspaceCodeEditor';
import { WorkspacePresetsPanel } from './WorkspacePresetsPanel';
import { WorkspaceTrustDialog } from './WorkspaceTrustDialog';
import { WorktreeModePicker } from './WorktreeModePicker';

describe('Accessibility & Non-Color-Only Status Enforcement', () => {
  it('enforces icon + text + role="status" + aria-live + aria-label on every StatusBadge', () => {
    for (const status of ACCOUNT_STATUSES) {
      const html = renderToStaticMarkup(<StatusBadge status={status} />);
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain(`aria-label="Status: ${ACCOUNT_STATUS_META[status].label}"`);
      expect(html).toContain('<svg');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain(ACCOUNT_STATUS_META[status].label);
    }
  });

  it('uses landmark roles and focus-visible ring styles across shell, approvals, and diffs', () => {
    const shellHtml = renderToStaticMarkup(
      <AppShell railContent={<nav aria-label="Accounts" />} topbarContent={<span>Top</span>}>
        <div>Body</div>
      </AppShell>
    );
    expect(shellHtml).toContain('<aside class="mg-rail" aria-label="Account rail">');
    expect(shellHtml).toContain('<header class="mg-topbar">');
    expect(shellHtml).toContain('<main class="mg-workspace">');

    const approval: ApprovalRequestPayload = {
      id: 'apr-1',
      accountId: 'acc-1',
      taskId: 't-1',
      title: 'Delete build output',
      kind: 'delete',
      riskLevel: 'high',
      commandOrPath: 'rm -rf dist',
      createdAt: 1,
    };
    const approvalHtml = renderToStaticMarkup(
      <ApprovalPromptBanner approvals={[approval]} onRespond={() => {}} />
    );
    expect(approvalHtml).toContain('role="region"');
    expect(approvalHtml).toContain('aria-label="Pending command approvals"');
    expect(approvalHtml).toContain('role="alert"');
    expect(approvalHtml).toContain('HIGH RISK');
    expect(approvalHtml).toContain('DELETE');

    const cs: ChangeSet = {
      id: 'cs-1',
      taskId: 't-1',
      diff: 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,1 @@\n-oldLine\n+newLine\n',
      files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 1 }],
      reviewState: 'pending',
      reviewComment: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const diffHtml = renderToStaticMarkup(
      <DiffReview
        taskTitle="Task 1"
        changeSet={cs}
        onBack={() => {}}
        onRefresh={() => {}}
        onReview={() => {}}
      />
    );
    expect(diffHtml).toContain('aria-label="Changed files"');
    expect(diffHtml).toContain('aria-current="true"');
    expect(diffHtml).toContain('<th scope="col" colSpan="2">Before</th>');
    expect(diffHtml).toContain('<th scope="col" colSpan="2">After</th>');
    expect(diffHtml).toContain('-1');
    expect(diffHtml).toContain('+1');

    const css = readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/src/styles/app.css'),
      'utf8'
    );
    expect(css).toContain(':focus-visible');
    expect(css).toContain('var(--focus-ring)');
  });

  it('verifies landmarks, dialog semantics, keyboard navigation, and accessible labels across all P0/P1/P2 views', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Work Pro',
      profileFolder: '/tmp/work',
      status: 'idle',
      createdAt: 1,
      updatedAt: 1,
    };
    const task: Task = {
      id: 't-1',
      accountId: 'acc-1',
      title: 'Audit a11y',
      state: 'done',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      conversationId: null,
      createdAt: 1,
      finishedAt: 2,
    };
    const engineHealth: EngineHealthStatus = {
      installed: true,
      binaryPath: '/usr/local/bin/agy',
      version: '1.5.19',
      pinnedVersion: '1.5.19',
      supportedRange: '>=1.5.0 <2.0.0',
      compatible: false,
    };
    const device: PairedDevice = {
      id: 'dev-1',
      label: 'Pixel',
      publicKey: 'pk',
      pairedAt: 1,
      lastSeen: 1,
      expiresAt: Date.now() + 60_000,
      revoked: false,
    };
    const preset: WorkspacePreset = {
      id: 'pre-1',
      name: 'Four Workspaces',
      slots: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const railHtml = renderToStaticMarkup(
      <AccountRail
        defaultGroupBy="account"
        accounts={[account]}
        tasksByAccount={{ 'acc-1': [task] }}
        activeAccountId="acc-1"
        activeScreen="task"
        onSelectAccount={() => {}}
        onNavigate={() => {}}
      />
    );
    expect(railHtml).toContain('aria-label="Accounts"');
    expect(railHtml).toContain('aria-current="page"');

    const overviewHtml = renderToStaticMarkup(
      <OverviewScreen
        accounts={[account]}
        tasksByAccount={{ 'acc-1': [task] }}
        activeTaskByAccount={{ 'acc-1': 't-1' }}
        usageByTask={{}}
        accountTokensByAccount={{ 'acc-1': 500 }}
        onOpenAccount={() => {}}
        onStopTask={() => {}}
      />
    );
    expect(overviewHtml).toContain('aria-label="Accounts overview"');

    const settingsHtml = renderToStaticMarkup(
      <AccountsSettings
        accounts={[account]}
        engineHealth={engineHealth}
        onUpdateSettings={() => {}}
        pairedDevices={[device]}
        onCreatePairing={async () => ({
          pairingUrl: 'https://pwa.example/#k=1',
          qrDataUrl: 'data:image/png;base64,AA==',
          expiresAt: Date.now() + 60_000,
          roomId: 'r1',
          relayUrl: 'wss://relay.example',
        })}
        onAddAccount={async () => {}}
        onRenameAccount={async () => {}}
        onReauthAccount={async () => {}}
        onRemoveAccount={async () => {}}
      />
    );
    expect(settingsHtml).toContain('for="mg-custom-agy-path"');
    expect(settingsHtml).toContain('aria-label="Paired remote devices"');

    const pairedHtml = renderToStaticMarkup(
      <PairedDevicesSettings
        devices={[device]}
        remoteStatus={{ connected: true, relayUrl: 'wss://relay.example', directEndpoint: null }}
        onCreatePairing={async () => ({
          pairingUrl: 'https://pwa.example/#k=1',
          qrDataUrl: 'data:image/png;base64,AA==',
          expiresAt: Date.now() + 60_000,
          roomId: 'r1',
          relayUrl: 'wss://relay.example',
        })}
        onConnectRelay={() => {}}
        onDisconnectRelay={() => {}}
        onStartDirectRemote={() => {}}
        onStopDirectRemote={() => {}}
        onRenameDevice={() => {}}
        onUpdateTtl={() => {}}
        onRevokeDevice={() => {}}
      />
    );
    expect(pairedHtml).toContain('aria-label="Relay WebSocket URL"');
    expect(pairedHtml).toContain('aria-label="Direct private or Tailscale IP"');
    expect(pairedHtml).toContain('aria-label="Session TTL for Pixel"');

    const qrHtml = renderToStaticMarkup(
      <QrPairingModal
        open={true}
        pairing={{
          pairingUrl: 'https://pwa.example/#secret',
          qrDataUrl: 'data:image/png;base64,AA==',
          expiresAt: Date.now() + 60_000,
          roomId: 'room-1',
          relayUrl: 'wss://relay.example',
        }}
        onRegenerate={() => {}}
        onClose={() => {}}
      />
    );
    expect(qrHtml).toContain('role="dialog"');
    expect(qrHtml).toContain('aria-modal="true"');
    expect(qrHtml).toContain('alt="QR code for MultiGravity mobile E2EE pairing"');

    const compatHtml = renderToStaticMarkup(
      <EngineCompatibilityModal
        engineHealth={engineHealth}
        dismissed={false}
        onDismiss={() => {}}
        onOpenAccounts={() => {}}
      />
    );
    expect(compatHtml).toContain('role="dialog"');
    expect(compatHtml).toContain('aria-modal="true"');

    const shortcutHtml = renderToStaticMarkup(<ShortcutHelpModal open={true} onClose={() => {}} />);
    expect(shortcutHtml).toContain('role="dialog"');
    expect(shortcutHtml).toContain('aria-modal="true"');

    const trustHtml = renderToStaticMarkup(
      <WorkspaceTrustDialog
        candidates={[
          {
            folderPath: '/tmp/repo',
            scan: {
              folderPath: '/tmp/repo',
              fileCount: 5,
              totalBytes: 1200,
              truncated: false,
              exceedsWarningThreshold: false,
            },
          },
        ]}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    expect(trustHtml).toContain('role="dialog"');
    expect(trustHtml).toContain('aria-modal="true"');

    const queueHtml = renderToStaticMarkup(
      <TaskQueuePanel
        accountLabel="Work Pro"
        items={[
          {
            id: 'q1',
            accountId: 'acc-1',
            title: 'Queued Task',
            prompt: 'Next task',
            model: 'gemini-4-hydrogen',
            effort: 'medium',
            folders: [],
            position: 0,
            createdAt: 1,
          },
        ]}
        onEnqueue={() => {}}
        onReorder={() => {}}
        onRemove={() => {}}
      />
    );
    expect(queueHtml).toContain('aria-label="Task queue for Work Pro"');

    const editorHtml = renderToStaticMarkup(
      <WorkspaceCodeEditor
        taskTitle="Audit a11y"
        files={[{ id: 'f1', rootFolderPath: '/tmp/repo', relativePath: 'a.ts', readOnly: false }]}
        tabs={[
          {
            fileId: 'f1',
            relativePath: 'a.ts',
            rootFolderPath: '/tmp/repo',
            content: 'const x = 1;',
            savedContent: 'const x = 1;',
            readOnly: false,
          },
        ]}
        activeFileId="f1"
        onBack={() => {}}
        onSelectFile={() => {}}
        onSelectTab={() => {}}
        onCloseTab={() => {}}
        onChangeContent={() => {}}
        onSaveFile={() => {}}
      />
    );
    expect(editorHtml).toContain('aria-label="Embedded code editor"');
    expect(editorHtml).toContain('aria-label="Workspace files"');

    const presetsHtml = renderToStaticMarkup(
      <WorkspacePresetsPanel
        presets={[preset]}
        canSaveCurrent={true}
        onSavePreset={() => {}}
        onLaunchPreset={() => {}}
        onDeletePreset={() => {}}
      />
    );
    expect(presetsHtml).toContain('aria-label="Saved workspace presets"');
    expect(presetsHtml).toContain('aria-label="Workspace preset name"');

    const treeRailHtml = renderToStaticMarkup(
      <AccountRail
        defaultGroupBy="account"
        accounts={[
          {
            id: 'acc-1',
            label: 'sayanghosh1887@gmail.com',
            profileFolder: '/tmp/p1',
            status: 'idle',
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
        projectsByAccount={{
          'acc-1': [
            {
              id: 'proj-1',
              accountId: 'acc-1',
              folderPath: '/repo/web',
              displayName: 'web',
              defaultMode: 'editable',
              createdAt: 1,
              lastUsedAt: 1,
            },
          ],
        }}
        tasksByAccount={{ 'acc-1': [] }}
        activeAccountId="acc-1"
        activeScreen="task"
        onSelectAccount={() => {}}
        onConnectFolder={() => {}}
        onDisconnectFolder={() => {}}
        onNewTaskInFolder={() => {}}
        onNavigate={() => {}}
      />
    );
    expect(treeRailHtml).toContain('aria-label="Connect folder for sayanghosh1887@gmail.com"');
    expect(treeRailHtml).toContain('aria-label="Collapse sayanghosh1887@gmail.com"');
    expect(treeRailHtml).toContain('aria-label="New conversation in web"');
    expect(treeRailHtml).toContain('aria-label="Disconnect web from sayanghosh1887@gmail.com"');

    const stripHtml = renderToStaticMarkup(
      <AttachmentPreviewStrip
        folders={[{ folderPath: '/tmp/repo', mode: 'editable', ignorePatterns: [] }]}
        attachments={[
          {
            id: 'img-1',
            name: 'shot.png',
            mimeType: 'image/png',
            size: 100,
            kind: 'image',
            dataBase64: 'AAAA',
          },
        ]}
        onToggleMode={() => {}}
        onUpdateIgnorePatterns={() => {}}
        onRemoveFolder={() => {}}
        onRemoveAttachment={() => {}}
      />
    );
    expect(stripHtml).toContain('aria-label="Attached workspace folders and files"');
    expect(stripHtml).toContain('aria-label="Toggle mode for repo, currently editable"');
    expect(stripHtml).toContain('aria-label="Image and screenshot previews"');
    expect(stripHtml).toContain('aria-label="Preview shot.png"');

    const plusHtml = renderToStaticMarkup(<ComposerPlusMenu onPickFiles={() => {}} />);
    expect(plusHtml).toContain('aria-haspopup="menu"');

    const modelHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={[]}
        selectedModelId="gemini-4-hydrogen"
        selectedEffort="high"
        defaultOpen
        onChange={() => {}}
      />
    );
    expect(modelHtml).toContain('role="menu"');
    expect(modelHtml).toContain('role="menuitemradio"');

    const permHtml = renderToStaticMarkup(
      <LocalPermissionsPicker mode="turbo" defaultOpen onChange={() => {}} />
    );
    expect(permHtml).toContain('aria-label="Local Permissions"');
    expect(permHtml).toContain('aria-checked="true"');

    const voiceHtml = renderToStaticMarkup(<VoiceDictationButton onTranscript={() => {}} />);
    expect(voiceHtml).toContain('aria-label="Voice input"');

    const worktreeHtml = renderToStaticMarkup(
      <WorktreeModePicker mode="worktree" defaultOpen onChangeMode={() => {}} />
    );
    expect(worktreeHtml).toContain('aria-label="Execution target: New Worktree"');
    expect(worktreeHtml).toContain('role="menuitemradio"');

    const startupHtml = renderToStaticMarkup(<AntigravityAppStartup onAddAccount={() => {}} />);
    expect(startupHtml).toContain('aria-label="Antigravity Workspace"');

    const historyHtml = renderToStaticMarkup(
      <ConversationHistoryScreen
        accounts={[]}
        tasksByAccount={{}}
        onOpenTask={() => {}}
        onNewConversation={() => {}}
      />
    );
    expect(historyHtml).toContain('aria-label="Conversation History"');
    expect(historyHtml).toContain('aria-label="Search conversations"');

    const schedHtml = renderToStaticMarkup(
      <AutomationsScreen
        accounts={[]}
        folders={[]}
        loadAutomations={async () => []}
        onCreate={async () => ({}) as never}
        onSetEnabled={async () => ({}) as never}
        onDelete={async () => {}}
        onRunNow={async () => ({ taskId: 't' })}
        pollMs={0}
      />
    );
    expect(schedHtml).toContain('aria-label="Automations"');
    expect(schedHtml).toContain('Create with Prompt');

    const welcomeHtml = renderToStaticMarkup(
      <WelcomeSignInScreen
        engineHealth={{
          installed: true,
          binaryPath: '/usr/local/bin/agy',
          version: '1.5.28',
          pinnedVersion: '1.5.19',
          compatible: true,
        }}
        defaultTroubleOpen
        onSignIn={() => {}}
      />
    );
    expect(welcomeHtml).toContain('aria-label="Welcome to MultiGravity"');
    expect(welcomeHtml).toContain('aria-label="Sign-in troubleshooting"');
    expect(welcomeHtml).toContain('aria-expanded="true"');

    const streamHtml = renderToStaticMarkup(
      <MessageStream
        accountLabel="Work Pro"
        isRunning
        defaultPinnedBottom={false}
        messages={[
          { id: 'u1', taskId: 't1', role: 'user', content: 'Hello', timestamp: 1 },
          {
            id: 'a1',
            taskId: 't1',
            role: 'assistant',
            content: '<thought>Thinking</thought>Response',
            timestamp: 2,
          },
        ]}
      />
    );
    expect(streamHtml).toContain('aria-label="Scroll to latest message"');
    expect(streamHtml).toContain('role="status"');
  });
});
