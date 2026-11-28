import { describe, expect, it } from 'vitest';
import { IPC_CHANNELS, type AppEvent } from './ipc.js';

describe('IPC contracts and Event Bus payloads', () => {
  it('defines unique channel identifiers under mg: namespace', () => {
    const values = Object.values(IPC_CHANNELS);
    expect(new Set(values).size).toBe(values.length);
    for (const ch of values) {
      expect(ch.startsWith('mg:')).toBe(true);
    }
  });

  it('narrows AppEvent discriminated union cleanly', () => {
    const event: AppEvent = {
      type: 'account:status',
      accountId: 'acc-1',
      status: 'running',
      timestamp: 1234,
    };
    expect(event.type).toBe('account:status');
    if (event.type === 'account:status') {
      expect(event.status).toBe('running');
    }
  });
});
