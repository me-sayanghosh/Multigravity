import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_SETTINGS, type Account, type ModelDescriptor } from '@multigravity/shared';
import { formatShortcutFromEvent } from '../../lib/shortcuts';
import { BrowserSection } from './BrowserSection';
import { ModelsSection } from './ModelsSection';
import { ShortcutsSection } from './ShortcutsSection';

describe('ShortcutsSection, ModelsSection & BrowserSection', () => {
  it('renders Shortcuts categories, search bar, custom overrides, and formatShortcutFromEvent', () => {
    expect(formatShortcutFromEvent({ key: 'k', metaKey: true })).toBe('⌘ + K');
    expect(formatShortcutFromEvent({ key: 'ArrowUp', altKey: true, shiftKey: true })).toBe(
      '⌥ + ⇧ + ↑'
    );

    const html = renderToStaticMarkup(
      <ShortcutsSection
        settings={{
          ...DEFAULT_APP_SETTINGS,
          shortcuts: { new_conversation: ['⌘ + Shift + N'] },
        }}
        onUpdateSettings={vi.fn()}
      />
    );

    expect(html).toContain('Search shortcuts...');
    expect(html).toContain('Open Conversation Picker');
    expect(html).toContain('⌘ + K');
    expect(html).toContain('Automations');
    expect(html).toContain('Reset Defaults');
  });

  it('renders ModelsSection catalog per account and BrowserSection controls', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Sayan Ghosh',
      profileFolder: '/tmp/p1',
      status: 'idle',
      createdAt: 1,
      updatedAt: 1,
    };
    const model: ModelDescriptor = {
      baseId: 'gemini-4-hydrogen',
      displayName: 'Gemini 4 Hydrogen',
      adjustable: true,
      supportedEfforts: ['low', 'medium', 'high'],
      defaultNewTaskEffort: 'medium',
      available: true,
      variantIds: {},
    };

    const modelsHtml = renderToStaticMarkup(
      <ModelsSection
        accounts={[account]}
        activeAccount={account}
        modelsByAccount={{ 'acc-1': [model] }}
        onRefreshModels={vi.fn()}
      />
    );
    expect(modelsHtml).toContain('Sayan Ghosh');
    expect(modelsHtml).toContain('Gemini 4 Hydrogen');
    expect(modelsHtml).toContain('Refresh Models');

    const browserHtml = renderToStaticMarkup(
      <BrowserSection settings={DEFAULT_APP_SETTINGS} onUpdateSettings={vi.fn()} />
    );
    expect(browserHtml).toContain('Restore focus after Google OAuth');
    expect(browserHtml).toContain('Confirm before opening external links');
  });
});
