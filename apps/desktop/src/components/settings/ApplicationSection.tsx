import { useEffect, useState } from 'react';
import { ChevronRight, QrCode } from 'lucide-react';
import {
  APP_NAME,
  type AppSettings,
  type EngineHealthStatus,
  type PairedDevice,
  type RemoteBridgeStatus,
  type RemotePairingPayload,
  type UpdateStatePayload,
} from '@multigravity/shared';
import { PairedDevicesSettings } from '../PairedDevicesSettings';
import {
  SettingsActionButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsToggle,
} from './SettingsControls';

export interface ApplicationSectionProps {
  settings: AppSettings;
  appVersion: string;
  engineHealth: EngineHealthStatus | null;
  updateState: UpdateStatePayload | null;
  pairedDevices: PairedDevice[];
  remoteStatus: RemoteBridgeStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onOpenNotificationPreferences?: () => Promise<void> | void;
  onCheckForUpdates: () => Promise<void> | void;
  onDownloadUpdate: () => Promise<void> | void;
  onInstallUpdate: () => Promise<void> | void;
  onExportDiagnostics: () => Promise<string | null> | void;
  onCreatePairing: (relayUrl?: string) => Promise<RemotePairingPayload>;
  onConnectRelay: (relayUrl: string) => Promise<void> | void;
  onDisconnectRelay: () => Promise<void> | void;
  onStartDirectRemote: (bindHost: string) => Promise<void> | void;
  onStopDirectRemote: () => Promise<void> | void;
  onRenamePairedDevice: (deviceId: string, label: string) => Promise<void> | void;
  onUpdatePairedDeviceTtl: (deviceId: string, sessionTtlMs: number) => Promise<void> | void;
  onRevokePairedDevice: (deviceId: string) => Promise<void> | void;
  onOpenAccounts?: () => void;
}

