import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import WsWebSocket, { WebSocketServer } from 'ws';
import {
  buildPairingUrl,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  randomBytes,
  toBase64Url,
} from '@multigravity/crypto';
import { createMemoryStorage, ingestPairingUrl, loadPairingSession } from './pairingStore';
import { formatDesktopStatusBanner, PwaRelayClient, type WebSocketLike } from './relayClient';

function startMockRelay(): Promise<{
  url: string;
  sendToMobile: (mobileId: string, payload: unknown) => void;
  dropMobileSockets: () => void;
  close: () => Promise<void>;
}> {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    const wss = new WebSocketServer({ server });
    const mobiles = new Map<string, WsWebSocket>();

    wss.on('connection', (ws) => {
      let registeredMobile: string | null = null;
      ws.on('message', (d) => {
        const msg = JSON.parse(d.toString('utf8')) as Record<string, unknown>;
        if (msg.type === 'register' && msg.role === 'mobile') {
          registeredMobile = String(msg.deviceId);
          mobiles.set(registeredMobile, ws);
          ws.send(
            JSON.stringify({
              type: 'registered',
              roomId: msg.roomId,
              deviceId: registeredMobile,
              desktopOnline: false,
              lastSeenDesktopAt: 1_700_000_000_000,
            })
          );
        }
      });
      ws.on('close', () => {
        if (registeredMobile) mobiles.delete(registeredMobile);
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('bind error'));
        return;
      }
      resolve({
        url: `ws://127.0.0.1:${addr.port}`,
        sendToMobile: (mobileId, payload) => {
          mobiles.get(mobileId)?.send(JSON.stringify(payload));
        },
        dropMobileSockets: () => {
          for (const ws of mobiles.values()) ws.close();
        },
        close: () =>
          new Promise((res) => {
            for (const ws of mobiles.values()) ws.terminate();
            wss.close(() => server.close(() => res()));
          }),
      });
    });
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 2500): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for relay client condition');
}

describe('PwaRelayClient auto-reconnect & desktop offline/online state (Step 099)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('tracks desktop offline last-seen banner, online presence, reconnect recovery, and encrypted push events', async () => {
    const relay = await startMockRelay();
    cleanups.push(() => relay.close());

    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl: relay.url,
      roomId: 'room-pwa-relay',
      desktopId: 'desk-1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken: toBase64Url(randomBytes(32)),
      expiresAt: Date.now() + 60_000,
    });

    const storage = createMemoryStorage();
    await ingestPairingUrl({ url, deviceLabel: 'Test Phone', storage });
    const session = (await loadPairingSession(storage))!;

    const client = new PwaRelayClient({
      record: session.record,
      keys: session.keys,
      baseReconnectMs: 40,
      maxReconnectMs: 120,
      wsFactory: (u) => new WsWebSocket(u) as unknown as WebSocketLike,
    });
    cleanups.push(async () => client.disconnect());

    const events: string[] = [];
    client.onEvent((ev) => {
      if (ev.event) events.push(ev.event);
    });

    client.connect();

    // Wait for initial 'registered' with desktopOnline: false -> shows Desktop offline banner
    await waitFor(
      () =>
        client.getStatus().socketState === 'connected' &&
        client.getStatus().lastSeenDesktopAt === 1_700_000_000_000
    );
    const offlineBanner = formatDesktopStatusBanner(client.getStatus());
    expect(offlineBanner.tone).toBe('offline');
    expect(offlineBanner.text).toContain('Desktop offline (last seen');

    // Simulate desktop coming online
    relay.sendToMobile(session.record.mobileId, {
      type: 'presence',
      roomId: session.record.roomId,
      desktopOnline: true,
      lastSeenDesktopAt: Date.now(),
    });
    await waitFor(() => client.getStatus().desktopOnline);
    expect(formatDesktopStatusBanner(client.getStatus()).tone).toBe('online');

    // Drop WebSocket connection and verify auto-reconnect recovers cleanly
    relay.dropMobileSockets();
    await waitFor(() => client.getStatus().socketState === 'disconnected');
    await waitFor(() => client.getStatus().socketState === 'connected');

    // Desktop sends encrypted E2EE event after reconnect
    const deskKeys = await deriveDirectionalKeys({
      roomId: session.record.roomId,
      myPrivateKeyPkcs8B64: desktopEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: desktopEcdh.publicKeyB64,
      peerPublicKeyB64: session.record.mobileX25519.publicKeyB64,
    });
    const pushEnv = await encryptJson({
      key: deskKeys.d2mKey,
      roomId: session.record.roomId,
      fromDeviceId: 'desk-1',
      toDeviceId: session.record.mobileId,
      direction: 'd2m',
      seq: 1,
      payload: { kind: 'event', event: 'task:updated', data: { id: 't1' }, emittedAt: Date.now() },
    });
    relay.sendToMobile(session.record.mobileId, pushEnv);
    await waitFor(() => events.includes('task:updated'));
    expect(events).toContain('task:updated');

    // Forged unauthenticated frame with huge seq and wrong-direction frame must not poison ReplayWindow
    relay.sendToMobile(session.record.mobileId, {
      type: 'relay_frame',
      roomId: session.record.roomId,
      fromDeviceId: 'desk-1',
      toDeviceId: session.record.mobileId,
      direction: 'd2m',
      seq: 999_999,
      nonce: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'AAAA',
      tag: 'AAAAAAAAAAAAAAAAAAAAAA',
    });
    relay.sendToMobile(session.record.mobileId, {
      type: 'relay_frame',
      roomId: session.record.roomId,
      fromDeviceId: 'desk-1',
      toDeviceId: session.record.mobileId,
      direction: 'm2d',
      seq: 999_998,
      nonce: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'AAAA',
      tag: 'AAAAAAAAAAAAAAAAAAAAAA',
    });

    const nextPushEnv = await encryptJson({
      key: deskKeys.d2mKey,
      roomId: session.record.roomId,
      fromDeviceId: 'desk-1',
      toDeviceId: session.record.mobileId,
      direction: 'd2m',
      seq: 2,
      payload: {
        kind: 'event',
        event: 'task:done-after-tamper',
        data: { id: 't2' },
        emittedAt: Date.now(),
      },
    });
    relay.sendToMobile(session.record.mobileId, nextPushEnv);
    await waitFor(() => events.includes('task:done-after-tamper'));
    expect(events).toContain('task:done-after-tamper');
  });
});
