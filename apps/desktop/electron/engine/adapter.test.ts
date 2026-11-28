import { describe, expect, it } from 'vitest';
import type { EngineEvent } from './adapter.js';
import { MockEngineAdapter } from './mock-adapter.js';

describe('IAgentEngineAdapter contract', () => {
  it('supports health check, models, streaming deltas, and permission roundtrip', async () => {
    const adapter = new MockEngineAdapter();
    const health = await adapter.checkHealth();
    expect(health.compatible).toBe(true);

    const models = await adapter.listModels('/tmp/p1');
    expect(models[0]?.baseId).toBe('gemini-4-hydrogen');

    adapter.requirePermissionOnPrompt = true;
    const session = await adapter.startSession({
      accountId: 'acc-1',
      taskId: 'task-1',
      profileFolder: '/tmp/p1',
      cwd: '/tmp/repo',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });

    const events: EngineEvent[] = [];
    session.onEvent((event) => {
      events.push(event);
      if (event.type === 'permission_request') {
        void session.respondToPermission(event.request.id, true);
      }
    });

    await session.sendPrompt('run check');
    expect(events.some((e) => e.type === 'permission_request')).toBe(true);
    expect(events.some((e) => e.type === 'text_delta' && e.delta.includes('Echo: run check'))).toBe(
      true
    );
    expect(events.some((e) => e.type === 'turn_done' && e.stopReason === 'end_turn')).toBe(true);

    await session.stop();
  });
});
