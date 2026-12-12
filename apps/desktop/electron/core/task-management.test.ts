import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AppEvent } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

async function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-taskmgmt-'));
  const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
  const account = await core.addAccount('Alpha');
  const events: AppEvent[] = [];
  core.bus.subscribe((e) => events.push(e));
  const task = await core.createTask({
    accountId: account.id,
    title: 'First idea',
    model: 'gemini-4-hydrogen',
    effort: 'medium',
    folders: [],
  });
  return { core, account, task, events };
}

describe('chat management', () => {
  it('renames with trimmed, single-spaced titles and rejects empty names', async () => {
    const { core, task, events } = await setup();
    try {
      expect(core.renameTask(task.id, '  Better   name ').title).toBe('Better name');
      expect(events.some((e) => e.type === 'task:updated' && e.task.title === 'Better name')).toBe(
        true
      );
      expect(() => core.renameTask(task.id, '   ')).toThrow(/needs a name/);
    } finally {
      await core.shutdown();
    }
  });

  it('pins, archives (which unpins) and restores', async () => {
    const { core, task } = await setup();
    try {
      await core.stopTask(task.id);
      expect(core.setTaskPinned(task.id, true).pinnedAt).toBeGreaterThan(0);
      const archived = core.setTaskArchived(task.id, true);
      expect(archived.archivedAt).toBeGreaterThan(0);
      expect(archived.pinnedAt).toBeNull();
      expect(core.setTaskArchived(task.id, false).archivedAt).toBeNull();
    } finally {
      await core.shutdown();
    }
  });

  it('refuses to archive a chat that is still running', async () => {
    const { core, task } = await setup();
    try {
      core.tasks.updateState(task.id, 'running');
      expect(() => core.setTaskArchived(task.id, true)).toThrow(/Stop this chat/);
    } finally {
      await core.shutdown();
    }
  });

  it('deletes a chat with its messages and announces the removal', async () => {
    const { core, task, account, events } = await setup();
    try {
      await core.sendPrompt(task.id, 'hello');
      await core.deleteTask(task.id);
      expect(core.tasks.getById(task.id)).toBeNull();
      expect(core.messages.listByTask(task.id)).toEqual([]);
      expect(events).toContainEqual({
        type: 'task:removed',
        accountId: account.id,
        taskId: task.id,
      });
    } finally {
      await core.shutdown();
    }
  });
});
