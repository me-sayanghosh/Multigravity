import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPairingUrl,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  randomBytes,
  ReplayWindow,
  toBase64Url,
} from '@multigravity/crypto';
import {
  ALLOWED_REMOTE_ACTIONS,
  assessRemotePromptRisk,
} from '../apps/desktop/electron/core/remote-bridge.js';
import { PwaAuthManager } from '../apps/pwa/src/lib/authGate.js';
import { createMemoryStorage, ingestPairingUrl } from '../apps/pwa/src/lib/pairingStore.js';
import { formatDesktopStatusBanner } from '../apps/pwa/src/lib/relayClient.js';

describe('P1 Remote Control Security Audit Suite (Step 107)', () => {
  it('verifies desktop RemoteBridge opens zero inbound listening ports in source', () => {
    const bridgeSource = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/electron/core/remote-bridge.ts'),
      'utf8'
    );
    expect(bridgeSource).not.toMatch(/WebSocketServer|\.listen\(|createServer/);
  });

  it('verifies E2EE confidentiality, AAD binding, and replay rejection', async () => {
    const desk = await generateEcdhKeyPair();
    const mob = await generateEcdhKeyPair();
    const deskKeys = await deriveDirectionalKeys({
      roomId: 'audit-room',
      myPrivateKeyPkcs8B64: desk.privateKeyPkcs8B64,
      myPublicKeyB64: desk.publicKeyB64,
      peerPublicKeyB64: mob.publicKeyB64,
    });
    const mobKeys = await deriveDirectionalKeys({
      roomId: 'audit-room',
      myPrivateKeyPkcs8B64: mob.privateKeyPkcs8B64,
      myPublicKeyB64: mob.publicKeyB64,
      peerPublicKeyB64: desk.publicKeyB64,
    });

    const env = await encryptJson({
      key: deskKeys.d2mKey,
      roomId: 'audit-room',
      fromDeviceId: 'd1',
      toDeviceId: 'm1',
      direction: 'd2m',
      seq: 1,
      payload: { secretPrompt: 'check audit' },
    });
    expect(JSON.stringify(env)).not.toContain('check audit');

    const replay = new ReplayWindow(64);
    replay.assertAndMark(1);
    expect(() => replay.assertAndMark(1)).toThrow();
    await expect(
      decryptJson({ key: mobKeys.d2mKey, envelope: { ...env, seq: 2 } })
    ).rejects.toThrow();
  });

  it('verifies Passkey/PIN gate, expired session lockout, forbidden actions, destructive rules, and offline banner', async () => {
    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl: 'wss://relay.multigravity.app',
      roomId: 'room-audit',
      desktopId: 'd1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken: toBase64Url(randomBytes(32)),
      expiresAt: Date.now() + 60_000,
    });
    const storage = createMemoryStorage();
    const t0 = Date.now();
    const { record } = await ingestPairingUrl({
      url,
      deviceLabel: 'Audit Device',
      storage,
      now: t0,
      sessionTtlMs: 60_000,
    });

    const auth = new PwaAuthManager({ storage });
    await auth.init();
    await auth.configurePin('9012', 60_000, t0);
    auth.lock();
    expect(() => auth.assertDataAccessAllowed(record, t0 + 100)).toThrow();
    expect(auth.getStatus(record, t0 + 120_000)).toBe('expired');

    for (const forbidden of [
      'accounts:add',
      'accounts:remove',
      'accounts:reauth',
      'folders:read_outside_root',
      'devices:pair',
      'settings:update_security',
      'approval:skip',
    ]) {
      expect(ALLOWED_REMOTE_ACTIONS.has(forbidden)).toBe(false);
    }

    expect(assessRemotePromptRisk('rm -rf /tmp/x').risky).toBe(true);
    expect(assessRemotePromptRisk('cat ~/.ssh/id_rsa').risky).toBe(true);

    const banner = formatDesktopStatusBanner({
      socketState: 'connected',
      desktopOnline: false,
      lastSeenDesktopAt: t0,
      revoked: false,
      error: null,
    });
    expect(banner.tone).toBe('offline');
    expect(banner.text).toContain('Desktop offline (last seen');
  });
});
