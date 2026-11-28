import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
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
import { isPrivateOrTailscaleHost } from './direct-transport.js';
import { RemoteBridge } from './remote-bridge.js';

async function waitFor<T>(fn: () => T | undefined, timeoutMs = 2500): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = fn();
    if (val !== undefined) return val;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('Timed out waiting for direct transport condition');
}

describe('Tailscale / Direct Private Network Transport (Step 113)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('validates Tailscale CGNAT and RFC1918 hosts while blocking wildcard and public IPs', () => {
    expect(isPrivateOrTailscaleHost('100.101.102.103')).toBe(true); // Tailscale CGNAT
    expect(isPrivateOrTailscaleHost('my-mac.tailnet-abc.ts.net')).toBe(true);
    expect(isPrivateOrTailscaleHost('192.168.1.42')).toBe(true);
    expect(isPrivateOrTailscaleHost('10.0.0.5')).toBe(true);
    expect(isPrivateOrTailscaleHost('127.0.0.1')).toBe(true);

    expect(isPrivateOrTailscaleHost('0.0.0.0')).toBe(false);
    expect(isPrivateOrTailscaleHost('8.8.8.8')).toBe(false);
    expect(isPrivateOrTailscaleHost('100.128.0.1')).toBe(false); // outside 100.64/10
  });

  it('pairs, streams AppEventBus updates, and handles E2EE RPC directly without any Relay server', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-direct-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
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

    const endpoint = await bridge.startDirectTransport('127.0.0.1', 0);
    expect(endpoint.url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+$/);

    // Zero relay URL needed; QR embeds direct Tailscale/private endpoint automatically
    const ticket = await bridge.createPairingSession();
    const parsed = parsePairingUrl(ticket.pairingUrl);
    expect(parsed.relayUrl).toBe(endpoint.url);

    const mobileEcdh = await generateEcdhKeyPair();
    const mobileSign = await generateSigningKeyPair();
    const mobileId = 'mobile-ts-1';
    const mobileKeys = await deriveDirectionalKeys({
      roomId: parsed.roomId,
      myPrivateKeyPkcs8B64: mobileEcdh.privateKeyPkcs8B64,
      myPublicKeyB64: mobileEcdh.publicKeyB64,
      peerPublicKeyB64: parsed.desktopX25519Pub,
    });

    const received: Record<string, unknown>[] = [];
    const ws = new WebSocket(parsed.relayUrl);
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

    const proof = await createPairingProof({
      roomId: parsed.roomId,
      desktopId: parsed.desktopId,
      mobileId,
      deviceLabel: 'Tailscale Pixel',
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
          seq: 1,
          payload: { kind: 'pair_request', proof },
        })),
        senderPub: mobileEcdh.publicKeyB64,
      })
    );

    const confirmEnv = (await waitFor(() =>
      received.find((m) => m.type === 'relay_frame' && m.seq === 1)
    )) as unknown as EncryptedEnvelope;
    const confirmed = await decryptJson<{ kind: string }>({
      key: mobileKeys.d2mKey,
      envelope: confirmEnv,
    });
    expect(confirmed.kind).toBe('pair_confirmed');

    // Direct streaming via AppEventBus without any RelayServer
    const acc = await core.addAccount('Direct Pro');
    const eventEnv = (await waitFor(() =>
      received.find((m) => m.type === 'relay_frame' && Number(m.seq) >= 2)
    )) as unknown as EncryptedEnvelope;
    const ev = await decryptJson<{ kind: string }>({ key: mobileKeys.d2mKey, envelope: eventEnv });
    expect(ev.kind).toBe('event');

    // Direct send_prompt RPC bypassing Relay
    ws.send(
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
            requestId: 'req-direct-1',
            action: 'send_prompt',
            payload: {
              accountId: acc.id,
              prompt: 'Run via Tailscale',
              model: 'gemini-4-hydrogen',
              effort: 'low',
            },
          },
        })
      )
    );
    await waitFor(() => (core.tasks.listByAccount(acc.id)[0]?.state === 'done' ? true : undefined));
    expect(core.tasks.listByAccount(acc.id)[0]?.title).toContain('Run via Tailscale');

    ws.close();
  });
});
