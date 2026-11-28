import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_ACCOUNTS, type Account } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

describe('Account lifecycle rules (FR1, FR2)', () => {
  it('enforces 6-account cap, case-insensitive unique labels, reauth, and full cleanup on remove', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acc-life-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const created: Account[] = [];
      for (let i = 1; i <= MAX_ACCOUNTS; i++) {
        created.push(await core.addAccount(`Account ${i}`));
      }

      await expect(core.addAccount('Account 7')).rejects.toThrow(/Maximum of 6/);

      // Remove one to test duplicate label & rename & reauth
      await core.removeAccount(created[5]!.id);
      expect(fs.existsSync(created[5]!.profileFolder)).toBe(false);

      await expect(core.addAccount('account 1')).rejects.toThrow(/already in use/i);

      const renamed = core.renameAccount(created[0]!.id, 'Client Alpha');
      expect(renamed.label).toBe('Client Alpha');
      expect(() => core.renameAccount(created[1]!.id, 'client alpha')).toThrow(/already in use/i);

      // Simulate error -> reauth -> idle
      core.accounts.updateStatus(created[0]!.id, 'error');
      const reauthed = await core.reauthAccount(created[0]!.id);
      expect(reauthed.status).toBe('idle');
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
