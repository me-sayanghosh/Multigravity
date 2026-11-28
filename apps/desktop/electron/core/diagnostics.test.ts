import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { writeDiagnosticBundleFile } from './diagnostics.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Redacted Diagnostic Bundle Exporter (Step 075)', () => {
  it('exports versions, engine health, DB table counts, and redacted logs with zero secrets or user code', async () => {
    const dataDir = makeTempDir('mg-diag-');
    const core = new AppCore({
      dataDir,
      appVersion: '1.0.0-test',
      adapter: new MockEngineAdapter(),
    });

    try {
      const acc = await core.addAccount('Secret Label Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Confidential Source Prompt',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });
      await core.sendPrompt(task.id, 'Super secret code snippet');
      core.logger.warn(
        'auth',
        'Auth debug Bearer ya29.SuperSecretToken12345 https://antigravity.google/oauth-callback?code=4/0ASecretOAuthCode999&state=xyz'
      );

      const bundle = await core.generateDiagnosticBundle();
      const outFile = writeDiagnosticBundleFile(path.join(dataDir, 'diag.json'), bundle);
      const rawJson = fs.readFileSync(outFile, 'utf8');

      expect(bundle.appVersion).toBe('1.0.0-test');
      expect(bundle.engineHealth.version).toBe('1.5.19');
      expect(bundle.dbStats.accounts).toBe(1);
      expect(bundle.dbStats.tasks).toBe(1);
      expect(bundle.dbStats.messages).toBeGreaterThanOrEqual(2);

      // Zero secrets and zero user prompt/title/code leaks in exported diagnostic bundle
      expect(rawJson).not.toContain('ya29.SuperSecretToken12345');
      expect(rawJson).not.toContain('4/0ASecretOAuthCode999');
      expect(rawJson).not.toContain('Confidential Source Prompt');
      expect(rawJson).not.toContain('Super secret code snippet');
      expect(rawJson).toContain('[REDACTED]');
    } finally {
      await core.shutdown();
    }
  });
});
