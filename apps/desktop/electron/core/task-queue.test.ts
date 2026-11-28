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

describe('AccountTaskQueue & Auto-Dispatch (Step 085 / FR14)', () => {
  it('supports enqueue, reorder, remove, and strict per-account FIFO auto-dispatch', async () => {
    const dataDir = makeTempDir('mg-queue-');
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter });

    try {
      const acc = await core.addAccount('Work');
      const activeTask = await core.createTask({
        accountId: acc.id,
        title: 'First running task',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });

      const approval1Promise = new Promise<string>((resolve) => {
        const unsub = core.bus.subscribe((ev) => {
          if (ev.type === 'approval:requested') {
            unsub();
            resolve(ev.approval.id);
          }
        });
      });

      const firstPromptPromise = core.sendPrompt(activeTask.id, 'Run primary');
      const approval1 = await approval1Promise;

      // Account is waiting_approval -> enqueued items stay queued in strict order
      const afterEnqueue1 = await core.taskQueue.enqueue({
        accountId: acc.id,
        title: 'Queued A',
        prompt: 'Prompt A',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });
      await core.taskQueue.enqueue({
        accountId: acc.id,
        title: 'Queued B',
        prompt: 'Prompt B',
        model: 'gemini-4-hydrogen',
        effort: 'high',
        folders: [],
      });
      const qAll = await core.taskQueue.enqueue({
        accountId: acc.id,
        title: 'Queued C',
        prompt: 'Prompt C',
        model: 'gemini-4-hydrogen',
        effort: 'low',
        folders: [],
      });

      expect(afterEnqueue1).toHaveLength(1);
      expect(qAll.map((i) => i.title)).toEqual(['Queued A', 'Queued B', 'Queued C']);

      // Reorder B ahead of A, then remove C
      const reordered = core.taskQueue.reorder(acc.id, [qAll[1]!.id, qAll[0]!.id, qAll[2]!.id]);
      expect(reordered.map((i) => i.title)).toEqual(['Queued B', 'Queued A', 'Queued C']);

      const afterRemove = core.taskQueue.remove(acc.id, qAll[2]!.id);
      expect(afterRemove.map((i) => i.title)).toEqual(['Queued B', 'Queued A']);

      // Turn off permission requirement for subsequent auto-dispatched queued runs, then finish active task
      adapter.requirePermissionOnPrompt = false;
      await core.respondToApproval(approval1, true);
      await firstPromptPromise;

      // Wait briefly for FIFO auto-dispatch chain to drain Queued B then Queued A cleanly
      for (let i = 0; i < 40; i++) {
        if (core.taskQueue.listByAccount(acc.id).length === 0) {
          const allTasks = core.tasks.listByAccount(acc.id);
          if (allTasks.length === 3 && allTasks.every((t) => t.state === 'done')) break;
        }
        await new Promise((r) => setTimeout(r, 20));
      }

      expect(core.taskQueue.listByAccount(acc.id)).toEqual([]);
      const tasks = core.tasks.listByAccount(acc.id);
      expect(tasks).toHaveLength(3);
      expect(tasks.some((t) => t.title === 'Queued B' && t.state === 'done')).toBe(true);
      expect(tasks.some((t) => t.title === 'Queued A' && t.state === 'done')).toBe(true);
    } finally {
      await core.shutdown();
    }
  });
});
