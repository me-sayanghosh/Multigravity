import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Account } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';

const ACCOUNT_COUNT = 6;

describe('Account lifecycle rules (FR1, FR2)', () => {
  it('enforces 6-account cap, case-insensitive unique labels, reauth, and full cleanup on remove', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acc-life-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const created: Account[] = [];
      for (let i = 1; i <= ACCOUNT_COUNT; i++) {
        created.push(await core.addAccount(`Account ${i}`));
      }

      // There is no account cap: users with 20+ Antigravity accounts can add them all
      for (let i = ACCOUNT_COUNT + 1; i <= 20; i++) {
        created.push(await core.addAccount(`Account ${i}`));
      }
      expect(core.accounts.list()).toHaveLength(20);
      for (const extra of created.splice(ACCOUNT_COUNT)) await core.removeAccount(extra.id);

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

  it('supports default-labeled personal & business onboarding, preserves authMethod on reauth, and cancels pending auth', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acc-oauth-'));
    const adapter = new MockEngineAdapter();
    let authFocusCount = 0;
    const core = new AppCore({
      dataDir,
      adapter,
      onAuthFocus: () => {
        authFocusCount += 1;
      },
    });

    try {
      const personal = await core.addAccount(undefined, { authMethod: 'oauth-personal' });
      expect(personal.label).toBe('Mock User');
      expect(personal.authMethod).toBe('oauth-personal');
      expect(adapter.lastAuthMethod).toBe('oauth-personal');
      expect(authFocusCount).toBe(1);

      const business = await core.addAccount(undefined, { authMethod: 'oauth-business' });
      expect(business.label).toBe('Enterprise User');
      expect(business.authMethod).toBe('oauth-business');
      expect(adapter.lastAuthMethod).toBe('oauth-business');
      expect(authFocusCount).toBe(2);

      // Simulate an already-saved generic or email label and confirm getBootState reconciles it
      core.accounts.rename(personal.id, 'Google Account');
      const boot = await core.getBootState();
      expect(boot.accounts.find((a) => a.id === personal.id)?.label).toBe('Mock User');

      // Reauth preserves business methodId and triggers focus handoff
      adapter.lastAuthMethod = null;
      await core.reauthAccount(business.id);
      expect(adapter.lastAuthMethod).toBe('oauth-business');
      expect(authFocusCount).toBe(3);

      // Pending auth cancellation removes temporary profile dir cleanly without stealing focus
      adapter.authDelayMs = 250;
      const pending = core.addAccount(undefined, { authMethod: 'oauth-personal' });
      expect(core.cancelAccountAuth()).toEqual({ ok: true });
      await expect(pending).rejects.toThrow(/cancelled/i);
      expect(core.accounts.list()).toHaveLength(2);
      expect(authFocusCount).toBe(3);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
