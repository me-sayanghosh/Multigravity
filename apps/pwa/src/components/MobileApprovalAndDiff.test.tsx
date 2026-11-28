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
import type { ChangeSet } from '@multigravity/shared';
import { createMemoryStorage, ingestPairingUrl, loadPairingSession } from '../lib/pairingStore';
import { PwaRelayClient, type WebSocketLike } from '../lib/relayClient';
import { MobileApprovalBanner } from './MobileApprovalBanner';
import { MobileDiffReviewScreen } from './MobileDiffReviewScreen';

describe('PWA Remote Approval & Diff Review Screens (Step 102)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('renders pending approval alertdialog and mobile diff review screen cleanly', () => {
    const apHtml = renderToStaticMarkup(
      <MobileApprovalBanner
        approvals={[
          {
            id: 'ap-1',
            accountId: 'a1',
            taskId: 't1',
            title: 'Run database migration',
            kind: 'execute',
            riskLevel: 'high',
            commandOrPath: 'npm run migrate',
            createdAt: 1,
          },
        ]}
        onRespond={() => {}}
      />
    );
    expect(apHtml).toContain('Approval Needed');
    expect(apHtml).toContain('Run database migration');
    expect(apHtml).toContain('npm run migrate');
    expect(apHtml).toContain('Approve');
    expect(apHtml).toContain('Deny');

    const cs: ChangeSet = {
      id: 'cs-1',
      taskId: 't1',
      files: [{ path: 'src/index.ts', status: 'modified', additions: 1, deletions: 1 }],
      diff: 'diff --git a/src/index.ts b/src/index.ts\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-const a = 1;\n+const a = 2;',
      reviewState: 'pending',
      reviewComment: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const diffHtml = renderToStaticMarkup(
      <MobileDiffReviewScreen
        taskTitle="Update config"
        changeSet={cs}
        onRefresh={() => {}}
        onReview={() => {}}
      />
    );
    expect(diffHtml).toContain('Diff: Update config');
    expect(diffHtml).toContain('src/index.ts (+1 -1)');
    expect(diffHtml).toContain('+const a = 2;');
    expect(diffHtml).toContain('Approve &amp; Apply');
  });

  it('dispatches respond_approval and review_diff RPCs through E2EE relay', async () => {
    const desktopEcdh = await generateEcdhKeyPair();
    const desktopSign = await generateSigningKeyPair();
    const server = http.createServer();
    const wss = new WebSocketServer({ server });
    const actions: Array<{ action: string; payload: Record<string, unknown> }> = [];
    let deskKeys: Awaited<ReturnType<typeof deriveDirectionalKeys>> | null = null;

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
        if (msg.type === 'relay_frame' && deskKeys) {
          const env = msg as unknown as EncryptedEnvelope;
          const dec = await decryptJson<{
            requestId: string;
            action: string;
            payload: Record<string, unknown>;
          }>({ key: deskKeys.m2dKey, envelope: env });
          actions.push({ action: dec.action, payload: dec.payload });
          const reply = await encryptJson({
            key: deskKeys.d2mKey,
            roomId: env.roomId,
            fromDeviceId: 'desk-1',
            toDeviceId: env.fromDeviceId,
            direction: 'd2m',
            seq: actions.length,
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
    const relayUrl = `ws://127.0.0.1:${(server.address() as { port: number }).port}`;
    cleanups.push(() => new Promise((res) => wss.close(() => server.close(() => res()))));

    const url = buildPairingUrl('https://remote.multigravity.app', {
      relayUrl,
      roomId: 'room-ap',
      desktopId: 'desk-1',
      desktopX25519Pub: desktopEcdh.publicKeyB64,
      desktopEd25519Pub: desktopSign.publicKeyB64,
      pairToken: toBase64Url(randomBytes(32)),
      expiresAt: Date.now() + 60_000,
    });
    const storage = createMemoryStorage();
    await ingestPairingUrl({ url, deviceLabel: 'Phone', storage });
    const session = (await loadPairingSession(storage))!;

    deskKeys = await deriveDirectionalKeys({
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

    const t0 = Date.now();
    while (!client.getStatus().desktopOnline && Date.now() - t0 < 2000) {
      await new Promise((r) => setTimeout(r, 10));
    }

    await client.callRpc('respond_approval', { approvalId: 'ap-1', approved: true });
    await client.callRpc('review_diff', { changeSetId: 'cs-1', decision: 'approved' });
    expect(actions.map((a) => a.action)).toEqual(['respond_approval', 'review_diff']);
  });
});
