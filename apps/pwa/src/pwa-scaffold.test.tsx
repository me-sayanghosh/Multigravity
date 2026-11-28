import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('PWA Scaffold, Manifest, and Service Worker (Step 096)', () => {
  const pwaDir = path.resolve(process.cwd(), 'apps/pwa');

  it('validates manifest.webmanifest schema and mobile viewport html', () => {
    const manifestPath = path.join(pwaDir, 'public/manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.name).toBe('Multi-Gravity Remote');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.icons.length).toBeGreaterThan(0);

    const html = fs.readFileSync(path.join(pwaDir, 'index.html'), 'utf8');
    expect(html).toContain('manifest.webmanifest');
    expect(html).toContain('viewport-fit=cover');
  });

  it('registers valid Service Worker lifecycle & push handlers and renders PWA root', () => {
    const swCode = fs.readFileSync(path.join(pwaDir, 'public/sw.js'), 'utf8');
    const listeners = new Set<string>();
    const sandbox = {
      self: {
        location: { origin: 'https://remote.multigravity.app' },
        addEventListener: (name: string) => listeners.add(name),
      },
      URL,
      caches: {},
      clients: {},
    };
    vm.runInNewContext(swCode, sandbox);
    expect([...listeners]).toEqual(
      expect.arrayContaining(['install', 'activate', 'fetch', 'push', 'notificationclick'])
    );
    expect(swCode).toContain('mg:notification-focus');

    const ssr = renderToStaticMarkup(<App />);
    expect(ssr).toContain('Multi-Gravity Remote');
    expect(ssr).toContain('E2EE');
  });
});
