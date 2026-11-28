import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ProfileDirectoryManager, redactSecrets } from './profile-manager.js';

describe('ProfileDirectoryManager and secret redaction', () => {
  it('creates isolated 0700 profile folders and blocks path traversal', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-profiles-'));
    try {
      const mgr = new ProfileDirectoryManager(base);
      const p1 = mgr.ensureProfileDirectory('acc-1');
      const p2 = mgr.ensureProfileDirectory('acc-2');

      expect(p1).not.toBe(p2);
      expect(fs.existsSync(p1)).toBe(true);
      expect(mgr.listProfileIds().sort()).toEqual(['acc-1', 'acc-2']);

      if (process.platform !== 'win32') {
        const mode = fs.statSync(p1).mode & 0o777;
        expect(mode).toBe(0o700);
      }

      expect(() => mgr.resolveProfilePath('../escape')).toThrow();
      expect(() => mgr.resolveProfilePath('acc/nested')).toThrow();

      mgr.removeProfileDirectory('acc-1');
      expect(fs.existsSync(p1)).toBe(false);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('redacts OAuth codes, bearer tokens, Google API keys, and query secrets', () => {
    const sample =
      'Auth failed with Bearer secretToken123 and ya29.a0AfH6SMabc123 and AIzaSyDummyKey1234567890123 and https://example.com/cb?code=4/0AUn6Hd9ka7F6OAufukC531secret&state=xyz GEMINI_API_KEY=mysecretkey';
    const clean = redactSecrets(sample);

    expect(clean).not.toContain('secretToken123');
    expect(clean).not.toContain('ya29.a0AfH6SMabc123');
    expect(clean).not.toContain('AIzaSyDummyKey1234567890123');
    expect(clean).not.toContain('4/0AUn6Hd9ka7F6OAufukC531secret');
    expect(clean).not.toContain('xyz');
    expect(clean).not.toContain('mysecretkey');
    expect(clean).toContain('[REDACTED]');
  });
});
