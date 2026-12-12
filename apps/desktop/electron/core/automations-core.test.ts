import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AutomationSchedule } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

const hourly: AutomationSchedule = { frequency: 'hourly', hour: 0, minute: 0, weekday: 0 };

function makeCore() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-autocore-'));
  return new AppCore({ dataDir, adapter: new MockEngineAdapter() });
}

describe('Automations run through the core', () => {
  it('starts a chat on the chosen account when due and records the run', async () => {
    const core = makeCore();
    try {
      const a = await core.addAccount('Alpha');
      const b = await core.addAccount('Beta');
      const auto = core.createAutomation({
        title: 'Morning summary',
        prompt: 'Summarize yesterday',
        schedule: hourly,
        accountId: b.id,
      });

      // Not due yet → nothing runs.
      await core.tickAutomations(Date.now());
      expect(core.listAutomations()[0]?.lastRunAt).toBeNull();

      // Due → exactly one chat starts on Beta, then it is rescheduled.
      const due = (auto.nextRunAt ?? 0) + 1000;
      await core.tickAutomations(due);
      const ran = core.listAutomations()[0]!;
      expect(ran.lastTaskId).toBeTruthy();
      expect(ran.lastError).toBeNull();
      const task = core.tasks
        .listAll()
        .filter((t) => t.accountId === b.id)
        .find((t) => t.id === ran.lastTaskId);
      expect(task?.title).toBe('Morning summary');
      expect(core.tasks.listAll().filter((t) => t.accountId === a.id)).toHaveLength(0);
      await core.tickAutomations(due + 1000);
      expect(core.tasks.listAll().filter((t) => t.accountId === b.id)).toHaveLength(1);
    } finally {
      await core.shutdown();
    }
  });

  it('picks an available account when none is named and records failures when there is none', async () => {
    const core = makeCore();
    try {
      const auto = core.createAutomation({ prompt: 'No accounts yet', schedule: hourly });
      await expect(core.runAutomationNow(auto.id)).rejects.toThrow(/No account/);
      expect(core.listAutomations()[0]?.lastError).toMatch(/No account/);

      const acct = await core.addAccount('Solo');
      const { taskId } = await core.runAutomationNow(auto.id);
      expect(
        core.tasks
          .listAll()
          .filter((t) => t.accountId === acct.id)
          .map((t) => t.id)
      ).toContain(taskId);
      expect(core.listAutomations()[0]?.lastError).toBeNull();
    } finally {
      await core.shutdown();
    }
  });

  it('removes automations', async () => {
    const core = makeCore();
    try {
      const auto = core.createAutomation({ prompt: 'x', schedule: hourly });
      core.deleteAutomation(auto.id);
      expect(core.listAutomations()).toEqual([]);
    } finally {
      await core.shutdown();
    }
  });
});
