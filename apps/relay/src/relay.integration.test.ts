import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  buildPairingUrl,
  createPairingProof,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  parsePairingUrl,
  randomBytes,
  ReplayWindow,
  toBase64Url,
  verifyPairingProof,
  type EncryptedEnvelope,
} from '@multigravity/crypto';
import { createRelayServer, type RelayServer } from './index.js';

interface WireClient {
  ws: WebSocket;
  messages: Record<string, unknown>[];
  closedCodes: number[];
}

function connectClient(url: string): Promise<WireClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: Record<string, unknown>[] = [];
    const closedCodes: number[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString('utf8')) as Record<string, unknown>);
    });
    ws.on('close', (code) => {
      closedCodes.push(code);
    });
    ws.once('open', () => resolve({ ws, messages, closedCodes }));
    ws.once('error', reject);
  });
}

async function waitForMsg(
  messages: Record<string, unknown>[],
  predicate: (m: Record<string, unknown>) => boolean,
  timeoutMs = 2000
): Promise<Record<string, unknown>> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const match = messages.find(predicate);
    if (match) return match;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Timed out waiting for relay message. Got: ${JSON.stringify(messages)}`);
}

describe('RelayServer end-to-end E2EE integration (Step 091)', () => {
  const servers: RelayServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
  });

  it('completes E2EE QR pairing handshake and encrypted RPC forwarding under 2s latency', async () => {
    const server = createRelayServer();
    servers.push(server);
    const info = await server.start();

    const roomId = 'room-e2e-1';
    const desktopId = 'desktop-host-1';
    const mobileId = 'mobile-phone-1';

    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const mobileEcdh = await generateEcdhKeyPair();
    const mobileSign = await generateSigningKeyPair();
    const pairToken = toBase64Url(randomBytes(32));

    const qrUrl = buildPairingUrl('https://pwa.local', {
      relayUrl: info.url,
      roomId,
      desktopId,
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken,
      expiresAt: Date.now() + 60_000,
    });
    const parsedBundle = parsePairingUrl(qrUrl);

    const desktopClient = await connectClient(parsedBundle.relayUrl);
    desktopClient.ws.send(
      JSON.stringify({
        type: 'register',
        roomId,
        deviceId: desktopId,
        role: 'desktop',
        protocolVersion: 1,
      })
    );
    await waitForMsg(desktopClient.messages, (m) => m.type === 'registered');

    const mobileClient = await connectClient(parsedBundle.relayUrl);
    mobileClient.ws.send(
      JSON.stringify({
        type: 'register',
        roomId,
        deviceId: mobileId,
        role: 'mobile',
        protocolVersion: 1,
      })
    );
    const mobileReg = await waitForMsg(mobileClient.messages, (m) => m.type === 'registered');
    expect(mobileReg.desktopOnline).toBe(true);

    // Derive E2EE keys independently
    const mobileKeys = await deriveDirectionalKeys({
      roomId,
      myPrivateKeyPkcs8B64: mobileEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: mobileEcdh.publicKeyB64,
      peerPublicKeyB64: parsedBundle.desktopX25519Pub,
    });
    const proof = await createPairingProof({
      roomId,
      desktopId,
      mobileId,
      deviceLabel: 'Pixel 9',
      mobileX25519Pub: mobileEcdh.publicKeyB64,
      mobileEd25519Pub: mobileSign.publicKeyB64,
      mobileEd25519Priv: mobileSign.privateKeyPkcs8B64,
      pairToken: parsedBundle.pairToken,
    });

    const t0 = performance.now();
    const pairEnvelope = await encryptJson({
      key: mobileKeys.m2dKey,
      roomId,
      fromDeviceId: mobileId,
      toDeviceId: desktopId,
      direction: 'm2d',
      seq: 1,
      payload: { kind: 'pair_request', proof },
    });
    mobileClient.ws.send(JSON.stringify(pairEnvelope));

    const relayedToDesktop = (await waitForMsg(
      desktopClient.messages,
      (m) => m.type === 'relay_frame' && m.seq === 1
    )) as unknown as EncryptedEnvelope;

    const desktopKeys = await deriveDirectionalKeys({
      roomId,
      myPrivateKeyPkcs8B64: desktopEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: desktopEcdh.publicKeyB64,
      peerPublicKeyB64: mobileEcdh.publicKeyB64,
    });
    const desktopReplay = new ReplayWindow();
    desktopReplay.assertAndMark(relayedToDesktop.seq);
    const decryptedPair = await decryptJson<{ kind: string; proof: typeof proof }>({
      key: desktopKeys.m2dKey,
      envelope: relayedToDesktop,
    });
    expect(decryptedPair.kind).toBe('pair_request');
    expect(await verifyPairingProof(decryptedPair.proof, pairToken)).toBe(true);

    // Desktop sends encrypted pair_confirmed back to mobile
    const confirmEnvelope = await encryptJson({
      key: desktopKeys.d2mKey,
      roomId,
      fromDeviceId: desktopId,
      toDeviceId: mobileId,
      direction: 'd2m',
      seq: 1,
      payload: { kind: 'pair_confirmed', sessionExpiresAt: Date.now() + 86_400_000 },
    });
    desktopClient.ws.send(JSON.stringify(confirmEnvelope));

    const relayedToMobile = (await waitForMsg(
      mobileClient.messages,
      (m) => m.type === 'relay_frame' && m.seq === 1
    )) as unknown as EncryptedEnvelope;
    const mobileReplay = new ReplayWindow();
    mobileReplay.assertAndMark(relayedToMobile.seq);
    const confirmed = await decryptJson<{ kind: string }>({
      key: mobileKeys.d2mKey,
      envelope: relayedToMobile,
    });
    const elapsedMs = performance.now() - t0;

    expect(confirmed.kind).toBe('pair_confirmed');
    expect(elapsedMs).toBeLessThan(2000);

    desktopClient.ws.close();
    mobileClient.ws.close();
  });

  it('tracks desktop presence across disconnect/reconnect and disconnects revoked mobile sockets', async () => {
    const server = createRelayServer();
    servers.push(server);
    const info = await server.start();
    const roomId = 'room-reconnect';

    const desktop1 = await connectClient(info.url);
    desktop1.ws.send(
      JSON.stringify({
        type: 'register',
        roomId,
        deviceId: 'desk-1',
        role: 'desktop',
        protocolVersion: 1,
      })
    );
    await waitForMsg(desktop1.messages, (m) => m.type === 'registered');

    const mobile = await connectClient(info.url);
    mobile.ws.send(
      JSON.stringify({
        type: 'register',
        roomId,
        deviceId: 'mob-1',
        role: 'mobile',
        protocolVersion: 1,
      })
    );
    await waitForMsg(mobile.messages, (m) => m.type === 'registered' && m.desktopOnline === true);

    // Lateral mobile-to-mobile frame blocked
    mobile.ws.send(
      JSON.stringify({
        type: 'relay_frame',
        roomId,
        fromDeviceId: 'mob-1',
        toDeviceId: 'mob-2',
        direction: 'm2d',
        seq: 1,
        nonce: 'n',
        ciphertext: 'c',
        tag: 't',
      })
    );
    await waitForMsg(mobile.messages, (m) => m.type === 'error' && m.code === 'TARGET_OFFLINE');

    // Desktop disconnects -> mobile receives offline presence + lastSeenDesktopAt
    desktop1.ws.close();
    const offlinePresence = await waitForMsg(
      mobile.messages,
      (m) => m.type === 'presence' && m.desktopOnline === false
    );
    expect(typeof offlinePresence.lastSeenDesktopAt).toBe('number');

    // Desktop reconnects -> mobile receives online presence
    const desktop2 = await connectClient(info.url);
    desktop2.ws.send(
      JSON.stringify({
        type: 'register',
        roomId,
        deviceId: 'desk-1',
        role: 'desktop',
        protocolVersion: 1,
      })
    );
    await waitForMsg(desktop2.messages, (m) => m.type === 'registered');
    await waitForMsg(mobile.messages, (m) => m.type === 'presence' && m.desktopOnline === true);

    // Desktop revokes mobile -> mobile gets DEVICE_REVOKED and socket closes 4003
    desktop2.ws.send(
      JSON.stringify({
        type: 'revoke_device',
        roomId,
        targetDeviceId: 'mob-1',
      })
    );
    await waitForMsg(mobile.messages, (m) => m.type === 'error' && m.code === 'DEVICE_REVOKED');
    await new Promise((r) => setTimeout(r, 30));
    expect(mobile.closedCodes).toContain(4003);

    desktop2.ws.close();
  });
});