export function ApplicationSection({
  settings,
  appVersion,
  engineHealth,
  updateState,
  pairedDevices,
  remoteStatus,
  onUpdateSettings,
  onOpenNotificationPreferences,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onExportDiagnostics,
  onCreatePairing,
  onConnectRelay,
  onDisconnectRelay,
  onStartDirectRemote,
  onStopDirectRemote,
  onRenamePairedDevice,
  onUpdatePairedDeviceTtl,
  onRevokePairedDevice,
  onOpenAccounts,
}: ApplicationSectionProps) {
  const remoteEnabled = Boolean(settings.remoteControlEnabled);
  const [deviceNameDraft, setDeviceNameDraft] = useState(settings.deviceName ?? '');
  const [pairing, setPairing] = useState<RemotePairingPayload | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customPathDraft, setCustomPathDraft] = useState(settings.customAgyPath ?? '');
  const [diagNotice, setDiagNotice] = useState<string | null>(null);

  useEffect(() => {
    setCustomPathDraft(settings.customAgyPath ?? '');
  }, [settings.customAgyPath]);

  useEffect(() => {
    setDeviceNameDraft(settings.deviceName ?? '');
  }, [settings.deviceName]);

  useEffect(() => {
    if (!remoteEnabled || pairing) return;
    let active = true;
    void onCreatePairing()
      .then((res) => {
        if (active) setPairing(res);
      })
      .catch(() => {
        // Ignore pairing preview error if offline
      });
    return () => {
      active = false;
    };
  }, [remoteEnabled, pairing, onCreatePairing]);

  const handleToggleRemoteControl = async (enabled: boolean) => {
    await onUpdateSettings({ remoteControlEnabled: enabled });
    if (enabled && !pairing) {
      try {
        setPairing(await onCreatePairing());
      } catch {
        // handled quietly in preview card
      }
    }
  };

  const handleCopyRemoteLink = async () => {
    const link = pairing?.pairingUrl;
    if (!link || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-application">
      <SettingsSectionHeader title="Application" subtitle={`Manage ${APP_NAME} app settings.`} />

      <SettingsGroup title="General">
        <SettingsRow
          title="Prevent sleep"
          description="Prevent the computer from sleeping while the app is running."
          control={
            <SettingsToggle
              checked={Boolean(settings.keepAwake)}
              ariaLabel="Prevent sleep"
              onChange={(keepAwake) => void onUpdateSettings({ keepAwake })}
            />
          }
        />

        <SettingsRow
          title="Keep in menu bar"
          description="Keep the app accessible from the menu bar and running in the background when all windows are closed."
          control={
            <SettingsToggle
              checked={settings.keepInMenuBar ?? true}
              ariaLabel="Keep in menu bar"
              onChange={(keepInMenuBar) => void onUpdateSettings({ keepInMenuBar })}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Remote Control">
        <SettingsRow
          title="Enable Remote Control"
          description="Work with local agents from another device."
          control={
            <SettingsToggle
              checked={remoteEnabled}
              ariaLabel="Enable Remote Control"
              onChange={(next) => void handleToggleRemoteControl(next)}
            />
          }
        />

        {remoteEnabled && (
          <div className="mgs-remote-device-row" data-testid="mgs-remote-device-card">
            <div className="mgs-remote-device-left">
              <div className="mgs-row-title">Device name</div>
              <input
                type="text"
                aria-label="Device name"
                className="mgs-device-pill-input"
                value={deviceNameDraft}
                placeholder="local-device"
                onChange={(e) => setDeviceNameDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = deviceNameDraft.trim();
                  if (trimmed && trimmed !== (settings.deviceName ?? '')) {
                    void onUpdateSettings({ deviceName: trimmed });
                  }
                }}
              />
              <div className="mgs-row-desc">
                Scan the code to open this device in Remote Control, or{' '}
                <button
                  type="button"
                  className="mgs-inline-link"
                  onClick={() => void handleCopyRemoteLink()}
                >
                  {copiedLink ? 'copied!' : 'copy link.'}
                </button>
              </div>
            </div>
            <div className="mgs-qr-box" aria-label="Remote pairing QR code">
              {pairing?.qrDataUrl ? (
                <img src={pairing.qrDataUrl} alt="Remote pairing QR" className="mgs-qr-img" />
              ) : (
                <QrCode size={48} color="#111318" aria-hidden="true" />
              )}
            </div>
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup title="Notifications">
        <SettingsRow
          title="Notification settings"
          description="To modify notification settings, open your operating system's system preferences."
          control={
            <SettingsActionButton
              label="Open System Preferences"
              onClick={() => void onOpenNotificationPreferences?.()}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Version">
        <SettingsRow
          title="App version"
          control={
            <span
              className="mgs-row-desc"
              style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}
            >
              {appVersion}
            </span>
          }
        />
      </SettingsGroup>

      <div>
        <button
          type="button"
          className="mgs-subtle-link-btn"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
        >
          <span>Advanced Settings</span>
          <ChevronRight
            size={14}
            style={{
              transform: advancedOpen ? 'rotate(90deg)' : 'rotate(0deg)',
              transition: 'transform 140ms ease',
            }}
            aria-hidden="true"
          />
        </button>

        {advancedOpen && (
          <div
            className="mgs-section-stack"
            style={{ marginTop: 14 }}
            data-testid="mgs-advanced-drawer"
          >
            <SettingsGroup title="Engine & Diagnostics">
              <SettingsRow
                title="Custom agy CLI path"
                description={
                  engineHealth?.installed
                    ? `Detected version ${engineHealth.version ?? 'unknown'}`
                    : 'agy binary not found in PATH'
                }
                control={
                  <div className="mgs-shortcut-pair">
                    <input
                      type="text"
                      aria-label="Custom agy CLI path"
                      className="mgs-device-pill-input"
                      style={{ width: 200 }}
                      placeholder="Auto-detect"
                      value={customPathDraft}
                      onChange={(e) => setCustomPathDraft(e.target.value)}
                    />
                    <SettingsActionButton
                      label="Save"
                      onClick={() =>
                        void onUpdateSettings({ customAgyPath: customPathDraft.trim() || null })
                      }
                    />
                  </div>
                }
              />

              <SettingsRow
                title="Application updates"
                description={
                  updateState?.status === 'available'
                    ? `Update ${updateState.availableVersion} is ready.`
                    : `Status: ${updateState?.status ?? 'idle'}`
                }
                control={
                  <div className="mgs-shortcut-pair">
                    <SettingsActionButton
                      label="Check for Updates"
                      onClick={() => void onCheckForUpdates()}
                    />
                    {updateState?.status === 'available' && (
                      <SettingsActionButton
                        label="Download"
                        onClick={() => void onDownloadUpdate()}
                      />
                    )}
                    {updateState?.status === 'downloaded' && (
                      <SettingsActionButton
                        label="Restart & Install"
                        onClick={() => void onInstallUpdate()}
                      />
                    )}
                  </div>
                }
              />

              <SettingsRow
                title="Diagnostics bundle"
                description={diagNotice ?? 'Export redacted runtime logs and DB health summary.'}
                control={
                  <SettingsActionButton
                    label="Export Diagnostics"
                    onClick={() => {
                      void Promise.resolve(onExportDiagnostics()).then((saved) => {
                        setDiagNotice(
                          saved ? `Saved to ${saved}` : 'Diagnostics export dismissed.'
                        );
                      });
                    }}
                  />
                }
              />

              {onOpenAccounts && (
                <SettingsRow
                  title="Connected Google Accounts"
                  description="Add, rename, re-authenticate, or remove accounts."
                  control={
                    <SettingsActionButton label="Manage Accounts" onClick={onOpenAccounts} />
                  }
                />
              )}
            </SettingsGroup>

            <PairedDevicesSettings
              devices={pairedDevices}
              remoteStatus={remoteStatus}
              onCreatePairing={onCreatePairing}
              onConnectRelay={onConnectRelay}
              onDisconnectRelay={onDisconnectRelay}
              onStartDirectRemote={onStartDirectRemote}
              onStopDirectRemote={onStopDirectRemote}
              onRenameDevice={onRenamePairedDevice}
              onUpdateTtl={onUpdatePairedDeviceTtl}
              onRevokeDevice={onRevokePairedDevice}
            />
          </div>
        )}
      </div>
    </div>
  );
}
