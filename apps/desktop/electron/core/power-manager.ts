export interface PowerSaveBlockerDriver {
  start(type: 'prevent-app-suspension' | 'prevent-display-sleep'): number;
  stop(id: number): void;
  isStarted(id: number): boolean;
}

export function createNoopPowerDriver(): PowerSaveBlockerDriver {
  const active = new Set<number>();
  let nextId = 1;
  return {
    start: () => {
      const id = nextId++;
      active.add(id);
      return id;
    },
    stop: (id) => {
      active.delete(id);
    },
    isStarted: (id) => active.has(id),
  };
}

/**
 * Keeps the system awake via Electron's powerSaveBlocker strictly while
 * both keepAwake is enabled AND at least one task is actively running.
 */
export class PowerManager {
  private readonly driver: PowerSaveBlockerDriver;
  private keepAwakeEnabled = false;
  private blockerId: number | null = null;
  private lastRunningCount = 0;

  constructor(driver: PowerSaveBlockerDriver = createNoopPowerDriver()) {
    this.driver = driver;
  }

  setKeepAwakeEnabled(enabled: boolean): void {
    this.keepAwakeEnabled = enabled;
    this.reconcile(this.lastRunningCount);
  }

  reconcile(runningTaskCount: number): void {
    this.lastRunningCount = Math.max(0, runningTaskCount);
    const shouldBlock = this.keepAwakeEnabled && this.lastRunningCount > 0;

    if (shouldBlock && this.blockerId === null) {
      this.blockerId = this.driver.start('prevent-app-suspension');
    } else if (!shouldBlock && this.blockerId !== null) {
      const id = this.blockerId;
      this.blockerId = null;
      if (this.driver.isStarted(id)) {
        this.driver.stop(id);
      }
    }
  }

  getStatus(): { keepAwakeEnabled: boolean; blockerActive: boolean; blockerId: number | null } {
    const blockerActive = this.blockerId !== null && this.driver.isStarted(this.blockerId);
    return {
      keepAwakeEnabled: this.keepAwakeEnabled,
      blockerActive,
      blockerId: this.blockerId,
    };
  }

  dispose(): void {
    this.keepAwakeEnabled = false;
    this.reconcile(0);
  }
}
