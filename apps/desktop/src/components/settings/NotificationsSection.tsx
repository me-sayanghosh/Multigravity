import type { AppSettings } from '@multigravity/shared';
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSlider,
  SettingsToggle,
} from './SettingsControls';

export interface NotificationsSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export function NotificationsSection({ settings, onUpdateSettings }: NotificationsSectionProps) {
  const notificationsEnabled = settings.notificationsEnabled ?? true;
  const soundEnabled = settings.notificationSoundEnabled ?? false;
  const volume = settings.notificationVolume ?? 100;

  return (
    <div className="mgs-section-stack" data-testid="settings-section-notifications">
      <SettingsSectionHeader
        title="Notifications"
        subtitle="Manage your notification preferences."
      />

      <SettingsGroup title="General">
        <SettingsRow
          title="Enable notifications for agent"
          description="Show system notifications when your action is needed or the agent finishes."
          control={
            <SettingsToggle
              checked={notificationsEnabled}
              ariaLabel="Enable notifications for agent"
              onChange={(next) => void onUpdateSettings({ notificationsEnabled: next })}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Sound">
        <SettingsRow
          title="Enable sounds for agent"
          description="Play a sound when your action is needed or the agent finishes."
          control={
            <SettingsToggle
              checked={soundEnabled}
              ariaLabel="Enable sounds for agent"
              onChange={(next) => void onUpdateSettings({ notificationSoundEnabled: next })}
            />
          }
        />

        <SettingsRow
          title="Volume"
          description="Set the volume of agent sounds."
          htmlFor="mgs-notification-volume"
          control={
            <SettingsSlider
              id="mgs-notification-volume"
              ariaLabel="Notification sound volume"
              value={volume}
              onChange={(next) => void onUpdateSettings({ notificationVolume: next })}
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
