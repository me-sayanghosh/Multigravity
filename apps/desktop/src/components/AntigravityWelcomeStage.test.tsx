import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Account } from '@multigravity/shared';
import { AntigravityWelcomeStage } from './AntigravityWelcomeStage';

describe('AntigravityWelcomeStage', () => {
  it('renders new-project selector and zero-account sign-in pill when no account is connected', () => {
    const html = renderToStaticMarkup(
      <AntigravityWelcomeStage account={null} draftFolders={[]} onAddAccount={() => {}} />
    );

    expect(html).toContain('new-project');
    expect(html).toContain('Add Google AI Pro Account');
  });

  it('greets the account by name, shows the folder and has no account pill', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Work Pro',
      profileFolder: '/tmp/work',
      status: 'idle',
      createdAt: 1,
      updatedAt: 1,
    };
    const html = renderToStaticMarkup(
      <AntigravityWelcomeStage
        account={account}
        draftFolders={[
          { folderPath: '/Users/dev/antigravity', mode: 'editable', ignorePatterns: [] },
        ]}
      />
    );

    expect(html).toContain('antigravity');
    expect(html).toContain('Welcome back, Work Pro');
    expect(html).not.toContain('aria-label="Account: Work Pro"');
    expect(html).not.toContain('mg-ag-account-pill');
    expect(html).not.toContain('Add Google AI Pro Account');
  });
});
