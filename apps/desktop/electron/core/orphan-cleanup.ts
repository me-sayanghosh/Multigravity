import fs from 'node:fs';
import path from 'node:path';

export interface TrackedPidRecord {
  pid: number;
  accountId: string;
  taskId: string;
  startedAt: number;
}

export type KillProcessFn = (pid: number, signal?: NodeJS.Signals | number) => boolean;

function defaultKill(pid: number, signal?: NodeJS.Signals | number): boolean {
  return process.kill(pid, signal);
}

/**
 * Tracks live child engine PIDs on disk so stale processes surviving an
 * unexpected desktop crash can be safely reaped on the next launch.
 */
export class PidRegistry {
  readonly registryPath: string;
  private entries = new Map<number, TrackedPidRecord>();

  constructor(dataDir: string) {
    const runtimeDir = path.resolve(dataDir, 'runtime');
    fs.mkdirSync(runtimeDir, { recursive: true, mode: 0o700 });
    this.registryPath = path.join(runtimeDir, 'pids.json');
  }

  register(record: TrackedPidRecord): void {
    if (!Number.isInteger(record.pid) || record.pid <= 0) return;
    this.entries.set(record.pid, record);
    this.persist();
  }

  unregister(pid: number | undefined): void {
    if (!pid) return;
    if (this.entries.delete(pid)) {
      this.persist();
    }
  }

  clearAll(): void {
    this.entries.clear();
    this.persist();
  }

  readPersisted(): TrackedPidRecord[] {
    if (!fs.existsSync(this.registryPath)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(this.registryPath, 'utf8'));
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is TrackedPidRecord =>
          Boolean(item) &&
          typeof item.pid === 'number' &&
          Number.isInteger(item.pid) &&
          item.pid > 0 &&
          typeof item.accountId === 'string' &&
          typeof item.taskId === 'string'
      );
    } catch {
      return [];
    }
  }

  cleanupOrphans(killFn: KillProcessFn = defaultKill): number[] {
    const stale = this.readPersisted();
    const terminated: number[] = [];

    for (const rec of stale) {
      if (rec.pid === process.pid) continue;
      try {
        // Probe liveness first; throws ESRCH if process no longer exists
        killFn(rec.pid, 0);
        killFn(rec.pid, 'SIGTERM');
        terminated.push(rec.pid);
      } catch {
        // Already exited or not owned by us; safe to drop
      }
    }

    this.entries.clear();
    this.persist();
    return terminated;
  }

  private persist(): void {
    const list = Array.from(this.entries.values());
    fs.writeFileSync(this.registryPath, JSON.stringify(list, null, 2), { mode: 0o600 });
  }
}
