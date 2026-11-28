import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import type { AppEvent } from '@multigravity/shared';
import { useAppStore } from '../../src/store/appStore.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

describe('Milestone 1 prototype performance targets', () => {
  it('initializes AppCore lazily in < 5000ms and switches accounts in < 100ms under 2 concurrent streams', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-perf1-'));
    try {
      const bootStart = performance.now();
      const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
      const boot = await core.getBootState();
      const bootDurationMs = performance.now() - bootStart;

      expect(bootDurationMs).toBeLessThan(5000);
      expect(core.supervisor.activeCount()).toBe(0);

      useAppStore.getState().reset();
      useAppStore.getState().applyBootState(boot);

      const acc1 = await core.addAccount('Acc 1');
      const acc2 = await core.addAccount('Acc 2');
      useAppStore.getState().applyEventBatch([
        { type: 'account:updated', account: acc1 },
        { type: 'account:updated', account: acc2 },
      ]);

      // Simulate 2 concurrent streams delivering 250 deltas each in batches
      const events: AppEvent[] = [];
      for (let i = 0; i < 250; i++) {
        events.push({
          type: 'message:delta',
          accountId: acc1.id,
          taskId: 't-1',
          messageId: 'm-1',
          delta: `chunk-${i} `,
          timestamp: i,
        });
        events.push({
          type: 'message:delta',
          accountId: acc2.id,
          taskId: 't-2',
          messageId: 'm-2',
          delta: `chunk-${i} `,
          timestamp: i,
        });
      }

      const switchStart = performance.now();
      useAppStore.getState().applyEventBatch(events);
      useAppStore.getState().selectAccount(acc2.id);
      useAppStore.getState().selectAccount(acc1.id);
      const interactionMs = performance.now() - switchStart;

      expect(interactionMs).toBeLessThan(100);
      await core.shutdown();
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
