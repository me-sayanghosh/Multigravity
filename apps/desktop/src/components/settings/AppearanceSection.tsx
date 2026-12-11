import { Monitor, Moon, Sun } from 'lucide-react';
import {
  AVAILABLE_APPEARANCE_FONTS,
  AVAILABLE_APPEARANCE_FONT_SIZES,
  DEFAULT_APPEARANCE_SETTINGS,
  type AppSettings,
  type AppearanceContrastMode,
  type AppearanceSettings,
  type AppearanceThemeMode,
  type ConversationStepDetail,
} from '@multigravity/shared';
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSelect,
  SettingsToggle,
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

      <SettingsGroup title="Appearance">
        <SettingsRow
          title="Theme"
          control={
            <SettingsSegmented
              value={appearance.theme}
              ariaLabel="Theme"
              compactIcons
              options={[
                {
                  value: 'system',
                  ariaLabel: 'System theme',
                  label: <Monitor size={14} aria-hidden="true" />,
                },
                {
                  value: 'light',
                  ariaLabel: 'Light theme',
                  label: <Sun size={14} aria-hidden="true" />,
                },
                {
                  value: 'dark',
                  ariaLabel: 'Dark theme',
                  label: <Moon size={14} aria-hidden="true" />,
                },
              ]}
              onChange={(val) => updateAppearance({ theme: val as AppearanceThemeMode })}
            />
          }
        />

        <SettingsRow
          title="Contrast"
          control={
            <SettingsSegmented
              value={appearance.contrast}
              ariaLabel="Contrast"
              options={[
                { value: 'default', label: 'Default' },
                { value: 'strong', label: 'Strong' },
              ]}
              onChange={(val) => updateAppearance({ contrast: val as AppearanceContrastMode })}
            />
          }
        />

        <SettingsRow
          title="Font"
          htmlFor="mgs-appearance-font"
          control={
            <SettingsSelect
              id="mgs-appearance-font"
              ariaLabel="Font"
              value={appearance.font}
              options={AVAILABLE_APPEARANCE_FONTS.map((f) => ({ value: f, label: f }))}
              onChange={(font) => updateAppearance({ font })}
            />
          }
        />

        <SettingsRow
          title="Font size"
          htmlFor="mgs-appearance-font-size"
          control={
            <SettingsSelect
              id="mgs-appearance-font-size"
              ariaLabel="Font size"
              value={String(appearance.fontSize)}
              options={AVAILABLE_APPEARANCE_FONT_SIZES.map((sz) => ({
                value: String(sz),
                label: `${sz}px`,
              }))}
              onChange={(val) => updateAppearance({ fontSize: Number(val) })}
            />
          }
        />

        <SettingsRow
          title="Seasonal touches"
          description="Small holiday details through Jan 1"
          control={
            <SettingsToggle
              checked={appearance.seasonalTouches}
              ariaLabel="Seasonal touches"
              onChange={(seasonalTouches) => updateAppearance({ seasonalTouches })}
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
