import {
  DEFAULT_APPEARANCE_SETTINGS,
  type AppSettings,
  type AppearanceSettings,
  type ConversationStepDetail,
} from '@multigravity/shared';
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
} from './SettingsControls';

export interface AppearanceSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export function AppearanceSection({ settings, onUpdateSettings }: AppearanceSectionProps) {
  const appearance: AppearanceSettings = settings.appearance ?? DEFAULT_APPEARANCE_SETTINGS;

  const updateAppearance = (patch: Partial<AppearanceSettings>) => {
    void onUpdateSettings({
      appearance: {
        ...appearance,
        ...patch,
      },
    });
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-appearance">
      <SettingsSectionHeader
        title="Appearance"
        subtitle="Configure the agent's visual theme and display preferences."
      />

      <SettingsGroup title="Chat">
        <SettingsRow
          title="Conversation steps"
          description="Choose how much detail is shown during a conversation."
          control={
            <SettingsSegmented
              value={appearance.conversationSteps}
              ariaLabel="Conversation steps"
              options={[
                { value: 'default', label: 'Default' },
                { value: 'verbose', label: 'Verbose' },
              ]}
              onChange={(val) =>
                updateAppearance({ conversationSteps: val as ConversationStepDetail })
              }
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
