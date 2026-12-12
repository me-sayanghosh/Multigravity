import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AutomationsScreen, formatNextRun, formatRanAgo } from './AutomationsScreen';

const noop = async () => ({}) as never;

describe('AutomationsScreen', () => {
  it('renders the Antigravity-style header actions and the loading state', () => {
    const html = renderToStaticMarkup(
      <AutomationsScreen
        accounts={[{ id: 'a', label: 'Work' }]}
        folders={[]}
        loadAutomations={async () => []}
        onCreate={noop}
        onSetEnabled={noop}
        onDelete={async () => {}}
        onRunNow={async () => ({ taskId: 't' })}
        pollMs={0}
      />
    );
    expect(html).toContain('Automations');
    expect(html).toContain('Create with Prompt');
    expect(html).toContain('>New<');
    expect(html).toContain('Loading automations');
  });

  it('words the last run naturally', () => {
    expect(formatRanAgo(Date.now())).toBe('just now');
    expect(formatRanAgo(Date.now() - 3 * 3_600_000)).toMatch(/ago$/);
  });

  it('describes the next run in plain words', () => {
    const now = new Date(2026, 2, 10, 8, 0).getTime();
    expect(formatNextRun(null, now)).toBe('Paused');
    expect(formatNextRun(now + 30_000, now)).toBe('Next run: any moment');
    expect(formatNextRun(now + 25 * 60_000, now)).toBe('Next run in 25m');
    expect(formatNextRun(now + 3 * 3_600_000, now)).toBe('Next run in 3h');
    expect(formatNextRun(now + 3 * 86_400_000, now)).toMatch(/^Next run /);
  });
});
