import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Resolves the bundled local HTML entry loaded by Electron BrowserWindow.
 * Multi-Gravity always loads local `file://` assets rather than a localhost HTTP server.
 */
export function resolveRendererHtmlPath(mainDir: string): string {
  return path.resolve(mainDir, '../dist/index.html');
}

/**
 * Allows in-window navigation strictly to the local bundled renderer file.
 * Blocks localhost HTTP servers, external websites, and popup URLs inside BrowserWindow.
 */
export function isAllowedElectronNavigation(
  targetUrl: string,
  rendererHtmlPath: string
): boolean {
  if (!targetUrl) return false;
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'file:') {
      return false;
    }
    const expectedUrl = pathToFileURL(path.resolve(rendererHtmlPath));
    const normalizedTarget = `${parsed.origin}${parsed.pathname}`.toLowerCase();
    const normalizedExpected = `${expectedUrl.origin}${expectedUrl.pathname}`.toLowerCase();
    return normalizedTarget === normalizedExpected;
  } catch {
    return false;
  }
}
