import { describe, expect, it } from 'vitest';
import {
  buildPairingUrl,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  randomBytes,
  toBase64Url,
  verifyPairingProof,
} from '@multigravity/crypto';
import {
  clearPairingSession,
  createMemoryStorage,
  ingestPairingUrl,
  loadPairingSession,
} from './pairingStore';

describe('PWA pairing ingestion & WebCrypto key persistence (Step 097)', () => {
  it('ingests QR URL fragment, persists WebCrypto keys, and decrypts vectors from @multigravity/crypto', async () => {
    const storage = createMemoryStorage();
    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const pairToken = toBase64Url(randomBytes(32));

    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl: 'wss://relay.multigravity.app',
      roomId: 'room-pwa-1',
      desktopId: 'desk-host-1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken,
      expiresAt: Date.now() + 60_000,
    });

    const ingested = await ingestPairingUrl({
      url,
      deviceLabel: 'Sayan Pixel 9',
      storage,
    });
    expect(ingested.record.deviceLabel).toBe('Sayan Pixel 9');
    expect(ingested.record.roomId).toBe('room-pwa-1');
    expect(await verifyPairingProof(ingested.proof, pairToken)).toBe(true);

    // Reload from persisted storage (simulates PWA relaunch)
    const reloaded = await loadPairingSession(storage);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.record.mobileId).toBe(ingested.record.mobileId);

    // Encrypt on Desktop -> decrypt on reloaded PWA session using WebCrypto keys
    const desktopKeys = await deriveDirectionalKeys({
      roomId: 'room-pwa-1',
      myPrivateKeyPkcs8B64: desktopEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: desktopEcdh.publicKeyB64,
      peerPublicKeyB64: reloaded!.record.mobileX25519.publicKeyB64,
    });

    const envelope = await encryptJson({
      key: desktopKeys.d2mKey,
      roomId: 'room-pwa-1',
      fromDeviceId: 'desk-host-1',
      toDeviceId: reloaded!.record.mobileId,
      direction: 'd2m',
      seq: 1,
      payload: { kind: 'snapshot', accounts: [{ id: 'a1', label: 'Work Pro' }] },
    });

    reloaded!.replay.assertAndMark(envelope.seq);
    const decrypted = await decryptJson<{ kind: string; accounts: Array<{ label: string }> }>({
      key: reloaded!.keys.d2mKey,
      envelope,
    });
    expect(decrypted.kind).toBe('snapshot');
    expect(decrypted.accounts[0]?.label).toBe('Work Pro');

    await clearPairingSession(storage);
    expect(await loadPairingSession(storage)).toBeNull();
  });
});
