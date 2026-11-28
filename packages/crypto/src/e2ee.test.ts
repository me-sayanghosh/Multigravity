import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildPairingUrl,
  createPairingProof,
  CryptoError,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  fromBase64Url,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  parsePairingUrl,
  randomBytes,
  ReplayWindow,
  signMessage,
  toBase64Url,
  utf8Encode,
  verifyPairingProof,
  verifySignature,
} from './index.js';

describe('@multigravity/crypto E2EE library (Step 089)', () => {
  it('derives identical directional AES-256-GCM keys and detects ciphertext/header tampering', async () => {
    const desktopEcdh = await generateEcdhKeyPair();
    const mobileEcdh = await generateEcdhKeyPair();

    const desktopKeys = await deriveDirectionalKeys({
      roomId: 'room-1',
      myPrivateKeyPkcs8B64: desktopEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: desktopEcdh.publicKeyB64,
      peerPublicKeyB64: mobileEcdh.publicKeyB64,
    });

    const mobileKeys = await deriveDirectionalKeys({
      roomId: 'room-1',
      myPrivateKeyPkcs8B64: mobileEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: mobileEcdh.publicKeyB64,
      peerPublicKeyB64: desktopEcdh.publicKeyB64,
    });

    const envelope = await encryptJson({
      key: desktopKeys.d2mKey,
      roomId: 'room-1',
      fromDeviceId: 'desktop-1',
      toDeviceId: 'mobile-1',
      direction: 'd2m',
      seq: 1,
      payload: { kind: 'event', event: 'task_update', data: { title: 'Secret PR diff' } },
    });

    const decrypted = await decryptJson<{ event: string; data: { title: string } }>({
      key: mobileKeys.d2mKey,
      envelope,
    });
    expect(decrypted.event).toBe('task_update');
    expect(decrypted.data.title).toBe('Secret PR diff');

    // Wrong directional key (using m2d to decrypt d2m) must fail
    await expect(decryptJson({ key: mobileKeys.m2dKey, envelope })).rejects.toThrowError(
      CryptoError
    );

    // Tampered ciphertext must fail
    const badCt = fromBase64Url(envelope.ciphertext);
    badCt[0] = (badCt[0] ?? 0) ^ 0xff;
    await expect(
      decryptJson({
        key: mobileKeys.d2mKey,
        envelope: { ...envelope, ciphertext: toBase64Url(badCt) },
      })
    ).rejects.toThrowError(CryptoError);

    // Tampered AAD header (toDeviceId/seq) must fail
    await expect(
      decryptJson({
        key: mobileKeys.d2mKey,
        envelope: { ...envelope, seq: 2 },
      })
    ).rejects.toThrowError(CryptoError);
    await expect(
      decryptJson({
        key: mobileKeys.d2mKey,
        envelope: { ...envelope, toDeviceId: 'attacker-device' },
      })
    ).rejects.toThrowError(CryptoError);
  });

  it('rejects replayed and stale sequence numbers while permitting bounded out-of-order frames', () => {
    const window = new ReplayWindow(64);
    window.assertAndMark(1);
    window.assertAndMark(5);
    window.assertAndMark(3); // out-of-order within window succeeds

    expect(() => window.assertAndMark(5)).toThrowError(/Duplicate sequence/);
    expect(() => window.assertAndMark(3)).toThrowError(/Duplicate sequence/);
    expect(() => window.assertAndMark(0)).toThrowError(/positive integer/);

    window.assertAndMark(100);
    expect(() => window.assertAndMark(10)).toThrowError(/outside replay window/);
  });

  it('verifies Ed25519 signatures and QR pairing bundle + proof verification', async () => {
    const desktopSign = await generateSigningKeyPair();
    const desktopEcdh = await generateEcdhKeyPair();
    const mobileSign = await generateSigningKeyPair();
    const mobileEcdh = await generateEcdhKeyPair();
    const pairToken = toBase64Url(randomBytes(32));

    const sig = await signMessage(desktopSign.privateKeyPkcs8B64, utf8Encode('hello'));
    expect(await verifySignature(desktopSign.publicKeyB64, sig, utf8Encode('hello'))).toBe(true);
    expect(await verifySignature(desktopSign.publicKeyB64, sig, utf8Encode('tampered'))).toBe(
      false
    );

    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl: 'wss://relay.multigravity.app',
      roomId: 'room-abc',
      desktopId: 'desk-1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken,
      expiresAt: Date.now() + 60_000,
    });

    // Secrets are strictly in #fragment, never in URL query/pathname
    const parsedUrl = new URL(url);
    expect(parsedUrl.search).toBe('');
    expect(parsedUrl.hash).toContain(pairToken);

    const parsed = parsePairingUrl(url);
    expect(parsed.pairToken).toBe(pairToken);

    const proof = await createPairingProof({
      roomId: parsed.roomId,
      desktopId: parsed.desktopId,
      mobileId: 'mob-1',
      deviceLabel: 'iPhone 16',
      mobileX25519Pub: mobileEcdh.publicKeyB64,
      mobileEd25519Pub: mobileSign.publicKeyB64,
      mobileEd25519Priv: mobileSign.privateKeyPkcs8B64,
      pairToken: parsed.pairToken,
    });

    expect(await verifyPairingProof(proof, pairToken)).toBe(true);
    expect(await verifyPairingProof(proof, toBase64Url(randomBytes(32)))).toBe(false);
  });

  it('maintains cross-runtime interoperability between WebCrypto and Node crypto primitives', async () => {
    const signKeys = await generateSigningKeyPair();
    const message = utf8Encode('cross-runtime-vector');
    const webSig = await signMessage(signKeys.privateKeyPkcs8B64, message);

    const nodePriv = crypto.createPrivateKey({
      key: Buffer.from(fromBase64Url(signKeys.privateKeyPkcs8B64)),
      format: 'der',
      type: 'pkcs8',
    });
    const nodeSig = crypto.sign(null, Buffer.from(message), nodePriv);
    expect(await verifySignature(signKeys.publicKeyB64, toBase64Url(nodeSig), message)).toBe(true);
    expect(
      crypto.verify(
        null,
        Buffer.from(message),
        crypto.createPublicKey({
          key: Buffer.concat([
            Buffer.from('302a300506032b6570032100', 'hex'),
            Buffer.from(fromBase64Url(signKeys.publicKeyB64)),
          ]),
          format: 'der',
          type: 'spki',
        }),
        Buffer.from(fromBase64Url(webSig))
      )
    ).toBe(true);
  });

  it('allows wss:// relays and private/Tailscale ws:// endpoints while rejecting insecure public ws:// URLs', async () => {
    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const baseBundle = {
      roomId: 'room-tls',
      desktopId: 'desk-tls',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken: toBase64Url(randomBytes(32)),
      expiresAt: Date.now() + 60_000,
    };

    const tsUrl = buildPairingUrl('https://remote.multigravity.app', {
      ...baseBundle,
      relayUrl: 'ws://100.64.12.5:8787',
    });
    expect(parsePairingUrl(tsUrl).relayUrl).toBe('ws://100.64.12.5:8787');

    const insecureUrl = buildPairingUrl('https://remote.multigravity.app', {
      ...baseBundle,
      relayUrl: 'ws://relay.public.example.com',
    });
    expect(() => parsePairingUrl(insecureUrl)).toThrowError(/Unencrypted ws:\/\//);
  });
});
