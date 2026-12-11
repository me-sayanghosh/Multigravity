import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_SETTINGS } from '@multigravity/shared';
import { AppearanceSection } from './AppearanceSection';
import { NotificationsSection } from './NotificationsSection';

describe('AppearanceSection & NotificationsSection', () => {
  it('renders Appearance chat steps, theme, contrast, font, light/dark palettes, and code preview', () => {
    const html = renderToStaticMarkup(
      <AppearanceSection settings={DEFAULT_APP_SETTINGS} onUpdateSettings={vi.fn()} />
    );

    expect(html).toContain('Conversation steps');
    expect(html).toContain('Verbose');
    expect(html).toContain('Contrast');
    expect(html).toContain('Google Sans');
    expect(html).toContain('14px');
    expect(html).toContain('Seasonal touches');
    expect(html).toContain('Light Theme');
    expect(html).toContain('Default Light');
    expect(html).toContain('#FFFFFF');
    expect(html).toContain('#0A0A0C');
    expect(html).toContain('#2F75C3');
    expect(html).toContain('Code Preview');
    expect(html).toContain('Dark Theme');
    expect(html).toContain('Default Dark');
    expect(html).toContain('#070708');
  });

  it('renders Notifications general toggle, sound toggle, and sound volume slider', () => {
    const html = renderToStaticMarkup(
      <NotificationsSection
        settings={{
          ...DEFAULT_APP_SETTINGS,
          notificationsEnabled: true,
          notificationSoundEnabled: true,
          notificationVolume: 85,
        }}
        onUpdateSettings={vi.fn()}
      />
    );

    expect(html).toContain('Enable notifications for agent');
    expect(html).toContain('Enable sounds for agent');
    expect(html).toContain('Set the volume of agent sounds.');
    expect(html).toContain('85%');
  });
});
