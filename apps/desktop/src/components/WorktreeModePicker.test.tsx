import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorktreeModePicker } from './WorktreeModePicker';

describe('WorktreeModePicker', () => {
  it('renders Local and New Worktree modes and branch name', () => {
    const html = renderToStaticMarkup(
      <WorktreeModePicker mode="worktree" branchName="main" defaultOpen onChangeMode={() => {}} />
    );

    expect(html).toContain('aria-label="Execution target: New Worktree"');
    expect(html).toContain('role="menu"');
    expect(html).toContain('Local');
    expect(html).toContain('New Worktree');
    expect(html).toContain('main');
  });

  it('disables trigger when locked in an active conversation', () => {
    const html = renderToStaticMarkup(
      <WorktreeModePicker mode="local" branchName="feat/ui" locked onChangeMode={() => {}} />
    );

    expect(html).toContain('aria-label="Execution target: Local"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('feat/ui');
  });
});
