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

  it('records auth method, supports auth cancellation, and propagates mock auth errors', async () => {
    const adapter = new MockEngineAdapter();
    const business = await adapter.authenticateInteractive('/tmp/p-biz', {
      methodId: 'oauth-business',
    });
    expect(business).toEqual({
      authenticated: true,
      email: 'enterprise@company.com',
      displayName: 'Enterprise User',
    });
    expect(adapter.lastAuthMethod).toBe('oauth-business');

    adapter.failNextAuthWith = 'Browser sign-in timed out';
    const failed = await adapter.authenticateInteractive('/tmp/p-fail', {
      methodId: 'oauth-personal',
    });
    expect(failed).toEqual({ authenticated: false, error: 'Browser sign-in timed out' });

    adapter.authDelayMs = 200;
    const ac = new AbortController();
    const pending = adapter.authenticateInteractive('/tmp/p-cancel', { signal: ac.signal });
    ac.abort();
    const cancelled = await pending;
    expect(cancelled).toEqual({ authenticated: false, error: 'Sign-in was cancelled.' });
  });
});
