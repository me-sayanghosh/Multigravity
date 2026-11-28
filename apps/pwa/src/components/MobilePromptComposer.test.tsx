import http from 'node:http';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import WsWebSocket, { WebSocketServer } from 'ws';
import {
  buildPairingUrl,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  randomBytes,
  toBase64Url,
  type EncryptedEnvelope,
} from '@multigravity/crypto';
import { createMemoryStorage, ingestPairingUrl, loadPairingSession } from '../lib/pairingStore';
import { PwaRelayClient, type WebSocketLike } from '../lib/relayClient';
import { FALLBACK_REMOTE_MODELS, MobilePromptComposer } from './MobilePromptComposer';

describe('PWA MobilePromptComposer (Step 101)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('renders model/effort picker, prompt input, queue toggle, and stop control', () => {
    const html = renderToStaticMarkup(
      <MobilePromptComposer
        accountId="a1"
        activeTask={null}
        models={FALLBACK_REMOTE_MODELS}
        isRunning={false}
        onSendPrompt={() => {}}
        onStopTask={() => {}}
      />
    );

    expect(html).toContain('Gemini 4 Hydrogen');
    expect(html).toContain('Low');
    expect(html).toContain('Medium');
    expect(html).toContain('High');
    expect(html).toContain('Extra');
    expect(html).toContain('Queue Next');
    expect(html).toContain('Send');
  });

  it('delivers send_prompt and stop_task RPCs through encrypted relay in under 5s', async () => {
    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const server = http.createServer();
    const wss = new WebSocketServer({ server });
    const receivedOnDesktop: Array<{ action: string; payload: Record<string, unknown> }> = [];
    let desktopKeysRef: Awaited<ReturnType<typeof deriveDirectionalKeys>> | null = null;

    wss.on('connection', (ws) => {
      ws.on('message', async (raw) => {
        const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
        if (msg.type === 'register') {
          ws.send(
            JSON.stringify({
              type: 'registered',
              roomId: msg.roomId,
              deviceId: msg.deviceId,
              desktopOnline: true,
              lastSeenDesktopAt: Date.now(),
            })
          );
          return;
        }
        if (msg.type === 'relay_frame' && desktopKeysRef) {
          const env = msg as unknown as EncryptedEnvelope;
          const dec = await decryptJson<{
            kind: string;
            requestId: string;
            action: string;
            payload: Record<string, unknown>;
          }>({ key: desktopKeysRef.m2dKey, envelope: env });
          receivedOnDesktop.push({ action: dec.action, payload: dec.payload });
          const reply = await encryptJson({
            key: desktopKeysRef.d2mKey,
            roomId: env.roomId,
            fromDeviceId: 'desk-1',
            toDeviceId: env.fromDeviceId,
            direction: 'd2m',
            seq: receivedOnDesktop.length,
            payload: {
              kind: 'rpc_response',
              requestId: dec.requestId,
              ok: true,
              data: { ok: true },
            },
          });
          ws.send(JSON.stringify(reply));
        }
      });
    });

    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const addr = server.address() as { port: number };
    const relayUrl = `ws://127.0.0.1:${addr.port}`;
    cleanups.push(
      () =>
        new Promise((res) => {
          wss.close(() => server.close(() => res()));
        })
    );

    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl,
      roomId: 'room-prompt-rt',
      desktopId: 'desk-1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken: toBase64Url(randomBytes(32)),
      expiresAt: Date.now() + 60_000,
    });
    const storage = createMemoryStorage();
    await ingestPairingUrl({ url, deviceLabel: 'Phone', storage });
    const session = (await loadPairingSession(storage))!;

    desktopKeysRef = await deriveDirectionalKeys({
      roomId: session.record.roomId,
      myPrivateKeyPkcs8B64: desktopEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: desktopEcdh.publicKeyB64,
      peerPublicKeyB64: session.record.mobileX25519.publicKeyB64,
    });

    const client = new PwaRelayClient({
      record: session.record,
      keys: session.keys,
      wsFactory: (u) => new WsWebSocket(u) as unknown as WebSocketLike,
    });
    cleanups.push(async () => client.disconnect());
    client.connect();

    const start = Date.now();
    while (!client.getStatus().desktopOnline && Date.now() - start < 2000) {
      await new Promise((r) => setTimeout(r, 10));
    }

    const t0 = performance.now();
    await client.callRpc('send_prompt', {
      accountId: 'acc-1',
      prompt: 'Fix lint warning',
      model: 'gemini-4-hydrogen',
      effort: 'high',
    });
    await client.callRpc('stop_task', { taskId: 'task-1' });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(5000);
    expect(receivedOnDesktop.map((r) => r.action)).toEqual(['send_prompt', 'stop_task']);
    expect(receivedOnDesktop[0]?.payload.prompt).toBe('Fix lint warning');
    expect(receivedOnDesktop[0]?.payload.effort).toBe('high');
  });
});
