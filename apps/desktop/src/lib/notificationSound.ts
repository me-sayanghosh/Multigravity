import { clampVolumePercent } from '@multigravity/shared';

interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  createOscillator(): {
    type: string;
    frequency: { setValueAtTime(val: number, time: number): void };
    connect(dest: unknown): void;
    start(time?: number): void;
    stop(time?: number): void;
  };
  createGain(): {
    gain: {
      setValueAtTime(val: number, time: number): void;
      exponentialRampToValueAtTime(val: number, time: number): void;
    };
    connect(dest: unknown): void;
  };
  close?: () => Promise<void> | void;
}

export function playNotificationChime(
  volumePercent: number,
  createCtx?: () => AudioContextLike | null
): boolean {
  const volume = clampVolumePercent(volumePercent, 100) / 100;
  if (volume <= 0) return false;

  const factory =
    createCtx ??
    (() => {
      if (typeof window === 'undefined') return null;
      const win = window as unknown as {
        AudioContext?: new () => AudioContextLike;
        webkitAudioContext?: new () => AudioContextLike;
      };
      const Ctor = win.AudioContext ?? win.webkitAudioContext;
      return Ctor ? new Ctor() : null;
    });

  let ctx: AudioContextLike | null = null;
  try {
    ctx = factory();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now);
    gain.gain.setValueAtTime(Math.max(0.001, volume * 0.12), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
    return true;
  } catch {
    return false;
  }
}
