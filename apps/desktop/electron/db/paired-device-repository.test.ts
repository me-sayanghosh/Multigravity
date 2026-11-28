import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations.js';
import { PairedDeviceRepository } from './repositories.js';
import { openSqliteDatabase } from './sqlite.js';

describe('PairedDeviceRepository (Step 092)', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('supports device registration, rename, TTL updates, push subscriptions, and persistent revocation', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-paired-repo-'));
    dirs.push(tmp);
    const dbPath = path.join(tmp, 'db.sqlite');

    let conn = openSqliteDatabase(dbPath);
    conn.runMigrations(ALL_MIGRATIONS);
    let repo = new PairedDeviceRepository(conn.db);

    const created = repo.register({
      id: 'dev-1',
      label: 'My Phone',
      publicKey: 'x25519-pub-1',
      signingKey: 'ed25519-pub-1',
      sessionTtlMs: 3600_000,
    });
    expect(created.label).toBe('My Phone');
    expect(created.revoked).toBe(false);
    expect(repo.isActive('dev-1', created.pairedAt + 1000)).toBe(true);
    expect(repo.isActive('dev-1', created.pairedAt + 3600_001)).toBe(false);

    const renamed = repo.rename('dev-1', 'Work Pixel');
    expect(renamed.label).toBe('Work Pixel');

    const withTtl = repo.updateSessionTtl('dev-1', 7200_000);
    expect(withTtl.sessionTtlMs).toBe(7200_000);
    expect(repo.isActive('dev-1', created.pairedAt + 3600_001)).toBe(true);

    const withPush = repo.savePushSubscription('dev-1', '{"endpoint":"https://push.example"}');
    expect(withPush.pushSubscriptionJson).toContain('push.example');

    repo.touchLastSeen('dev-1', created.pairedAt + 5000);
    expect(repo.getById('dev-1')?.lastSeen).toBe(created.pairedAt + 5000);

    // Revoke and verify persistence across DB reopen
    const revoked = repo.revoke('dev-1');
    expect(revoked.revoked).toBe(true);
    expect(repo.isActive('dev-1', created.pairedAt + 1000)).toBe(false);
    expect(repo.listAll(false)).toHaveLength(0);
    expect(repo.listAll(true)).toHaveLength(1);
    conn.close();

    conn = openSqliteDatabase(dbPath);
    conn.runMigrations(ALL_MIGRATIONS);
    repo = new PairedDeviceRepository(conn.db);
    const persisted = repo.getByPublicKey('x25519-pub-1');
    expect(persisted?.revoked).toBe(true);
    expect(persisted?.label).toBe('Work Pixel');
    expect(repo.isActive('dev-1')).toBe(false);

    repo.remove('dev-1');
    expect(repo.listAll()).toHaveLength(0);
    conn.close();
  });
});
