import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
import { assessRemotePromptRisk, ALLOWED_REMOTE_ACTIONS, RemoteBridge } from './remote-bridge.js';

function startLocalRelay(): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    const wss = new WebSocketServer({ server });
    const sockets = new Map<string, WebSocket>();
    wss.on('connection', (ws) => {
      let devId: string | null = null;
      ws.on('message', (d) => {
        const msg = JSON.parse(d.toString('utf8')) as Record<string, unknown>;
        if (msg.type === 'register') {
          devId = String(msg.deviceId);
          sockets.set(devId, ws);
          ws.send(JSON.stringify({ type: 'registered', roomId: msg.roomId, deviceId: devId }));
        } else if (msg.type === 'relay_frame') {
          const target = sockets.get(String(msg.toDeviceId));
          if (target && target.readyState === WebSocket.OPEN) {
            target.send(JSON.stringify(msg));
          }
        }
      });
      ws.on('close', () => {
        if (devId) sockets.delete(devId);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('bind fail'));
        return;
      }
      resolve({
        url: `ws://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((res) => {
            for (const s of sockets.values()) s.terminate();
            wss.close(() => server.close(() => res()));
          }),
      });
    });
  });
}

async function waitFor<T>(
  fn: () => Promise<T | undefined> | T | undefined,
  timeoutMs = 2500
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val !== undefined) return val;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for condition');
}

describe('RemoteBridge Security Policy (Step 094)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('rejects all forbidden remote RPCs, out-of-root folders, skip-approval flags, and unconfirmed destructive prompts', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-remote-sec-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    const confirmMock = vi.fn().mockResolvedValue(false);
    const bridge = new RemoteBridge({
      core,
      pairedDevices: core.pairedDevices,
      db: core.conn.db,
      confirmRemoteCommand: confirmMock,
    });
    const relay = await startLocalRelay();

    cleanups.push(async () => {
      await bridge.stop();
      await core.shutdown();
      await relay.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const account = await core.addAccount('Primary Account');
    await bridge.connect(relay.url);
    const ticket = await bridge.createPairingSession({ relayUrl: relay.url });
    const parsed = parsePairingUrl(ticket.pairingUrl);

    const mobileEcdh = await generateEcdhKeyPair();
    const mobileSign = await generateSigningKeyPair();
    const mobileId = 'mobile-sec-1';
    const mobileKeys = await deriveDirectionalKeys({
      roomId: parsed.roomId,
      myPrivateKeyPkcs8B64: mobileEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: mobileEcdh.publicKeyB64,
      peerPublicKeyB64: parsed.desktopX25519Pub,
    });

    const received: Record<string, unknown>[] = [];
    const ws = new WebSocket(relay.url);
    await new Promise<void>((res) => ws.once('open', () => res()));
    ws.on('message', (d) =>
      received.push(JSON.parse(d.toString('utf8')) as Record<string, unknown>)
    );
    ws.send(
      JSON.stringify({
        type: 'register',
        roomId: parsed.roomId,
        deviceId: mobileId,
        role: 'mobile',
        protocolVersion: 1,
      })
    );
    await waitFor(() => received.find((m) => m.type === 'registered'));

    let seq = 1;
    const proof = await createPairingProof({
      roomId: parsed.roomId,
      desktopId: parsed.desktopId,
      mobileId,
      deviceLabel: 'Test Phone',
      mobileX25519Pub: mobileEcdh.publicKeyB64,
      mobileEd25519Pub: mobileSign.publicKeyB64,
      mobileEd25519Priv: mobileSign.privateKeyPkcs8B64,
      pairToken: parsed.pairToken,
    });
    ws.send(
      JSON.stringify({
        ...(await encryptJson({
          key: mobileKeys.m2dKey,
          roomId: parsed.roomId,
          fromDeviceId: mobileId,
          toDeviceId: parsed.desktopId,
          direction: 'm2d',
          seq: seq++,
          payload: { kind: 'pair_request', proof },
        })),
        senderPub: mobileEcdh.publicKeyB64,
      })
    );
    await waitFor(() => received.find((m) => m.type === 'relay_frame' && m.seq === 1));

    const sendRpc = async (
      action: string,
      payload: Record<string, unknown> = {}
    ): Promise<{ ok: boolean; errorCode?: string; data?: unknown }> => {
      const requestId = `req-${seq}`;
      const env = await encryptJson({
        key: mobileKeys.m2dKey,
        roomId: parsed.roomId,
        fromDeviceId: mobileId,
        toDeviceId: parsed.desktopId,
        direction: 'm2d',
        seq: seq++,
        payload: { kind: 'rpc_request', requestId, action, payload },
      });
      ws.send(JSON.stringify(env));
      const matched = await waitFor(async () => {
        const frames = received.filter(
          (m) => m.type === 'relay_frame'
        ) as unknown as EncryptedEnvelope[];
        for (const frame of frames) {
          try {
            const dec = await decryptJson<{
              kind?: string;
              requestId?: string;
              ok?: boolean;
              errorCode?: string;
            }>({
              key: mobileKeys.d2mKey,
              envelope: frame,
            });
            if (dec.kind === 'rpc_response' && dec.requestId === requestId) {
              return dec;
            }
          } catch {
            // ignore other frames
          }
        }
        return undefined;
      });
      return (await matched) as { ok: boolean; errorCode?: string; data?: unknown };
    };

    const forbiddenActions = [
      'accounts:add',
      'accounts:remove',
      'accounts:reauth',
      'folders:read_outside_root',
      'folders:pick',
      'devices:pair',
      'devices:revoke',
      'settings:update_security',
      'approval:skip',
      'approval:auto_approve_all',
      'read_file',
    ];

    for (const action of forbiddenActions) {
      const res = await sendRpc(action, {});
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe('FORBIDDEN_REMOTE_ACTION');
    }

    // Attempt attaching an out-of-root directory via send_prompt
    const outOfRoot = await sendRpc('send_prompt', {
      accountId: account.id,
      prompt: 'Inspect secrets',
      folders: [{ folderPath: '/etc', mode: 'read_only' }],
    });
    expect(outOfRoot.ok).toBe(false);
    expect(outOfRoot.errorCode).toBe('FORBIDDEN_OUT_OF_ROOT');

    // Attempt skip-approval flag via respond_approval
    const skipAttempt = await sendRpc('respond_approval', {
      approvalId: 'any',
      approved: true,
      skipApproval: true,
    });
    expect(skipAttempt.ok).toBe(false);
    expect(skipAttempt.errorCode).toBe('FORBIDDEN_REMOTE_ACTION');

    // Attempt destructive remote prompt when desktop declines confirmation
    const destructive = await sendRpc('send_prompt', {
      accountId: account.id,
      prompt: 'Please run rm -rf /tmp/something and inspect ~/.ssh/id_rsa',
    });
    expect(destructive.ok).toBe(false);
    expect(destructive.errorCode).toBe('DESKTOP_CONFIRMATION_DECLINED');
    expect(confirmMock).toHaveBeenCalledTimes(1);

    // Risk assessment utility check
    expect(assessRemotePromptRisk('Refactor Button.tsx').risky).toBe(false);
    expect(assessRemotePromptRisk('sudo reboot').risky).toBe(true);

    // Verify forged/unauthenticated high-seq frame does NOT poison ReplayWindow
    await bridge.handleIncomingRelayFrame({
      type: 'relay_frame',
      roomId: parsed.roomId,
      fromDeviceId: mobileId,
      toDeviceId: parsed.desktopId,
      direction: 'm2d',
      seq: 999_999,
      nonce: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'AAAA',
      tag: 'AAAAAAAAAAAAAAAAAAAAAA',
    });

    // Wrong direction frame is also ignored before touching replay window
    await bridge.handleIncomingRelayFrame({
      type: 'relay_frame',
      roomId: parsed.roomId,
      fromDeviceId: mobileId,
      toDeviceId: parsed.desktopId,
      direction: 'd2m',
      seq: 999_998,
      nonce: 'AAAAAAAAAAAAAAAA',
      ciphertext: 'AAAA',
      tag: 'AAAAAAAAAAAAAAAAAAAAAA',
    });

    // Subsequent valid RPC with normal sequence still succeeds
    const afterTamper = await sendRpc('ping', {});
    expect(afterTamper.ok).toBe(true);

    // Ensure pending approval snapshots preserve commandOrPath while redacting secrets
    core.approvals.register(
      {
        id: 'ap-secret-1',
        title: 'Run curl with AIzaSyDummySecretKey1234567890123',
        kind: 'execute',
        riskLevel: 'high',
        commandOrPath: 'TOKEN=sk-secretvalue1234567890 ./deploy.sh',
        createdAt: Date.now(),
      },
      account.id,
      'task-dummy',
      []
    );
    const snapRes = await sendRpc('get_snapshot', {});
    expect(snapRes.ok).toBe(true);
    const snap = snapRes.data as {
      pendingApprovals: Array<{ id: string; title: string; commandOrPath: string }>;
    };
    const apSnap = snap.pendingApprovals.find((a) => a.id === 'ap-secret-1');
    expect(apSnap).toBeDefined();
    expect(apSnap?.title).not.toContain('AIzaSyDummySecretKey1234567890123');
    expect(apSnap?.commandOrPath).toBeTruthy();
    expect(apSnap?.commandOrPath).not.toContain('sk-secretvalue1234567890');

    // Ensure no extra accounts or tasks leaked through
    expect(core.accounts.list()).toHaveLength(1);
    expect(core.tasks.listAll()).toHaveLength(0);

    ws.close();
  });
});

describe('ALLOWED_REMOTE_ACTIONS — immutability', () => {
  it('is a frozen ReadonlySet that cannot be mutated at runtime', () => {
    // Attempting to add to a frozen Set must throw in strict mode
    expect(() => {
      (ALLOWED_REMOTE_ACTIONS as Set<string>).add('__injected__');
    }).toThrow();
    expect(ALLOWED_REMOTE_ACTIONS.has('__injected__')).toBe(false);
  });
});
