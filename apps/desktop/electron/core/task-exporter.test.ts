import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { buildTaskExportBundle } from './task-exporter.js';

describe('Task History Exporter JSON & Markdown with Secret Redaction (Step 112)', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('exports JSON and Markdown including optional usage/diff while redacting API keys and tokens', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-export-'));
    dirs.push(tmp);
    const core = new AppCore({ dataDir: tmp, adapter: new MockEngineAdapter() });

    try {
      const account = await core.addAccount('Export Pro');
      const task = await core.createTask({
        accountId: account.id,
        title: 'Debug Bearer ya29.secret-oauth-token issue',
        model: 'gemini-4-hydrogen',
        effort: 'high',
        folders: [],
      });

      await core.sendPrompt(task.id, 'Use sk-proj-supersecretkey1234567890 to test');
      core.changeSets.upsertForTask({
        taskId: task.id,
        files: [{ path: 'config.ts', status: 'modified', additions: 1, deletions: 0 }],
        diff: '+const apiKey = "AIzaSySecretGoogleApiKey123456789";',
      });

      const md = buildTaskExportBundle(core, task.id, {
        format: 'markdown',
        includeDiff: true,
        includeUsage: true,
      });
      expect(md.suggestedFilename.endsWith('.md')).toBe(true);
      expect(md.content).toContain('# Debug');
      expect(md.content).toContain('## Conversation History');
      expect(md.content).toContain('## Usage Summary');
      expect(md.content).toContain('## Diff Summary');
      expect(md.content).toContain('**Permissions:** default');
      expect(md.content).not.toContain('ya29.secret-oauth-token');
      expect(md.content).not.toContain('sk-proj-supersecretkey1234567890');
      expect(md.content).not.toContain('AIzaSySecretGoogleApiKey123456789');

      const jsonNoExtras = buildTaskExportBundle(core, task.id, {
        format: 'json',
        includeDiff: false,
        includeUsage: false,
      });
      expect(jsonNoExtras.suggestedFilename.endsWith('.json')).toBe(true);
      const parsed = JSON.parse(jsonNoExtras.content) as Record<string, unknown>;
      expect(parsed.accountLabel).toBe('Export Pro');
      expect(parsed.changeSet).toBeUndefined();
      expect(parsed.usage).toBeUndefined();
      expect(jsonNoExtras.content).not.toContain('sk-proj-supersecretkey1234567890');
    } finally {
      await core.shutdown();
    }
  });
});
