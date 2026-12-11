import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MAX_ACCOUNTS, type Account } from '@multigravity/shared';
import { AccountsSettings } from './AccountsSettings';

describe('AccountsSettings', () => {
  it('shows guided agy install wizard when CLI is missing', () => {
    const html = renderToStaticMarkup(
      <AccountsSettings
        accounts={[]}
        engineHealth={{
          installed: false,
          binaryPath: null,
          version: null,
          pinnedVersion: '1.5.19',
          compatible: false,
        }}
        onAddAccount={async () => {}}
        onRenameAccount={async () => {}}
        onReauthAccount={async () => {}}
        onRemoveAccount={async () => {}}
      />
    );

    expect(html).toContain('Antigravity CLI');
    expect(html).toContain('https://antigravity.google/cli/install.sh');
  });

  it('renders account cards and disables adding when 6 accounts are reached', () => {
    const accounts: Account[] = Array.from({ length: MAX_ACCOUNTS }, (_, i) => ({
      id: `acc-${i + 1}`,
      label: `Account ${i + 1}`,
      profileFolder: `/tmp/p-${i + 1}`,
      status: 'idle',
      authMethod: i === 1 ? 'oauth-business' : 'oauth-personal',
      createdAt: i + 1,
      updatedAt: i + 1,
    }));

    const html = renderToStaticMarkup(
      <AccountsSettings
        accounts={accounts}
        engineHealth={{
          installed: true,
          binaryPath: '/usr/local/bin/agy',
          version: '1.5.19',
          pinnedVersion: '1.5.19',
          compatible: true,
        }}
        onAddAccount={async () => {}}
        onRenameAccount={async () => {}}
        onReauthAccount={async () => {}}
        onRemoveAccount={async () => {}}
      />
    );

    expect(html).toContain('Accounts (6/6)');
    expect(html).toContain('Limit of 6 accounts reached');
    expect(html).toContain('Account sign-in type');
    expect(html).toContain('Business');
    expect(html).toContain('Re-authenticate');
    expect(html).toContain('Rename');
    expect(html).toContain('Remove');
  });

  it('renders application update controls for downloading and restart-to-update states', () => {
    const html = renderToStaticMarkup(
      <AccountsSettings
        accounts={[]}
        engineHealth={null}
        updateState={{
          status: 'downloaded',
          currentVersion: '0.1.0',
          availableVersion: '0.2.0',
          progressPercent: 100,
        }}
        onCheckForUpdates={async () => {}}
        onDownloadUpdate={async () => {}}
        onInstallUpdate={async () => {}}
        onAddAccount={async () => {}}
        onRenameAccount={async () => {}}
        onReauthAccount={async () => {}}
        onRemoveAccount={async () => {}}
      />
    );

    expect(html).toContain('Application Updates');
    expect(html).toContain('Check for updates');
    expect(html).toContain('Restart to update');
    expect(html).toContain('0.2.0');
  });

  it('renders custom agy binary path override controls when settings handler is provided', () => {
    const html = renderToStaticMarkup(
      <AccountsSettings
        accounts={[]}
        engineHealth={null}
        settings={{ keepAwake: false, customAgyPath: '/opt/custom/agy', trustedFolders: [] }}
        onUpdateSettings={async () => {}}
        onAddAccount={async () => {}}
        onRenameAccount={async () => {}}
        onReauthAccount={async () => {}}
        onRemoveAccount={async () => {}}
      />
    );

    expect(html).toContain('binary path override');
    expect(html).toContain('/opt/custom/agy');
    expect(html).toContain('Save Path');
    expect(html).toContain('Clear');
  });
});
