import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { describePluginResult, PluginsScreen } from './PluginsScreen';

describe('PluginsScreen', () => {
  it('renders the install form and the all-accounts promise', () => {
    const html = renderToStaticMarkup(
      <PluginsScreen
        accountLabels={['A', 'B']}
        loadPlugins={async () => []}
        onInstall={async () => ({ succeeded: 2, failures: [] })}
        onSetEnabled={async () => ({ succeeded: 2, failures: [] })}
        onUninstall={async () => ({ succeeded: 2, failures: [] })}
      />
    );
    expect(html).toContain('aria-label="Plugins"');
    expect(html).toContain('apply to all');
    expect(html).toContain('aria-label="Plugin name or folder"');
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
});
