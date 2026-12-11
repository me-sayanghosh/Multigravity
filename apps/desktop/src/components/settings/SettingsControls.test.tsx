import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  SettingsActionButton,
  SettingsColorInput,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSelect,
  SettingsSlider,
  SettingsToggle,
} from './SettingsControls';

describe('SettingsControls', () => {
  it('renders section header, grouped card, toggle switch, segmented control, select, slider, and color swatch with proper ARIA attributes', () => {
    const html = renderToStaticMarkup(
      <div>
        <SettingsSectionHeader title="General" subtitle="Configure preferences." />
        <SettingsGroup title="Preferences">
          <SettingsRow
            title="Prevent sleep"
            description="Keep running when idle"
            control={<SettingsToggle checked={true} onChange={vi.fn()} ariaLabel="Prevent sleep" />}
          />
          <SettingsRow
            title="Queued messages"
            control={
              <SettingsSegmented
                value="queue"
                options={[
                  { value: 'queue', label: 'Queue' },
                  { value: 'send_immediately', label: 'Send Immediately' },
                ]}
                onChange={vi.fn()}
                ariaLabel="Queued messages"
              />
            }
          />
          <SettingsRow
            title="Permission preset"
            control={
              <SettingsSelect
                value="turbo"
                options={[
                  { value: 'default', label: 'Default' },
                  { value: 'turbo', label: 'Turbo' },
                ]}
                onChange={vi.fn()}
                ariaLabel="Permission preset"
              />
            }
          />
          <SettingsRow
            title="Volume"
            control={<SettingsSlider value={80} onChange={vi.fn()} ariaLabel="Volume" />}
          />
          <SettingsRow
            title="Accent"
            control={<SettingsColorInput value="#2F75C3" onChange={vi.fn()} ariaLabel="Accent" />}
          />
          <SettingsRow
            title="Tools"
            control={<SettingsActionButton label="Open" onClick={vi.fn()} />}
          />
        </SettingsGroup>
      </div>
    );

    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('Send Immediately');
    expect(html).toContain('80%');
    expect(html).toContain('#2F75C3');
    expect(html).toContain('mgs-pill-btn');
  });
});
