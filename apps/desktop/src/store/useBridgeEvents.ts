import { useEffect } from 'react';
import type { AppEvent } from '@multigravity/shared';
import { playNotificationChime } from '../lib/notificationSound';
import { useAppStore } from './appStore';

export function useBridgeEvents(): void {
  const applyBootState = useAppStore((s) => s.applyBootState);
  const applyEventBatch = useAppStore((s) => s.applyEventBatch);

  useEffect(() => {
    const bridge = window.multigravity;
    if (!bridge) return;

    let active = true;
    void bridge.getBootState().then((boot) => {
      if (active) applyBootState(boot);
    });

    const queue: AppEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
      timer = null;
      if (!active || queue.length === 0) return;
      const batch = queue.splice(0, queue.length);
      const state = useAppStore.getState();
      const shouldPlaySound = Boolean(state.settings.notificationSoundEnabled);
      if (shouldPlaySound) {
        const hasAlert = batch.some(
          (ev) =>
            ev.type === 'approval:requested' ||
            (ev.type === 'task:updated' && ev.task.state === 'done')
        );
        if (hasAlert) {
          playNotificationChime(state.settings.notificationVolume ?? 100);
        }
      }
      applyEventBatch(batch);
    };

    const unsubscribe = bridge.onEvent((event) => {
      queue.push(event);
      if (timer === null) {
        timer = setTimeout(flush, 16);
      }
    });

    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      unsubscribe();
    };
  }, [applyBootState, applyEventBatch]);
}
