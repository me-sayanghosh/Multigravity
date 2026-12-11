import {
  DEFAULT_BROWSER_SETTINGS,
  type AppSettings,
  type BrowserSettings,
} from '@multigravity/shared';
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsControls';

export interface BrowserSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export function BrowserSection({ settings, onUpdateSettings }: BrowserSectionProps) {
  const browser: BrowserSettings = settings.browser ?? DEFAULT_BROWSER_SETTINGS;

  const updateBrowser = (patch: Partial<BrowserSettings>) => {
    void onUpdateSettings({
      browser: {
        ...browser,
        ...patch,
      },
    });
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-browser">
      <SettingsSectionHeader
        title="Browser"
        subtitle="Configure how links, sign-in redirects, and web previews open."
      />

      <SettingsGroup title="Navigation & Authentication">
        <SettingsRow
          title="Open links using"
          description="Choose whether external URLs open in your system browser or an embedded view."
          control={
            <SettingsSegmented
              value={browser.defaultBrowser}
              ariaLabel="Open links using"
              options={[
                { value: 'system', label: 'System Browser' },
                { value: 'builtin', label: 'Embedded View' },
              ]}
              onChange={(val) => updateBrowser({ defaultBrowser: val as 'system' | 'builtin' })}
            />
          }
        />

        <SettingsRow
          title="Restore focus after Google OAuth"
          description="Automatically bring MultiGravity back to the foreground once sign-in finishes."
          control={
            <SettingsToggle
              checked={browser.restoreFocusOnOAuth}
              ariaLabel="Restore focus after Google OAuth"
              onChange={(restoreFocusOnOAuth) => updateBrowser({ restoreFocusOnOAuth })}
            />
          }
        />

        <SettingsRow
          title="Confirm before opening external links"
          description="Show a confirmation prompt when an agent or message opens a URL outside the app."
          control={
            <SettingsToggle
              checked={browser.confirmExternalLinks}
              ariaLabel="Confirm before opening external links"
              onChange={(confirmExternalLinks) => updateBrowser({ confirmExternalLinks })}
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
