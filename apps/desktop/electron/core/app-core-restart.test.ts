import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

describe('AppCore restart persistence and graceful shutdown', () => {
  it('terminates running engines on shutdown and reloads task history on restart', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-restart-'));

    try {
      const core1 = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
      const acc = await core1.addAccount('Work');
      const task = await core1.createTask({
        accountId: acc.id,
        title: 'Persist history',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });
      await core1.sendPrompt(task.id, 'Remember this');
      expect(core1.supervisor.activeCount()).toBe(1);

      await core1.shutdown();
      expect(core1.supervisor.activeCount()).toBe(0);

      // Simulate restart
      const core2 = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
      const boot = await core2.getBootState();
      expect(boot.accounts).toHaveLength(1);
      expect(boot.tasks).toHaveLength(1);
      expect(boot.tasks[0]?.state).toBe('done');
      const msgs = core2.listMessages(task.id);
      expect(msgs.some((m) => m.content === 'Remember this')).toBe(true);
      expect(msgs.some((m) => m.content.includes('Echo: Remember this'))).toBe(true);
      await core2.shutdown();
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
