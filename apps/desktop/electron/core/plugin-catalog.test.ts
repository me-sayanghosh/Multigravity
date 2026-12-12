import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertAllowedArchiveUrl,
  categorize,
  parseMarketplaceFile,
  PluginCatalog,
} from './plugin-catalog';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

function makeCatalog(zip: Buffer, hash = sha(zip)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-cat-'));
  fs.mkdirSync(path.join(dir, 'official'));
  fs.writeFileSync(
    path.join(dir, 'official', 'marketplace.json'),
    JSON.stringify({
      name: 'official',
      plugins: [
        {
          name: 'chemistry',
          displayName: 'Chemistry',
          version: '1.0.3',
          description: 'Molecules',
          keywords: ['science'],
          author: { name: 'Google' },
          source: { type: 'archive', url: 'https://www.gstatic.com/x/chemistry.zip', sha256: hash },
        },
        {
          name: '../evil',
          source: { type: 'archive', url: 'https://www.gstatic.com/x.zip', sha256: hash },
        },
        { name: 'nosource' },
      ],
    })
  );
  return dir;
}

describe('plugin catalog', () => {
  it('parses entries, skipping unsafe names and malformed json', () => {
    expect(parseMarketplaceFile('{nope', 'x')).toEqual([]);
    const recs = parseMarketplaceFile(
      JSON.stringify({
        name: 'm',
        plugins: [{ name: 'ok', displayName: 'OK' }, { name: '../bad' }, {}],
      }),
      'fallback'
    );
    expect(recs.map((r) => r.plugin.id)).toEqual(['m/ok']);
    expect(recs[0]?.archive).toBeNull();
  });

  it('groups plugins into sections', () => {
    expect(categorize('official', 'gdrive', [])).toBe('Google Workspace');
    expect(categorize('official', 'chemistry', ['science'])).toBe('Science & Research');
    expect(categorize('antigravity-plugins-partners', 'harvey', ['legal'])).toBe('Partners');
    expect(categorize('official', 'firebase', [])).toBe('Build with Google');
  });

  it('only downloads over https from the allowed host', () => {
    expect(() => assertAllowedArchiveUrl('http://www.gstatic.com/a.zip')).toThrow(/Refusing/);
    expect(() => assertAllowedArchiveUrl('https://evil.example.com/a.zip')).toThrow(/Refusing/);
    expect(assertAllowedArchiveUrl('https://www.gstatic.com/a.zip').hostname).toBe(
      'www.gstatic.com'
    );
  });

  it('lists the catalog and rejects archives whose hash does not match', async () => {
    const zip = Buffer.from('not-really-a-zip');
    const dir = makeCatalog(zip, 'a'.repeat(64));
    const catalog = new PluginCatalog(
      () => [dir],
      async () => zip
    );
    expect(catalog.list().map((p) => p.id)).toEqual(['official/chemistry', 'official/nosource']);
    await expect(catalog.fetchToTemp('official/chemistry')).rejects.toThrow(/integrity/);
    await expect(catalog.fetchToTemp('official/nosource')).rejects.toThrow(/no downloadable/);
    await expect(catalog.fetchToTemp('official/missing')).rejects.toThrow(/not in the marketplace/);
  });

  it('returns an empty catalog when no marketplace cache exists', () => {
    expect(new PluginCatalog(() => ['/nonexistent-dir-xyz']).list()).toEqual([]);
  });
});
