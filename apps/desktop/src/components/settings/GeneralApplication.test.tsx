import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_SETTINGS } from '@multigravity/shared';
import { ApplicationSection } from './ApplicationSection';
import { GeneralSection } from './GeneralSection';

describe('GeneralSection & ApplicationSection', () => {
  it('renders General layout cards, permissions, input box, and voice mode controls', () => {
    const html = renderToStaticMarkup(
      <GeneralSection
        settings={{
          ...DEFAULT_APP_SETTINGS,
          interfaceLayout: 'engineering',
          permissionMode: 'turbo',
          queuedMessageBehavior: 'queue',
          sendMessageKey: 'enter',
          voiceMode: { voice: 'Fola', microphoneId: 'default', volume: 100 },
        }}
        onUpdateSettings={vi.fn()}
      />
    );

    expect(html).toContain('Knowledge Work');
    expect(html).toContain('Software Engineering');
    expect(html).toContain('Global Permissions');
    expect(html).toContain('Permission preset');
    expect(html).toContain('Tool permissions');
    expect(html).toContain('Network access rules');
    expect(html).toContain('Queued messages');
    expect(html).toContain('Send Immediately');
    expect(html).toContain('Cmd+Enter');
    expect(html).toContain('Voice mode');
    expect(html).toContain('Fola');
    expect(html).toContain('System default');
    expect(html).toContain('100%');
  });

  it('renders Application sleep/menu-bar switches, remote device card, notification prefs, and version', () => {
    const html = renderToStaticMarkup(
      <ApplicationSection
        settings={{
          ...DEFAULT_APP_SETTINGS,
          keepAwake: false,
          keepInMenuBar: true,
          remoteControlEnabled: true,
          deviceName: 'sayans-macbook-air-local-orbital-planet',
        }}
        appVersion="2.39.0"
        engineHealth={null}
        updateState={null}
        pairedDevices={[]}
        remoteStatus={{ connected: false, relayUrl: null }}
        onUpdateSettings={vi.fn()}
        onCheckForUpdates={vi.fn()}
        onDownloadUpdate={vi.fn()}
        onInstallUpdate={vi.fn()}
        onExportDiagnostics={vi.fn()}
        onCreatePairing={async () => ({
          pairingUrl: 'https://multigravity.app/pair#demo',
          qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          expiresAt: 1000,
          roomId: 'room-1',
          relayUrl: 'wss://relay.example',
        })}
        onConnectRelay={vi.fn()}
        onDisconnectRelay={vi.fn()}
        onStartDirectRemote={vi.fn()}
        onStopDirectRemote={vi.fn()}
        onRenamePairedDevice={vi.fn()}
        onUpdatePairedDeviceTtl={vi.fn()}
        onRevokePairedDevice={vi.fn()}
      />
    );

    expect(html).toContain('Prevent sleep');
    expect(html).toContain('Keep in menu bar');
    expect(html).toContain('Enable Remote Control');
    expect(html).toContain('sayans-macbook-air-local-orbital-planet');
    expect(html).toContain('copy link.');
    expect(html).toContain('Open System Preferences');
    expect(html).toContain('2.39.0');
    expect(html).toContain('Advanced Settings');
  });
});
