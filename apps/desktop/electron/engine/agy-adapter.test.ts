import { describe, expect, it } from 'vitest';
import {
  AgyCliAdapter,
  buildIsolatedProfileEnv,
  classifyAgyError,
  getCandidateAgyPaths,
  isEngineVersionCompatible,
  loadEnginePinConfig,
  locateAgyBinary,
  PINNED_ENGINE_VERSION,
} from './agy-adapter.js';

describe('AgyCliAdapter discovery and version pinning', () => {
  it('validates semver compatibility against pinned version', () => {
    expect(isEngineVersionCompatible('1.5.19', PINNED_ENGINE_VERSION)).toBe(true);
    expect(isEngineVersionCompatible('1.6.0', PINNED_ENGINE_VERSION)).toBe(true);
    expect(isEngineVersionCompatible('1.5.18', PINNED_ENGINE_VERSION)).toBe(false);
    expect(isEngineVersionCompatible('2.0.0', PINNED_ENGINE_VERSION)).toBe(false);
  });

  it('builds cross-platform candidate binary paths and picks first existing', () => {
    const macPaths = getCandidateAgyPaths('darwin', '/Users/test', { PATH: '/usr/bin' });
    expect(macPaths[0]).toBe('/Users/test/.local/bin/agy');
    expect(macPaths).toContain('/Users/test/.npm-global/bin/agy');
    expect(macPaths).toContain('/opt/homebrew/bin/agy');
    expect(macPaths).toContain('/usr/local/bin/agy');
    expect(macPaths).toContain('/opt/local/bin/agy');

    const adapter = new AgyCliAdapter('/nonexistent/custom/agy');
    expect(() => adapter.resolveBinaryOrThrow()).toThrow();
    adapter.setCustomBinaryPath(null);
    // Custom binary override takes precedence over PATH discovery when set
    adapter.setCustomBinaryPath(process.execPath);
    expect(adapter.resolveBinaryOrThrow()).toBe(process.execPath);

    const winPaths = getCandidateAgyPaths('win32', 'C:\\Users\\test', {
      LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
      PATH: '',
    });
    expect(winPaths[0]).toContain('agy.exe');

    expect(locateAgyBinary(['/missing/agy', '/found/agy'], (p) => p === '/found/agy')).toBe(
      '/found/agy'
    );
    expect(locateAgyBinary(['/missing/agy'], () => false)).toBeNull();
  });

  it('reports installed: false and throws EngineMissingError when binary is missing', async () => {
    const adapter = new AgyCliAdapter('/nonexistent/path/to/agy');
    const health = await adapter.checkHealth();
    expect(health.installed).toBe(false);
    expect(health.compatible).toBe(false);
    expect(() => adapter.resolveBinaryOrThrow()).toThrow(/not found/i);
  });

  it('isolates HOME and XDG paths per account profile and classifies errors', () => {
    const env = buildIsolatedProfileEnv('/var/mg/profiles/acc-1', { PATH: '/bin' });
    expect(env['HOME']).toBe('/var/mg/profiles/acc-1');
    expect(env['XDG_CONFIG_HOME']).toBe('/var/mg/profiles/acc-1/.config');

    expect(classifyAgyError(-32000, 'Authentication required')).toBe('auth_required');
    expect(classifyAgyError(429, 'RESOURCE_EXHAUSTED: Quota exceeded')).toBe('quota_hit');
    expect(classifyAgyError(-32603, 'Unknown internal failure')).toBe('error');

    const pin = loadEnginePinConfig();
    expect(pin.pinnedVersion).toBe(PINNED_ENGINE_VERSION);
    expect(pin.supportedRange).toContain('>=1.5.19');
  });
});
