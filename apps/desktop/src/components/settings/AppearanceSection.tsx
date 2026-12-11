import { useState } from 'react';
import { ChevronRight, Monitor, Moon, Sun } from 'lucide-react';
import {
  AVAILABLE_APPEARANCE_FONTS,
  AVAILABLE_APPEARANCE_FONT_SIZES,
  DARK_THEME_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  LIGHT_THEME_PRESETS,
  normalizeHexColor,
  type AppSettings,
  type AppearanceContrastMode,
  type AppearanceSettings,
  type AppearanceThemeMode,
  type ConversationStepDetail,
  type ThemePaletteSettings,
} from '@multigravity/shared';
import {
  SettingsColorInput,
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
  const [lightDrafts, setLightDrafts] = useState<Record<string, string>>({});
  const [darkDrafts, setDarkDrafts] = useState<Record<string, string>>({});
  const [codePreviewOpen, setCodePreviewOpen] = useState(false);

  const updateAppearance = (patch: Partial<AppearanceSettings>) => {
    void onUpdateSettings({
      appearance: {
        ...appearance,
        ...patch,
      },
    });
  };

  const updateLightPalette = (patch: Partial<ThemePaletteSettings>) => {
    updateAppearance({
      lightTheme: {
        ...appearance.lightTheme,
        ...patch,
      },
    });
  };

  const updateDarkPalette = (patch: Partial<ThemePaletteSettings>) => {
    updateAppearance({
      darkTheme: {
        ...appearance.darkTheme,
        ...patch,
      },
    });
  };

  const lightPresetOptions = [
    ...Object.keys(LIGHT_THEME_PRESETS).map((name) => ({ value: name, label: name })),
    ...(appearance.lightTheme.preset in LIGHT_THEME_PRESETS
      ? []
      : [{ value: 'Custom', label: 'Custom' }]),
  ];

  const darkPresetOptions = [
    ...Object.keys(DARK_THEME_PRESETS).map((name) => ({ value: name, label: name })),
    ...(appearance.darkTheme.preset in DARK_THEME_PRESETS
      ? []
      : [{ value: 'Custom', label: 'Custom' }]),
  ];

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

      <SettingsGroup
        title="Light Theme"
        footer={
          <div>
            <button
              type="button"
              className="mgs-subtle-link-btn"
              aria-expanded={codePreviewOpen}
              onClick={() => setCodePreviewOpen((prev) => !prev)}
            >
              <span>Code Preview</span>
              <ChevronRight
                size={13}
                style={{
                  transform: codePreviewOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                  transition: 'transform 140ms ease',
                }}
                aria-hidden="true"
              />
            </button>
            {codePreviewOpen && (
              <pre className="mgs-code-preview" data-testid="mgs-code-preview">
                <code>
                  {`async function startSession(agent: string) {\n  return { agent, accent: "${appearance.darkTheme.accent}", status: "ready" };\n}`}
                </code>
              </pre>
            )}
          </div>
        }
      >
        <SettingsRow
          title="Preset"
          htmlFor="mgs-light-preset"
          control={
            <SettingsSelect
              id="mgs-light-preset"
              ariaLabel="Light Theme Preset"
              value={appearance.lightTheme.preset}
              options={lightPresetOptions}
              onChange={(presetName) => {
                const preset = LIGHT_THEME_PRESETS[presetName];
                if (preset) {
                  setLightDrafts({});
                  updateLightPalette({ preset: presetName, ...preset });
                }
              }}
            />
          }
        />
        <SettingsRow
          title="Background"
          htmlFor="mgs-light-bg"
          control={
            <SettingsColorInput
              id="mgs-light-bg"
              ariaLabel="Light Theme Background"
              value={lightDrafts['background'] ?? appearance.lightTheme.background}
              onChange={(raw) => {
                setLightDrafts((prev) => ({ ...prev, background: raw }));
                if (/^#[0-9A-Fa-f]{6}$/.test(raw)) {
                  updateLightPalette({
                    preset: 'Custom',
                    background: normalizeHexColor(raw, appearance.lightTheme.background),
                  });
                }
              }}
            />
          }
        />
        <SettingsRow
          title="Foreground"
          htmlFor="mgs-light-fg"
          control={
            <SettingsColorInput
              id="mgs-light-fg"
              ariaLabel="Light Theme Foreground"
              value={lightDrafts['foreground'] ?? appearance.lightTheme.foreground}
              onChange={(raw) => {
                setLightDrafts((prev) => ({ ...prev, foreground: raw }));
                if (/^#[0-9A-Fa-f]{6}$/.test(raw)) {
                  updateLightPalette({
                    preset: 'Custom',
                    foreground: normalizeHexColor(raw, appearance.lightTheme.foreground),
                  });
                }
              }}
            />
          }
        />
        <SettingsRow
          title="Accent"
          htmlFor="mgs-light-accent"
          control={
            <SettingsColorInput
              id="mgs-light-accent"
              ariaLabel="Light Theme Accent"
              value={lightDrafts['accent'] ?? appearance.lightTheme.accent}
              onChange={(raw) => {
                setLightDrafts((prev) => ({ ...prev, accent: raw }));
                if (/^#[0-9A-Fa-f]{6}$/.test(raw)) {
                  updateLightPalette({
                    preset: 'Custom',
                    accent: normalizeHexColor(raw, appearance.lightTheme.accent),
                  });
                }
              }}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Dark Theme">
        <SettingsRow
          title="Preset"
          htmlFor="mgs-dark-preset"
          control={
            <SettingsSelect
              id="mgs-dark-preset"
              ariaLabel="Dark Theme Preset"
              value={appearance.darkTheme.preset}
              options={darkPresetOptions}
              onChange={(presetName) => {
                const preset = DARK_THEME_PRESETS[presetName];
                if (preset) {
                  setDarkDrafts({});
                  updateDarkPalette({ preset: presetName, ...preset });
                }
              }}
            />
          }
        />
        <SettingsRow
          title="Background"
          htmlFor="mgs-dark-bg"
          control={
            <SettingsColorInput
              id="mgs-dark-bg"
              ariaLabel="Dark Theme Background"
              value={darkDrafts['background'] ?? appearance.darkTheme.background}
              onChange={(raw) => {
                setDarkDrafts((prev) => ({ ...prev, background: raw }));
                if (/^#[0-9A-Fa-f]{6}$/.test(raw)) {
                  updateDarkPalette({
                    preset: 'Custom',
                    background: normalizeHexColor(raw, appearance.darkTheme.background),
                  });
                }
              }}
            />
          }
        />
        <SettingsRow
          title="Foreground"
          htmlFor="mgs-dark-fg"
          control={
            <SettingsColorInput
              id="mgs-dark-fg"
              ariaLabel="Dark Theme Foreground"
              value={darkDrafts['foreground'] ?? appearance.darkTheme.foreground}
              onChange={(raw) => {
                setDarkDrafts((prev) => ({ ...prev, foreground: raw }));
                if (/^#[0-9A-Fa-f]{6}$/.test(raw)) {
                  updateDarkPalette({
                    preset: 'Custom',
                    foreground: normalizeHexColor(raw, appearance.darkTheme.foreground),
                  });
                }
              }}
            />
          }
        />
        <SettingsRow
          title="Accent"
          htmlFor="mgs-dark-accent"
          control={
            <SettingsColorInput
              id="mgs-dark-accent"
              ariaLabel="Dark Theme Accent"
              value={darkDrafts['accent'] ?? appearance.darkTheme.accent}
              onChange={(raw) => {
                setDarkDrafts((prev) => ({ ...prev, accent: raw }));
                if (/^#[0-9A-Fa-f]{6}$/.test(raw)) {
                  updateDarkPalette({
                    preset: 'Custom',
                    accent: normalizeHexColor(raw, appearance.darkTheme.accent),
                  });
                }
              }}
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
