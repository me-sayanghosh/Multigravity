import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isAllowedElectronNavigation, resolveRendererHtmlPath } from './window-policy.js';

describe('Electron window-policy', () => {
  it('resolves local bundled dist/index.html path', () => {
    const htmlPath = resolveRendererHtmlPath('/app/apps/desktop/dist-electron');
    expect(htmlPath).toBe(path.resolve('/app/apps/desktop/dist/index.html'));
  });

  it('allows only local file:// bundle URL and blocks localhost/browser URLs', () => {
    const htmlPath = resolveRendererHtmlPath('/app/apps/desktop/dist-electron');
    const fileUrl = pathToFileURL(htmlPath).href;

    expect(isAllowedElectronNavigation(fileUrl, htmlPath)).toBe(true);
    expect(isAllowedElectronNavigation(`${fileUrl}#section`, htmlPath)).toBe(true);

    expect(isAllowedElectronNavigation('http://localhost:5173/', htmlPath)).toBe(false);
    expect(isAllowedElectronNavigation('http://127.0.0.1:5173/', htmlPath)).toBe(false);
    expect(isAllowedElectronNavigation('https://antigravity.google/', htmlPath)).toBe(false);
    expect(isAllowedElectronNavigation('file:///etc/passwd', htmlPath)).toBe(false);
    expect(isAllowedElectronNavigation('javascript:alert(1)', htmlPath)).toBe(false);
  });
});
