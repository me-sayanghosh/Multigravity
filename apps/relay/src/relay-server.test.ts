import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createRelayServer, type RelayServer } from './index.js';

function openSocket(url: string): Promise<{ ws: WebSocket; messages: Record<string, unknown>[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: Record<string, unknown>[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString('utf8')) as Record<string, unknown>);
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

async function waitForMessage(
  messages: Record<string, unknown>[],
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 2000
): Promise<Record<string, unknown>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = messages.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Timed out waiting for message. Received: ${JSON.stringify(messages)}`);
}

describe('RelayServer blind forwarding & rate limits (Step 090)', () => {
  const servers: RelayServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
  });

  it('starts cleanly, exposes /healthz, rejects plaintext payloads, and enforces rate limits', async () => {
    const server = createRelayServer({ maxFramesPerWindow: 2, frameRateWindowMs: 5_000 });
    servers.push(server);
    const info = await server.start();

    const res = await fetch(`${info.httpUrl}/healthz`);
    expect(res.status).toBe(200);
    const health = (await res.json()) as { status: string; service: string };
    expect(health).toMatchObject({ status: 'ok', service: 'multigravity-relay' });

    const client = await openSocket(info.url);
    client.ws.send(
      JSON.stringify({
        type: 'register',
        roomId: 'room-1',
        deviceId: 'desk-1',
        role: 'desktop',
        protocolVersion: 1,
      })
    );
    await waitForMessage(client.messages, (m) => m.type === 'registered');

    // Reject plaintext keys at the relay boundary
    client.ws.send(
      JSON.stringify({
        type: 'relay_frame',
        roomId: 'room-1',
        fromDeviceId: 'desk-1',
        toDeviceId: 'mob-1',
        direction: 'd2m',
        seq: 1,
        nonce: 'n',
        ciphertext: 'c',
        tag: 't',
        prompt: 'should never pass in plaintext',
      })
    );
    const plaintextErr = await waitForMessage(
      client.messages,
      (m) => m.type === 'error' && m.code === 'PLAINTEXT_FORBIDDEN'
    );
    expect(plaintextErr.code).toBe('PLAINTEXT_FORBIDDEN');

    // Ping/pong heartbeat
    client.ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
    await waitForMessage(client.messages, (m) => m.type === 'pong');

    // Trigger per-device frame rate limit (maxFramesPerWindow = 2)
    for (let seq = 1; seq <= 3; seq += 1) {
      client.ws.send(
        JSON.stringify({
          type: 'relay_frame',
          roomId: 'room-1',
          fromDeviceId: 'desk-1',
          toDeviceId: 'mob-missing',
          direction: 'd2m',
          seq,
          nonce: 'n',
          ciphertext: 'c',
          tag: 't',
        })
      );
    }
    const rateErr = await waitForMessage(
      client.messages,
      (m) => m.type === 'error' && m.code === 'RATE_LIMITED'
    );
    expect(rateErr.code).toBe('RATE_LIMITED');
    client.ws.close();
  });
});
