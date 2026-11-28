import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import {
  createPairingProof,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  parsePairingUrl,
  type EncryptedEnvelope,
} from '@multigravity/crypto';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { RemoteBridge } from './remote-bridge.js';

function startTestRelay(): Promise<{
  url: string;
  observedFrames: Record<string, unknown>[];
  close: () => Promise<void>;
}> {
  return new Promise((resolve, reject) => {
    const httpServer = http.createServer();
    const wss = new WebSocketServer({ server: httpServer });
    const clients = new Map<string, WebSocket>();
    const observedFrames: Record<string, unknown>[] = [];

    wss.on('connection', (ws) => {
      let registeredId: string | null = null;
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString('utf8')) as Record<string, unknown>;
        observedFrames.push(msg);
        if (msg.type === 'register') {
          registeredId = String(msg.deviceId);
          clients.set(registeredId, ws);
          ws.send(
            JSON.stringify({
              type: 'registered',
              roomId: msg.roomId,
              deviceId: registeredId,
              desktopOnline: true,
              lastSeenDesktopAt: Date.now(),
            })
          );
          return;
        }
        if (msg.type === 'relay_frame') {
          const target = clients.get(String(msg.toDeviceId));
          if (target && target.readyState === WebSocket.OPEN) {
            target.send(JSON.stringify(msg));
          }
        }
      });
      ws.on('close', () => {
        if (registeredId) clients.delete(registeredId);
      });
    });

    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind test relay'));
        return;
      }
      resolve({
        url: `ws://127.0.0.1:${addr.port}`,
        observedFrames,
        close: () =>
          new Promise((res) => {
            for (const c of clients.values()) c.terminate();
            wss.close(() => httpServer.close(() => res()));
          }),
      });
    });
  });
}

async function waitFor<T>(fn: () => T | undefined, timeoutMs = 2500): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = fn();
    if (val !== undefined) return val;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for condition');
}

