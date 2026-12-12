import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertSafePluginArg, parseAgyPluginList } from '../engine/agy-adapter.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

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
