import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { ChatCompactionService } from './compaction.js';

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

describe('ChatCompactionService (Step 082)', () => {
  it('compacts older turns cleanly when threshold is exceeded while keeping recent turns intact', async () => {
    const dataDir = makeTempDir('mg-compact-');
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Long conversation',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });

      for (let i = 0; i < 24; i++) {
        core.messages.append({
          taskId: task.id,
          role: i % 2 === 0 ? 'user' : 'assistant',
          content: `Turn ${i}: ` + 'verbose discussion detail '.repeat(25),
          timestamp: 1000 + i * 10,
        });
      }

      const compactor = new ChatCompactionService(core.messages, core.bus, {
        maxMessages: 12,
        maxEstimatedTokens: 500,
        keepRecentCount: 6,
      });

      const events: string[] = [];
      core.bus.subscribe((ev) => {
        if (ev.type === 'messages:replaced') events.push(`${ev.taskId}:${ev.messages.length}`);
      });

      const result = await compactor.compactIfNeeded(acc.id, task.id);
      expect(result.compacted).toBe(true);
      expect(result.removedCount).toBe(18);
      expect(result.keptCount).toBe(6);
      expect(result.afterTokens).toBeLessThan(result.beforeTokens);
      expect(events).toEqual([`${task.id}:7`]);

      const finalMsgs = core.listMessages(task.id);
      expect(finalMsgs).toHaveLength(7); // 1 compacted summary + 6 preserved recent messages
      expect(finalMsgs[0]?.role).toBe('system');
      expect(finalMsgs[0]?.content).toContain('[Compacted summary of 18 earlier messages]');
      expect(finalMsgs[6]?.content).toContain('Turn 23:');
    } finally {
      await core.shutdown();
    }
  });
});
