import type { AppEvent } from '@multigravity/shared';

export class AppEventBus {
  private readonly listeners = new Set<(event: AppEvent) => void>();

  subscribe(listener: (event: AppEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(event: AppEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Keep bus resilient against individual subscriber failures
      }
    }
  }
}