describe('RemoteBridge outbound E2EE bridge (Step 093)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('connects outbound-only to relay, pairs via QR fragment, and streams encrypted AppEventBus events', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-remote-bridge-'));
    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });
    const bridge = new RemoteBridge({
      core,
      pairedDevices: core.pairedDevices,
      db: core.conn.db,
    });
    const relay = await startTestRelay();

    cleanups.push(async () => {
      await bridge.stop();
      await core.shutdown();
      await relay.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    await bridge.connect(relay.url);
    expect(bridge.isConnected()).toBe(true);

    const ticket = await bridge.createPairingSession({ relayUrl: relay.url });
    const parsed = parsePairingUrl(ticket.pairingUrl);

    // Simulate mobile PWA side
    const mobileEcdh = await generateEcdhKeyPair();
    const mobileSign = await generateSigningKeyPair();
    const mobileId = 'mobile-iphone-1';

    const mobileKeys = await deriveDirectionalKeys({
      roomId: parsed.roomId,
      myPrivateKeyPkcs8B64: mobileEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: mobileEcdh.publicKeyB64,
      peerPublicKeyB64: parsed.desktopX25519Pub,
    });

    const mobileReceived: Record<string, unknown>[] = [];
    const mobileWs = new WebSocket(parsed.relayUrl);
    await new Promise<void>((res) => mobileWs.once('open', () => res()));
    mobileWs.on('message', (d) =>
      mobileReceived.push(JSON.parse(d.toString('utf8')) as Record<string, unknown>)
    );
    mobileWs.send(
      JSON.stringify({
        type: 'register',
        roomId: parsed.roomId,
        deviceId: mobileId,
        role: 'mobile',
        protocolVersion: 1,
      })
    );
    await waitFor(() => mobileReceived.find((m) => m.type === 'registered'));

    const proof = await createPairingProof({
      roomId: parsed.roomId,
      desktopId: parsed.desktopId,
      mobileId,
      deviceLabel: 'Sayan iPhone',
      mobileX25519Pub: mobileEcdh.publicKeyB64,
      mobileEd25519Pub: mobileSign.publicKeyB64,
      mobileEd25519Priv: mobileSign.privateKeyPkcs8B64,
      pairToken: parsed.pairToken,
    });

    const pairEnv = await encryptJson({
      key: mobileKeys.m2dKey,
      roomId: parsed.roomId,
      fromDeviceId: mobileId,
      toDeviceId: parsed.desktopId,
      direction: 'm2d',
      seq: 1,
      payload: { kind: 'pair_request', proof },
    });
    mobileWs.send(JSON.stringify({ ...pairEnv, senderPub: mobileEcdh.publicKeyB64 }));

    const confirmFrame = (await waitFor(() =>
      mobileReceived.find((m) => m.type === 'relay_frame' && m.seq === 1)
    )) as unknown as EncryptedEnvelope;
    const confirmed = await decryptJson<{ kind: string; deviceId: string }>({
      key: mobileKeys.d2mKey,
      envelope: confirmFrame,
    });
    expect(confirmed).toMatchObject({ kind: 'pair_confirmed', deviceId: mobileId });
    expect(core.pairedDevices.getById(mobileId)?.label).toBe('Sayan iPhone');

    // Trigger AppCore state change -> AppEventBus -> encrypted push frame over relay
    const account = await core.addAccount('Work Account');
    const eventFrame = (await waitFor(() =>
      mobileReceived.find((m) => m.type === 'relay_frame' && Number(m.seq) >= 2)
    )) as unknown as EncryptedEnvelope;
    const decryptedEvent = await decryptJson<{ kind: string; event: string }>({
      key: mobileKeys.d2mKey,
      envelope: eventFrame,
    });
    expect(decryptedEvent.kind).toBe('event');

    // Step 102 verification: risky engine prompt triggers permission_request, remote responds -> engine resumes to completion
    adapter.requirePermissionOnPrompt = true;
    const task = await core.createTask({
      accountId: account.id,
      title: 'Approval Resume Test',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });
    const promptPromise = core.sendPrompt(task.id, 'Execute risky test');
    await waitFor(() => core.approvals.listPending()[0]);
    const pendingApproval = core.approvals.listPending()[0]!;

    mobileWs.send(
      JSON.stringify(
        await encryptJson({
          key: mobileKeys.m2dKey,
          roomId: parsed.roomId,
          fromDeviceId: mobileId,
          toDeviceId: parsed.desktopId,
          direction: 'm2d',
          seq: 2,
          payload: {
            kind: 'rpc_request',
            requestId: 'req-approve-1',
            action: 'respond_approval',
            payload: { approvalId: pendingApproval.id, approved: true },
          },
        })
      )
    );

    await promptPromise;
    expect(core.approvals.listPending()).toHaveLength(0);
    expect(core.tasks.getById(task.id)?.state).toBe('done');

    // Verify relay never saw plaintext labels/secrets
    const relayDump = JSON.stringify(relay.observedFrames);
    expect(relayDump).not.toContain('Work Account');
    expect(relayDump).not.toContain('Sayan iPhone');
    expect(relayDump).not.toContain(parsed.pairToken);

    mobileWs.close();
  });

  it('persists and restores relay/direct settings on startup across AppCore restarts', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-remote-restore-'));
    const relay = await startTestRelay();

    const core1 = new AppCore({
      dataDir,
      adapter: new MockEngineAdapter(),
      confirmRemoteCommand: async () => false,
    });
    cleanups.push(async () => {
      await core1.shutdown();
      await relay.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    core1.updateSettings({
      remoteRelayUrl: relay.url,
      remoteDirectHost: '127.0.0.1',
    });
    await core1.restoreRemoteConnections();
    expect(core1.remoteBridge.isConnected()).toBe(true);
    expect(core1.remoteBridge.getRelayUrl()).toBe(relay.url);
    expect(core1.remoteBridge.getDirectEndpoint()).toContain('ws://127.0.0.1:');

    await core1.shutdown();

    const core2 = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    cleanups.push(() => core2.shutdown());
    expect(core2.getSettings().remoteRelayUrl).toBe(relay.url);
    expect(core2.getSettings().remoteDirectHost).toBe('127.0.0.1');
  });
});
