import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import { RemoteBridge } from './remote-bridge.js';

function startPushCapturingRelay(): Promise<{
  url: string;
  pushDispatches: Array<{ eventType: string; accountId: string; taskId: string; title: string }>;
  close: () => Promise<void>;
}> {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    const wss = new WebSocketServer({ server });
    const pushDispatches: Array<{
      eventType: string;
      accountId: string;
      taskId: string;
      title: string;
    }> = [];

    wss.on('connection', (ws) => {
      ws.on('message', (raw) => {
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
        if (msg.type === 'push_dispatch') {
          pushDispatches.push({
            eventType: String(msg.eventType),
            accountId: String(msg.accountId),
            taskId: String(msg.taskId),
            title: String(msg.title),
          });
        }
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
        pushDispatches,
        close: () => new Promise((res) => wss.close(() => server.close(() => res()))),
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
  throw new Error('Timed out waiting for push dispatch');
}

describe('RemoteBridge -> Relay Web Push Dispatch (Step 104)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('dispatches push notifications on task_done, waiting_approval, and quota_hit transitions', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-push-bridge-'));
    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });
    const bridge = new RemoteBridge({
      core,
      pairedDevices: core.pairedDevices,
      db: core.conn.db,
    });
    const relay = await startPushCapturingRelay();

    cleanups.push(async () => {
      await bridge.stop();
      await core.shutdown();
      await relay.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    core.pairedDevices.register({
      id: 'mob-push-1',
      label: 'iPhone Push',
      publicKey: 'x25519-pub-push',
    });
    await bridge.connect(relay.url);

    const account = await core.addAccount('Push Account');

    // 1. task_done transition
    const tDone = await core.createTask({
      accountId: account.id,
      title: 'Finish build',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });
    await core.sendPrompt(tDone.id, 'Run build');
    await waitFor(() => relay.pushDispatches.some((p) => p.eventType === 'task_done'));

    // 2. approval_needed transition
    adapter.requirePermissionOnPrompt = true;
    const tApproval = await core.createTask({
      accountId: account.id,
      title: 'Deploy stage',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });
    const approvalRun = core.sendPrompt(tApproval.id, 'Execute deploy');
    await waitFor(() => relay.pushDispatches.some((p) => p.eventType === 'approval_needed'));
    const pending = core.approvals.listPending()[0]!;
    await core.respondToApproval(pending.id, false);
    await approvalRun.catch(() => {});

    // 3. quota_hit transition
    adapter.requirePermissionOnPrompt = false;
    adapter.failNextPromptWith = 'quota_hit';
    const tQuota = await core.createTask({
      accountId: account.id,
      title: 'Quota check',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      folders: [],
    });
    await core.sendPrompt(tQuota.id, 'Run heavy check');
    await waitFor(() => relay.pushDispatches.some((p) => p.eventType === 'quota_hit'));

    expect(relay.pushDispatches.map((p) => p.eventType)).toEqual(
      expect.arrayContaining(['task_done', 'approval_needed', 'quota_hit'])
    );
    // Zero-knowledge relay invariant: account labels and task titles must never appear in push frames
    const dump = JSON.stringify(relay.pushDispatches);
    expect(dump).not.toContain('Push Account');
    expect(dump).not.toContain('Finish build');
    expect(dump).not.toContain('Deploy stage');
  });
});
