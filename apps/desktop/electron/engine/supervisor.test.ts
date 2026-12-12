import { describe, expect, it } from 'vitest';
import { MockEngineAdapter } from './mock-adapter.js';
import { EngineProcessSupervisor, type SupervisedEngineEvent } from './supervisor.js';

describe('EngineProcessSupervisor', () => {
  it('starts engines lazily and isolates crashes so sibling accounts keep running', async () => {
    const adapter = new MockEngineAdapter();
    const supervisor = new EngineProcessSupervisor(adapter);
    expect(supervisor.activeCount()).toBe(0);

    const events: SupervisedEngineEvent[] = [];
    supervisor.onEvent((ev) => events.push(ev));

    await supervisor.startTaskSession({
      accountId: 'acc-a',
      taskId: 'task-a',
      profileFolder: '/tmp/p-a',
      cwd: '/tmp/r-a',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });

    await supervisor.startTaskSession({
      accountId: 'acc-b',
      taskId: 'task-b',
      profileFolder: '/tmp/p-b',
      cwd: '/tmp/r-b',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });

    expect(supervisor.activeCount()).toBe(2);

    // Crash account A on next prompt while running account B concurrently
    adapter.failNextPromptWith = 'crash';
    const pA = supervisor.sendPrompt('task-a', 'trigger crash');
    const pB = supervisor.sendPrompt('task-b', 'healthy task');
    await Promise.all([pA, pB]);

    expect(supervisor.hasActiveSession('acc-a')).toBe(false);
    expect(supervisor.hasActiveSession('acc-b')).toBe(true);

    const bDone = events.some(
      (e) =>
        e.accountId === 'acc-b' && e.event.type === 'turn_done' && e.event.stopReason === 'end_turn'
    );
    const aExit = events.some(
      (e) => e.accountId === 'acc-a' && e.event.type === 'exit' && e.event.code === 137
    );
    expect(bDone).toBe(true);
    expect(aExit).toBe(true);

    // A second task on the same account gets its own engine and does not disturb siblings
    await supervisor.startTaskSession({
      accountId: 'acc-b',
      taskId: 'task-b2',
      profileFolder: '/tmp/p-b',
      cwd: '/tmp/r-b2',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });
    expect(supervisor.listAccountTaskIds('acc-b').sort()).toEqual(['task-b', 'task-b2']);
    await supervisor.stopTask('task-b2');
    expect(supervisor.hasTaskSession('task-b')).toBe(true);

    await supervisor.stopAll();
    expect(supervisor.activeCount()).toBe(0);
  });
});
