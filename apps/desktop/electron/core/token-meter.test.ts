import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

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

describe('TokenMeterService (FR11)', () => {
  it('attributes per-folder-read usage, persists task/account totals, and reconciles with < 10% variance', async () => {
    const dataDir = makeTempDir('mg-meter-');
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Multi-root analysis',
        model: 'gemini-4-hydrogen',
        effort: 'high',
        folders: [
          { folderPath: '/tmp/backend', mode: 'editable' },
          { folderPath: '/tmp/frontend', mode: 'read_only' },
        ],
      });

      core.tokenMeter.beginTurn(task.id);
      core.tokenMeter.recordToolRead(task.id, 'read_file /tmp/backend/server.ts', 'x'.repeat(1200));
      core.tokenMeter.recordToolRead(task.id, 'read_file /tmp/frontend/App.tsx', 'y'.repeat(400));

      const reported = {
        tokensIn: 500,
        tokensOut: 120,
        thinkingTokens: 80,
        cacheReadTokens: 40,
        totalTokens: 700,
      };
      core.tokenMeter.commitTurnUsage(acc.id, task.id, 'high', reported);

      const snap = core.tokenMeter.getTaskSnapshot(task.id);
      expect(snap.taskTotalTokens).toBe(700);
      expect(snap.accountTotalTokens).toBe(700);
      expect(snap.folderBreakdown).toHaveLength(2);
      expect(snap.folderBreakdown[0]?.folderPath).toBe('/tmp/backend');
      expect(snap.folderBreakdown[0]!.totalTokens).toBeGreaterThan(
        snap.folderBreakdown[1]!.totalTokens
      );

      const sumFolders = snap.folderBreakdown.reduce((s, f) => s + f.totalTokens, 0);
      expect(computeVariancePercent(sumFolders, reported.totalTokens)).toBeLessThan(10);

      // Run real mock turn end-to-end and verify non-zero automatic usage persistence
      await core.sendPrompt(task.id, 'Summarize both folders');
      const afterSnap = core.tokenMeter.getTaskSnapshot(task.id);
      expect(afterSnap.taskTotalTokens).toBeGreaterThan(700);
      expect(afterSnap.accountTotalTokens).toBe(afterSnap.taskTotalTokens);
    } finally {
      await core.shutdown();
    }
  });
});

function computeVariancePercent(estimated: number, reported: number): number {
  if (reported <= 0) return estimated <= 0 ? 0 : 100;
  return (Math.abs(estimated - reported) / reported) * 100;
}
