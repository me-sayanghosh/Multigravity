import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertSafePluginArg, parseAgyPluginList } from '../engine/agy-adapter.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { PluginCatalog } from './plugin-catalog.js';

describe('agy plugin output parsing', () => {
  it('parses the JSON list and ignores noise', () => {
    const out = `warming up...\n[{"name":"chemistry","enabled":true,"version":"1.0.3","source":"official","skills":["a","b"]},{"name":"x","enabled":false},{"nope":1}]`;
    expect(parseAgyPluginList(out)).toEqual([
      {
        name: 'chemistry',
        enabled: true,
        version: '1.0.3',
        source: 'official',
        skills: ['a', 'b'],
      },
      { name: 'x', enabled: false, version: null, source: null, skills: [] },
    ]);
    expect(parseAgyPluginList('No plugins installed.')).toEqual([]);
    expect(parseAgyPluginList('[broken')).toEqual([]);
  });

  it('refuses flag-like or empty plugin arguments', () => {
    expect(assertSafePluginArg(' chemistry@official ')).toBe('chemistry@official');
    expect(() => assertSafePluginArg('--help')).toThrow();
    expect(() => assertSafePluginArg('   ')).toThrow();
  });
});

describe('Plugins apply to every account', () => {
  it('installs, disables and uninstalls across all accounts and reports per-account failures', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-plugins-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      await core.addAccount('Alpha');
      await core.addAccount('Beta');

      const ok = await core.installPlugin('chemistry@official');
      expect(ok.succeeded).toBe(2);
      expect(ok.failures).toEqual([]);
      let list = await core.listPlugins();
      expect(list).toHaveLength(1);
      expect(list[0]?.installedOn.sort()).toEqual(['Alpha', 'Beta']);

      const bad = await core.installPlugin('bad@nowhere');
      expect(bad.succeeded).toBe(0);
      expect(bad.failures.map((f) => f.accountLabel).sort()).toEqual(['Alpha', 'Beta']);
      expect(bad.failures[0]?.error).toMatch(/unknown marketplace/);

      await core.setPluginEnabled('chemistry', false);
      list = await core.listPlugins();
      expect(list[0]?.enabled).toBe(false);
      expect(list[0]?.disabledOn.sort()).toEqual(['Alpha', 'Beta']);

      await core.uninstallPlugin('chemistry');
      expect(await core.listPlugins()).toEqual([]);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe('Marketplace install with a stale catalog hash', () => {
  function staleCatalog(dir: string) {
    const root = path.join(dir, 'catalogs');
    fs.mkdirSync(path.join(root, 'official'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'official', 'marketplace.json'),
      JSON.stringify({
        name: 'official',
        plugins: [
          {
            name: 'gmail',
            displayName: 'Gmail',
            source: {
              type: 'archive',
              url: 'https://www.gstatic.com/antigravity/plugins/gmail/gmail.zip',
              sha256: 'a'.repeat(64),
            },
          },
        ],
      })
    );
    // The package on the server has changed since the catalog was cached.
    return new PluginCatalog(
      () => [root],
      async () => Buffer.from('newer package bytes')
    );
  }

  it('falls back to agy installing the plugin by name instead of failing', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-stale-'));
    const core = new AppCore({
      dataDir,
      adapter: new MockEngineAdapter(),
      pluginCatalog: staleCatalog(dataDir),
    });
    try {
      await core.addAccount('Alpha');
      const result = await core.installMarketplacePlugin('official/gmail');
      expect(result).toMatchObject({ succeeded: 1, failures: [] });
      expect((await core.listPlugins()).map((p) => p.name)).toEqual(['gmail']);
    } finally {
      await core.shutdown();
    }
  });

  it('explains how to recover when agy cannot install it either', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-stale2-'));
    const adapter = new MockEngineAdapter();
    adapter.installPlugin = async () => {
      throw new Error('unknown marketplace: official');
    };
    const core = new AppCore({ dataDir, adapter, pluginCatalog: staleCatalog(dataDir) });
    try {
      await core.addAccount('Alpha');
      const result = await core.installMarketplacePlugin('official/gmail');
      expect(result.succeeded).toBe(0);
      expect(result.failures[0]?.error).toMatch(/out of date.*Open Antigravity/);
      expect(result.failures[0]?.error).toMatch(/unknown marketplace/);
    } finally {
      await core.shutdown();
    }
  });
});
