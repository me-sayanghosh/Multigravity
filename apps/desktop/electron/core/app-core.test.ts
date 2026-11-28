import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

describe('AppCore isolated sign-in and persistence', () => {
  it('adds account with isolated profile folder, caches models, and stores zero credentials in SQLite', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const account = await core.addAccount('Work Pro');
      expect(fs.existsSync(account.profileFolder)).toBe(true);
      expect(account.status).toBe('idle');

      const models = await core.getAccountModels(account.id);
      expect(models.length).toBeGreaterThan(0);

      // Inspect raw DB columns for accounts to ensure no secrets/tokens exist
      const cols = core.conn.db.prepare('PRAGMA table_info(accounts)').all() as Array<{
        name: string;
      }>;
      const colNames = cols.map((c) => c.name);
      expect(colNames).not.toContain('token');
      expect(colNames).not.toContain('password');

      await core.removeAccount(account.id);
      expect(fs.existsSync(account.profileFolder)).toBe(false);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
