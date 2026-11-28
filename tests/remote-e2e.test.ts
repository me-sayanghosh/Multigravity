import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WsWebSocket from 'ws';
import type { AppEvent } from '@multigravity/shared';
import { AppCore } from '../apps/desktop/electron/core/app-core.js';
import { RemoteBridge } from '../apps/desktop/electron/core/remote-bridge.js';
import { MockEngineAdapter } from '../apps/desktop/electron/engine/mock-adapter.js';
import { createRelayServer, type RelayServer } from '../apps/relay/src/index.js';
import {
  createMemoryStorage,
  ingestPairingUrl,
  loadPairingSession,
} from '../apps/pwa/src/lib/pairingStore.js';
import { PwaRelayClient, type WebSocketLike } from '../apps/pwa/src/lib/relayClient.js';
import { useRemoteStore, type RemoteSnapshotPayload } from '../apps/pwa/src/store/remoteStore.js';

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for E2E remote assertion');
}

describe('Desktop <-> Relay <-> PWA End-to-End Suite (Step 105)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    useRemoteStore.getState().reset();
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('verifies QR pairing, <2s streaming, <5s remote prompt, remote approval resume, and immediate revocation', async () => {
    const relay: RelayServer = createRelayServer();
    const info = await relay.start();
    cleanups.push(() => relay.close());

    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-full-remote-e2e-'));
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter });
    const bridge = new RemoteBridge({
      core,
      pairedDevices: core.pairedDevices,
      db: core.conn.db,
    });

    cleanups.push(async () => {
      await bridge.stop();
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const account = await core.addAccount('E2E Remote Pro');
    await bridge.connect(info.url);

    // 1. Desktop creates QR URL -> PWA ingests URL fragment
    const ticket = await bridge.createPairingSession({ relayUrl: info.url });
    const storage = createMemoryStorage();
    await ingestPairingUrl({
      url: ticket.pairingUrl,
      deviceLabel: 'Sayan E2E iPhone',
      storage,
    });
    const session = (await loadPairingSession(storage))!;

    const client = new PwaRelayClient({
      record: session.record,
      keys: session.keys,
      wsFactory: (u) => new WsWebSocket(u) as unknown as WebSocketLike,
    });
    cleanups.push(async () => client.disconnect());

    let pairedConfirmed = false;
    client.onEvent((ev) => {
      if (ev.kind === 'pair_confirmed') {
        pairedConfirmed = true;
        if (ev.snapshot) {
          useRemoteStore.getState().applySnapshot(ev.snapshot as RemoteSnapshotPayload);
        }
      } else if (ev.kind === 'event' && ev.data) {
        useRemoteStore.getState().applyAppEvent(ev.data as AppEvent);
      }
    });

    client.connect();
    await waitFor(
      () => client.getStatus().socketState === 'connected' && client.getStatus().desktopOnline
    );

    await client.sendPairRequest();
    await waitFor(() => pairedConfirmed);
    expect(useRemoteStore.getState().accounts.map((a) => a.label)).toContain('E2E Remote Pro');

    // 2. Send prompt from PWA -> <5s arrival + <2s approval/output streaming
    const promptStart = performance.now();
    const promptResp = await client.callRpc<{ task?: { id: string } }>('send_prompt', {
      accountId: account.id,
      prompt: 'Execute remote verification script',
      model: 'gemini-4-hydrogen',
      effort: 'high',
    });
    const taskId = promptResp.task?.id;
    expect(taskId).toBeTruthy();

    await waitFor(() => Object.values(useRemoteStore.getState().approvalsById).length === 1);
    const approvalLatencyMs = performance.now() - promptStart;
    expect(approvalLatencyMs).toBeLessThan(5000);

    // 3. Approve pending command from PWA -> engine resumes and streams done message <2s
    const approval = Object.values(useRemoteStore.getState().approvalsById)[0]!;
    const resumeStart = performance.now();
    await client.callRpc('respond_approval', {
      approvalId: approval.id,
      approved: true,
    });

    await waitFor(() => {
      const state = useRemoteStore.getState();
      const t = (state.tasksByAccount[account.id] ?? []).find((item) => item.id === taskId);
      const msgs = taskId ? (state.messagesByTask[taskId] ?? []) : [];
      return t?.state === 'done' && msgs.some((m) => m.content.includes('Echo: Execute remote'));
    });
    const streamLatencyMs = performance.now() - resumeStart;
    expect(streamLatencyMs).toBeLessThan(2000);

    // 4. Revoke mobile device on desktop -> PWA transitions to revoked & blocks future RPCs
    await bridge.revokeDevice(session.record.mobileId);
    await waitFor(() => client.getStatus().revoked);
    await expect(client.callRpc('get_snapshot')).rejects.toThrowError(/revoked/i);
  });
});
