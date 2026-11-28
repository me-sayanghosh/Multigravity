import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { useAppStore } from '../../src/store/appStore.js';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

describe('2-account parallel execution integration (Gate 2)', () => {
  it('runs two engines concurrently while UI switches active accounts without interrupting either', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-parallel2-'));
    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });
    useAppStore.getState().reset();

    const unsub = core.bus.subscribe((event) => {
      useAppStore.getState().applyEventBatch([event]);
    });

    try {
      const accA = await core.addAccount('Work Pro');
      const accB = await core.addAccount('Personal Pro');
      useAppStore.getState().applyBootState(await core.getBootState());

      const taskA = await core.createTask({
        accountId: accA.id,
        title: 'Task A',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });
      const taskB = await core.createTask({
        accountId: accB.id,
        title: 'Task B',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });

      // Switch UI to Account B while starting both prompts concurrently
      useAppStore.getState().selectAccount(accB.id);
      expect(useAppStore.getState().activeAccountId).toBe(accB.id);

      adapter.requirePermissionOnPrompt = true;
      const pA = core.sendPrompt(taskA.id, 'Build feature A');
      // Disable permission requirement for second call so A waits on approval while B completes
      await new Promise((r) => setTimeout(r, 10));
      adapter.requirePermissionOnPrompt = false;
      const pB = core.sendPrompt(taskB.id, 'Build feature B');

      await pB;

      // Switch UI back to Account A and resolve its approval
      useAppStore.getState().selectAccount(accA.id);
      const pendingApprovals = Object.values(useAppStore.getState().approvalsById);
      expect(pendingApprovals).toHaveLength(1);
      expect(pendingApprovals[0]?.accountId).toBe(accA.id);
      expect(useAppStore.getState().accountsById[accB.id]?.status).toBe('done');
      expect(useAppStore.getState().accountsById[accA.id]?.status).toBe('waiting_approval');

      await core.respondToApproval(pendingApprovals[0]!.id, true);
      await pA;

      const finalState = useAppStore.getState();
      expect(finalState.accountsById[accA.id]?.status).toBe('done');
      expect(finalState.accountsById[accB.id]?.status).toBe('done');
      expect(
        finalState.messagesByTask[taskA.id]?.some((m) =>
          m.content.includes('Echo: Build feature A')
        )
      ).toBe(true);
      expect(
        finalState.messagesByTask[taskB.id]?.some((m) =>
          m.content.includes('Echo: Build feature B')
        )
      ).toBe(true);
    } finally {
      unsub();
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
