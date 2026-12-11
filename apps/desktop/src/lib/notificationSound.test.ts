import { describe, expect, it, vi } from 'vitest';
import { playNotificationChime } from './notificationSound';

describe('notificationSound', () => {
  it('skips playback when volume is 0 and schedules scaled WebAudio tone when enabled', () => {
    const startSpy = vi.fn();
    const stopSpy = vi.fn();
    const gainSpy = vi.fn();

    const makeFakeCtx = () => ({
      currentTime: 0,
      destination: {},
      createOscillator: () => ({
        type: '',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: startSpy,
        stop: stopSpy,
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: gainSpy,
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      }),
    });

    expect(playNotificationChime(0, makeFakeCtx)).toBe(false);
    expect(startSpy).not.toHaveBeenCalled();

    expect(playNotificationChime(50, makeFakeCtx)).toBe(true);
    expect(gainSpy).toHaveBeenCalledWith(0.06, 0);
    expect(startSpy).toHaveBeenCalledWith(0);
    expect(stopSpy).toHaveBeenCalledWith(0.24);
  });
});
