import {
  APP_NAME,
  type AppSettings,
  type EngineHealthStatus,
  type PairedDevice,
  type RemoteBridgeStatus,
  type RemotePairingPayload,
  type UpdateStatePayload,
} from '@multigravity/shared';
import {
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

export function ApplicationSection({ settings, onUpdateSettings }: ApplicationSectionProps) {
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
    </div>
  );
}
