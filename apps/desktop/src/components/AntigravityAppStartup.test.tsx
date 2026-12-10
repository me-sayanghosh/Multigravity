import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AntigravityAppStartup } from './AntigravityAppStartup';

describe('AntigravityAppStartup', () => {
  it('renders centered Antigravity desktop composer, new-project picker, and New Worktree drawer', () => {
    const html = renderToStaticMarkup(<AntigravityAppStartup onAddAccount={() => {}} />);

    expect(html).toContain('data-testid="antigravity-app-startup"');
    expect(html).toContain('mg-task-view--centered');
    expect(html).toContain('new-project');
    expect(html).toContain('Add Google AI Pro Account');
    expect(html).toContain('Ask anything, @ to mention, / for actions');
    expect(html).toContain('New Worktree');
    expect(html).toContain('main');
  });
});
