import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { PairedDevice } from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import { queryAll, queryOne } from './sqlite.js';

const DEFAULT_DEVICE_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface PairedDeviceRow {
  id: string;
  label: string;
  public_key: string;
  signing_key: string | null;
  paired_at: number;
  last_seen: number | null;
  session_ttl_ms: number;
  push_subscription_json: string | null;
  revoked: number;
}

function mapPairedDeviceRow(row: PairedDeviceRow): PairedDevice {
  return {
    id: row.id,
    label: row.label,
    publicKey: row.public_key,
    signingKey: row.signing_key,
    pairedAt: row.paired_at,
    lastSeen: row.last_seen,
    sessionTtlMs: row.session_ttl_ms,
    expiresAt: row.paired_at + row.session_ttl_ms,
    pushSubscriptionJson: row.push_subscription_json,
    revoked: row.revoked !== 0,
  };
}

export class PairedDeviceRepository {
  constructor(private readonly db: DatabaseSync) {}

  listAll(includeRevoked = true): PairedDevice[] {
    const sql = includeRevoked
      ? 'SELECT * FROM paired_devices ORDER BY paired_at DESC'
      : 'SELECT * FROM paired_devices WHERE revoked = 0 ORDER BY paired_at DESC';
    return queryAll<PairedDeviceRow>(this.db, sql).map(mapPairedDeviceRow);
  }

  getById(id: string): PairedDevice | null {
    const row = queryOne<PairedDeviceRow>(this.db, 'SELECT * FROM paired_devices WHERE id = ?', id);
    return row ? mapPairedDeviceRow(row) : null;
  }

  getByPublicKey(publicKey: string): PairedDevice | null {
    const row = queryOne<PairedDeviceRow>(
      this.db,
      'SELECT * FROM paired_devices WHERE public_key = ?',
      publicKey
    );
    return row ? mapPairedDeviceRow(row) : null;
  }

  register(input: {
    id?: string;
    label: string;
    publicKey: string;
    signingKey?: string | null;
    sessionTtlMs?: number;
  }): PairedDevice {
    const now = Date.now();
    const id = input.id ?? randomUUID();
    const label = redactSecrets(input.label.trim() || 'Mobile Device');
    const ttl = Math.max(60_000, input.sessionTtlMs ?? DEFAULT_DEVICE_SESSION_TTL_MS);

    const existing = this.getByPublicKey(input.publicKey);
    if (existing) {
      this.db
        .prepare(
          `UPDATE paired_devices
           SET label = ?, signing_key = ?, paired_at = ?, last_seen = ?, session_ttl_ms = ?, revoked = 0
           WHERE id = ?`
        )
        .run(label, input.signingKey ?? null, now, now, ttl, existing.id);
      return this.getById(existing.id)!;
    }

    this.db
      .prepare(
        `INSERT INTO paired_devices (id, label, public_key, signing_key, paired_at, last_seen, session_ttl_ms, revoked)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(id, label, input.publicKey, input.signingKey ?? null, now, now, ttl);
    return this.getById(id)!;
  }

  private updateDeviceField(id: string, column: string, value: SQLInputValue): PairedDevice {
    const existing = this.getById(id);
    if (!existing) throw new Error(`Paired device not found: ${id}`);
    this.db.prepare(`UPDATE paired_devices SET ${column} = ? WHERE id = ?`).run(value, id);
    return this.getById(id)!;
  }

  rename(id: string, label: string): PairedDevice {
    const existing = this.getById(id);
    if (!existing) throw new Error(`Paired device not found: ${id}`);
    return this.updateDeviceField(id, 'label', redactSecrets(label.trim() || existing.label));
  }

  touchLastSeen(id: string, timestamp = Date.now()): void {
    this.db.prepare('UPDATE paired_devices SET last_seen = ? WHERE id = ?').run(timestamp, id);
  }

  updateSessionTtl(id: string, sessionTtlMs: number): PairedDevice {
    return this.updateDeviceField(id, 'session_ttl_ms', Math.max(60_000, Math.round(sessionTtlMs)));
  }

  savePushSubscription(id: string, pushSubscriptionJson: string | null): PairedDevice {
    return this.updateDeviceField(id, 'push_subscription_json', pushSubscriptionJson);
  }

  revoke(id: string): PairedDevice {
    return this.updateDeviceField(id, 'revoked', 1);
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM paired_devices WHERE id = ?').run(id);
  }

  isActive(id: string, now = Date.now()): boolean {
    const device = this.getById(id);
    if (!device || device.revoked) return false;
    const expiresAt = device.expiresAt ?? device.pairedAt + DEFAULT_DEVICE_SESSION_TTL_MS;
    return now <= expiresAt;
  }
}
