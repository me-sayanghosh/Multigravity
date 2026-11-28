import { useEffect } from 'react';
import type { AppEvent } from '@multigravity/shared';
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
