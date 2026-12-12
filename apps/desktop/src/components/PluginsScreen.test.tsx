import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MarketplacePlugin } from '@multigravity/shared';
import { describePluginResult, groupCatalog, PluginsScreen } from './PluginsScreen';

describe('PluginsScreen', () => {
  it('renders the install form and the all-accounts promise', () => {
    const html = renderToStaticMarkup(
      <PluginsScreen
        accountLabels={['A', 'B']}
        loadPlugins={async () => []}
        loadCatalog={async () => []}
        onInstallCatalog={async () => ({ succeeded: 2, failures: [] })}
        onInstall={async () => ({ succeeded: 2, failures: [] })}
        onSetEnabled={async () => ({ succeeded: 2, failures: [] })}
        onUninstall={async () => ({ succeeded: 2, failures: [] })}
      />
    );
    expect(html).toContain('aria-label="Plugins"');
    expect(html).toContain('Marketplace');
    expect(html).toContain('Search customizations');
  });

  it('summarizes partial and total failures per account', () => {
    expect(describePluginResult('Installed', { succeeded: 2, failures: [] })).toEqual({
      kind: 'ok',
      text: 'Installed on 2 accounts.',
    });
    const partial = describePluginResult('Installed', {
      succeeded: 1,
      failures: [{ accountId: 'x', accountLabel: 'Beta', error: 'unknown marketplace: foo\nmore' }],
    });
    expect(partial.kind).toBe('error');
    expect(partial.text).toContain('Beta: unknown marketplace: foo');
    expect(partial.text).not.toContain('more');
  });

  it('orders marketplace sections', () => {
    const mk = (id: string, category: string) => ({ id, category }) as unknown as MarketplacePlugin;
    const groups = groupCatalog([
      mk('a', 'Partners'),
      mk('b', 'Google Workspace'),
      mk('c', 'Zeta'),
    ]);
    expect(groups.map(([name]) => name)).toEqual(['Google Workspace', 'Partners', 'Zeta']);
  });
});
