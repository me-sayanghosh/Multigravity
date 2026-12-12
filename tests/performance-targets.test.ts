import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import WsWebSocket from 'ws';
import { type AppEvent, type Message } from '@multigravity/shared';
import { AppCore } from '../apps/desktop/electron/core/app-core.js';
import { RemoteBridge } from '../apps/desktop/electron/core/remote-bridge.js';
import { MockEngineAdapter } from '../apps/desktop/electron/engine/mock-adapter.js';
import { MessageStream } from '../apps/desktop/src/components/MessageStream.js';
import { useAppStore } from '../apps/desktop/src/store/appStore.js';
import {
  createMemoryStorage,
  ingestPairingUrl,
  loadPairingSession,
} from '../apps/pwa/src/lib/pairingStore.js';
import { PwaRelayClient, type WebSocketLike } from '../apps/pwa/src/lib/relayClient.js';
import { createRelayServer, type RelayServer } from '../apps/relay/src/index.js';
import { useRemoteStore, type RemoteSnapshotPayload } from '../apps/pwa/src/store/remoteStore.js';

const ACCOUNT_COUNT = 6;

async function waitFor(predicate: () => boolean, timeoutMs = 4500): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('Timed out waiting for benchmark condition');
}

describe('Performance and accuracy targets', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    useAppStore.getState().reset();
    useRemoteStore.getState().reset();
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('meets the performance targets: cold start, 6-agent UI responsiveness, token meter accuracy, and remote latencies', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-bench-'));
    cleanups.push(async () => {
      fs.rmSync(dataDir, { recursive: true, force: true });
    });

    // 1. Cold start (< 5000ms)
    const coldStartBegin = performance.now();
    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });
    const boot = await core.getBootState();
    const coldStartMs = performance.now() - coldStartBegin;
    cleanups.push(() => core.shutdown());
    expect(boot.accounts).toHaveLength(0);
    expect(coldStartMs).toBeLessThan(5000);

    // 2. 6-account concurrent execution isolation
    const accounts = [];
    const tasks = [];
    for (let i = 0; i < ACCOUNT_COUNT; i++) {
      const acc = await core.addAccount(`Bench Account ${i + 1}`);
      accounts.push(acc);
      const task = await core.createTask({
        accountId: acc.id,
        title: `Bench Task ${i + 1}`,
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [
          { folderPath: path.join(dataDir, `repo-${i + 1}`), mode: 'editable' },
          { folderPath: path.join(dataDir, `ref-${i + 1}`), mode: 'read_only' },
        ],
      });
      tasks.push(task);
    }

    const sixAgentsStart = performance.now();
    await Promise.all(tasks.map((t, idx) => core.sendPrompt(t.id, `Benchmark prompt ${idx + 1}`)));
    const sixAgentsMs = performance.now() - sixAgentsStart;
    expect(core.supervisor.activeCount()).toBe(ACCOUNT_COUNT);
    for (const acc of accounts) {
      expect(core.accounts.getById(acc.id)?.status).toBe('done');
    }

    // 3. UI responsiveness under 6 simultaneous active agents (< 100ms batch + virtualized render)
    useAppStore.getState().reset();
    const batchEvents: AppEvent[] = [];
    for (let a = 0; a < ACCOUNT_COUNT; a++) {
      for (let e = 0; e < 100; e++) {
        batchEvents.push({
          type: 'message:delta',
          accountId: accounts[a]!.id,
          taskId: tasks[a]!.id,
          messageId: `bench-msg-${a}`,
          delta: `chunk-${e} `,
          timestamp: e,
        });
      }
    }
    const largeHistory: Message[] = Array.from({ length: 2000 }, (_, idx) => ({
      id: `hist-${idx}`,
      taskId: tasks[0]!.id,
      role: idx % 2 === 0 ? 'assistant' : 'tool',
      content: `Benchmark stream output line ${idx}`,
      timestamp: idx,
    }));

    const uiStart = performance.now();
    useAppStore.getState().applyEventBatch(batchEvents);
    const renderedHtml = renderToStaticMarkup(
      React.createElement(MessageStream, {
        accountLabel: accounts[0]!.label,
        messages: largeHistory,
      })
    );
    const uiRenderMs = performance.now() - uiStart;
    expect(renderedHtml).toContain('Benchmark stream output line 1999');
    expect(uiRenderMs).toBeLessThan(100);

    // 4. Token meter attribution variance vs engine totals (< 10%)
    const meterTask = tasks[0]!;
    const backendDir = path.join(dataDir, 'repo-1');
    const refDir = path.join(dataDir, 'ref-1');
    core.tokenMeter.beginTurn(meterTask.id);
    core.tokenMeter.recordToolRead(
      meterTask.id,
      `read_file ${backendDir}/index.ts`,
      'a'.repeat(1600)
    );
    core.tokenMeter.recordToolRead(meterTask.id, `read_file ${refDir}/spec.md`, 'b'.repeat(800));
    const reported = {
      tokensIn: 600,
      tokensOut: 180,
      thinkingTokens: 120,
      cacheReadTokens: 60,
      totalTokens: 900,
    };
    const prevSnap = core.tokenMeter.getTaskSnapshot(meterTask.id);
    core.tokenMeter.commitTurnUsage(accounts[0]!.id, meterTask.id, 'medium', reported);
    const afterSnap = core.tokenMeter.getTaskSnapshot(meterTask.id);
    const attributedDelta = afterSnap.taskTotalTokens - prevSnap.taskTotalTokens;
    const tokenVariancePct = computeVariancePercent(attributedDelta, reported.totalTokens);
    expect(tokenVariancePct).toBeLessThan(10);

    // 5 & 6. Remote E2EE stream latency (< 2000ms) & remote prompt round-trip (< 5000ms)
    const relay: RelayServer = createRelayServer();
    const relayInfo = await relay.start();
    cleanups.push(() => relay.close());

    const bridge = new RemoteBridge({
      core,
      pairedDevices: core.pairedDevices,
      db: core.conn.db,
    });
    cleanups.push(() => bridge.stop());
    await bridge.connect(relayInfo.url);

    const pairing = await bridge.createPairingSession({ relayUrl: relayInfo.url });
    const storage = createMemoryStorage();
    await ingestPairingUrl({
      url: pairing.pairingUrl,
      deviceLabel: 'Bench Phone',
      storage,
    });
    const session = (await loadPairingSession(storage))!;

    const client = new PwaRelayClient({
      record: session.record,
      keys: session.keys,
      wsFactory: (u) => new WsWebSocket(u) as unknown as WebSocketLike,
    });
    cleanups.push(async () => client.disconnect());

    let paired = false;
    client.onEvent((ev) => {
      if (ev.kind === 'pair_confirmed') {
        paired = true;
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
    await waitFor(() => paired);

    const remotePromptStart = performance.now();
    const rpcRes = await client.callRpc<{ task?: { id: string } }>('send_prompt', {
      accountId: accounts[0]!.id,
      prompt: 'Remote benchmark verification prompt',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });
    const remoteTaskId = rpcRes.task?.id;
    expect(remoteTaskId).toBeTruthy();

    await waitFor(() => {
      const msgs = remoteTaskId
        ? (useRemoteStore.getState().messagesByTask[remoteTaskId] ?? [])
        : [];
      return msgs.some((m) => m.content.includes('Remote benchmark verification prompt'));
    });
    const remotePromptMs = performance.now() - remotePromptStart;
    expect(remotePromptMs).toBeLessThan(5000);

    const remoteStreamStart = performance.now();
    await waitFor(() => {
      const state = useRemoteStore.getState();
      const t = (state.tasksByAccount[accounts[0]!.id] ?? []).find((x) => x.id === remoteTaskId);
      const msgs = remoteTaskId ? (state.messagesByTask[remoteTaskId] ?? []) : [];
      return t?.state === 'done' && msgs.some((m) => m.content.includes('Echo: Remote benchmark'));
    });
    const remoteStreamMs = performance.now() - remoteStreamStart;
    expect(remoteStreamMs).toBeLessThan(2000);

    console.info(
      '[BENCHMARK_METRICS]',
      JSON.stringify({
        coldStartMs: Number(coldStartMs.toFixed(2)),
        sixAgentsTotalMs: Number(sixAgentsMs.toFixed(2)),
        uiRender6StreamsMs: Number(uiRenderMs.toFixed(2)),
        tokenVariancePct: Number(tokenVariancePct.toFixed(2)),
        remotePromptDispatchMs: Number(remotePromptMs.toFixed(2)),
        remoteStreamDeliveryMs: Number(remoteStreamMs.toFixed(2)),
      })
    );
  });
});

function computeVariancePercent(estimated: number, reported: number): number {
  if (reported <= 0) return estimated <= 0 ? 0 : 100;
  return (Math.abs(estimated - reported) / reported) * 100;
}
