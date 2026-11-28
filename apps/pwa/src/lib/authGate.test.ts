import { describe, expect, it, vi } from 'vitest';
import {
  buildPairingUrl,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  randomBytes,
  toBase64Url,
} from '@multigravity/crypto';
import { PwaAuthManager, type WebAuthnDriver } from './authGate';
import { createMemoryStorage, ingestPairingUrl } from './pairingStore';

describe('PWA Passkey/PIN Auth Gate & Auto-Expiring Sessions (Step 098)', () => {
  it('blocks data access while locked, verifies salted PIN + Passkey, and blocks expired sessions', async () => {
    const storage = createMemoryStorage();
    const passkeyDriver: WebAuthnDriver = {
      isSupported: () => true,
      createPasskey: vi.fn().mockResolvedValue('cred-id-123'),
      verifyPasskey: vi.fn().mockResolvedValue(true),
    };

    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const pairToken = toBase64Url(randomBytes(32));
    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl: 'wss://relay.multigravity.app',
      roomId: 'room-auth-1',
      desktopId: 'desk-1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken,
      expiresAt: Date.now() + 60_000,
    });

    const t0 = 1_700_000_000_000;
    const { record } = await ingestPairingUrl({
      url,
      deviceLabel: 'Auth Test Phone',
      storage,
      now: t0,
      sessionTtlMs: 30 * 60_000,
    });

    const auth = new PwaAuthManager({ storage, webAuthn: passkeyDriver });
    await auth.init();

    // Needs initial PIN setup before any data access
    expect(auth.getStatus(record, t0)).toBe('needs_setup');
    expect(() => auth.assertDataAccessAllowed(record, t0)).toThrowError(/blocked/);

    // Configure salted PIN & enroll passkey
    await auth.configurePin('2468', 5 * 60_000, t0);
    expect(auth.getStatus(record, t0)).toBe('unlocked');
    await auth.enrollPasskey(record);
    expect(auth.hasPasskey()).toBe(true);

    // Ensure plaintext PIN is never saved to storage
    const storedRaw = await storage.get('mg_pwa_auth_v1');
    expect(storedRaw).not.toContain('2468');

    // Manual lock blocks access
    auth.lock();
    expect(auth.getStatus(record, t0 + 100)).toBe('locked');
    expect(() => auth.assertDataAccessAllowed(record, t0 + 100)).toThrowError(/blocked/);

    // Wrong PIN stays locked; valid PIN unlocks
    expect(await auth.unlockWithPin('0000', record, t0 + 1000)).toBe(false);
    expect(auth.getFailedAttempts()).toBe(1);
    expect(await auth.unlockWithPin('2468', record, t0 + 1000)).toBe(true);

    // Idle timeout auto-locks
    expect(auth.getStatus(record, t0 + 1000 + 6 * 60_000)).toBe('locked');

    // Passkey unlock works while session not expired
    expect(await auth.unlockWithPasskey(record, t0 + 10 * 60_000)).toBe(true);

    // Session expiry forces 'expired' and blocks PIN unlock until re-paired
    const afterExpiry = t0 + 31 * 60_000;
    expect(auth.getStatus(record, afterExpiry)).toBe('expired');
    expect(await auth.unlockWithPin('2468', record, afterExpiry)).toBe(false);
    expect(() => auth.assertDataAccessAllowed(record, afterExpiry)).toThrowError(/expired/);
  });
});
