import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import {
  buildPairingUrl,
  decryptJson,
  deriveDirectionalKeys,
  encryptJson,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  randomBytes,
  ReplayWindow,
  toBase64Url,
  verifyPairingProof,
  type DirectionalSessionKeys,
  type EncryptedEnvelope,
  type ExportedKeyPair,
  type PairingProofPayload,
} from '@multigravity/crypto';
import type { AppEvent, PairedDevice } from '@multigravity/shared';
import type { PairedDeviceRepository } from '../db/repositories.js';
import type { AppCore } from './app-core.js';
import { DirectPrivateTransport } from './direct-transport.js';
import {
  ALLOWED_REMOTE_ACTIONS,
  assessRemotePromptRisk,
  executeRemoteRpcRequest,
  type RemoteConfirmationHandler,
  type RemoteRpcRequest,
} from './remote-rpc-handler.js';
import {
  buildPushNotificationSpec,
  buildSanitizedSnapshot,
  sanitizeRemoteAppEvent,
} from './remote-sanitizer.js';

export { ALLOWED_REMOTE_ACTIONS, assessRemotePromptRisk };

type RemoteEnvelope = EncryptedEnvelope & { senderPub?: string };

interface RemoteHostIdentity {
  roomId: string;
  desktopId: string;
  ecdh: ExportedKeyPair;
  signing: ExportedKeyPair;
}

interface RemotePairingTicket {
  pairingUrl: string;
  pairToken: string;
  expiresAt: number;
  roomId: string;
  desktopId: string;
  relayUrl: string;
}

interface DeviceCryptoSession {
  deviceId: string;
  keys: DirectionalSessionKeys;
  replay: ReplayWindow;
  outSeq: number;
}

interface PendingPairToken {
  pairToken: string;
  expiresAt: number;
  used: boolean;
}

const REMOTE_HOST_SETTINGS_KEY = 'remote_host_identity';

/**
 * Desktop host outbound-only E2EE bridge connecting AppEventBus <-> Blind Relay Server.
 * Never opens any inbound listening sockets.
 */
export class RemoteBridge {
  private readonly core: AppCore;
  private readonly pairedDevices: PairedDeviceRepository;
  private readonly db: DatabaseSync;
  private identityPromise: Promise<RemoteHostIdentity> | null = null;
  private ws: WebSocket | null = null;
  private relayUrl: string | null = null;
  private pwaBaseUrl: string;
  private unsubscribeBus: (() => void) | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private connected = false;

  private readonly pendingTokens = new Map<string, PendingPairToken>();
  private readonly sessions = new Map<string, DeviceCryptoSession>();
  private readonly onlineMobileIds = new Set<string>();
  private readonly dispatchedPushKeys = new Set<string>();
  private directTransport: DirectPrivateTransport | null = null;
  private broadcastQueue: Promise<void> = Promise.resolve();
  private sendQueue: Promise<void> = Promise.resolve();
  private confirmRemoteCommand?: RemoteConfirmationHandler;

  constructor(options: {
    core: AppCore;
    pairedDevices: PairedDeviceRepository;
    db: DatabaseSync;
    pwaBaseUrl?: string;
    confirmRemoteCommand?: RemoteConfirmationHandler;
  }) {
    this.core = options.core;
    this.pairedDevices = options.pairedDevices;
    this.db = options.db;
    this.pwaBaseUrl = options.pwaBaseUrl ?? 'https://remote.multigravity.app';
    this.confirmRemoteCommand = options.confirmRemoteCommand;
  }

  setRemoteConfirmationHandler(handler: RemoteConfirmationHandler | undefined): void {
    this.confirmRemoteCommand = handler;
  }

  private ensureBusSubscription(): void {
    if (this.unsubscribeBus) return;
    this.unsubscribeBus = this.core.bus.subscribe((event) => {
      this.broadcastQueue = this.broadcastQueue
        .then(() => this.broadcastAppEvent(event))
        .catch(() => {});
    });
  }

  async ensureIdentity(): Promise<RemoteHostIdentity> {
    if (this.identityPromise) return this.identityPromise;
    this.identityPromise = (async () => {
      const row = this.db
        .prepare('SELECT value_json FROM app_settings WHERE key = ?')
        .get(REMOTE_HOST_SETTINGS_KEY) as { value_json: string } | undefined;
      if (row) {
        return JSON.parse(row.value_json) as RemoteHostIdentity;
      }

      const [ecdh, signing] = await Promise.all([generateEcdhKeyPair(), generateSigningKeyPair()]);
      const created: RemoteHostIdentity = {
        roomId: randomUUID(),
        desktopId: `desktop-${randomUUID()}`,
        ecdh,
        signing,
      };
      this.db
        .prepare(
          `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
        )
        .run(REMOTE_HOST_SETTINGS_KEY, JSON.stringify(created), Date.now());
      return created;
    })();
    return this.identityPromise;
  }

  async createPairingSession(options?: {
    relayUrl?: string;
    pwaBaseUrl?: string;
    ttlMs?: number;
  }): Promise<RemotePairingTicket> {
    const identity = await this.ensureIdentity();
    const relayUrl =
      options?.relayUrl ??
      this.directTransport?.getEndpoint()?.url ??
      this.relayUrl ??
      'wss://relay.multigravity.app';
    const pwaBaseUrl = options?.pwaBaseUrl ?? this.pwaBaseUrl;
    const pairToken = toBase64Url(randomBytes(32));
    const now = Date.now();
    this.prunePendingTokens(now);
    const expiresAt = now + (options?.ttlMs ?? 5 * 60_000);

    this.pendingTokens.set(pairToken, { pairToken, expiresAt, used: false });

    const pairingUrl = buildPairingUrl(pwaBaseUrl, {
      relayUrl,
      roomId: identity.roomId,
      desktopId: identity.desktopId,
      desktopX25519Pub: identity.ecdh.publicKeyB64,
      desktopEd25519Pub: identity.signing.publicKeyB64,
      pairToken,
      expiresAt,
    });

    return {
      pairingUrl,
      pairToken,
      expiresAt,
      roomId: identity.roomId,
      desktopId: identity.desktopId,
      relayUrl,
    };
  }

  async connect(relayUrl: string): Promise<void> {
    this.stopped = false;
    this.relayUrl = relayUrl;
    this.ensureBusSubscription();
    await this.openOutboundSocket(relayUrl);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.connected = false;
    await this.stopDirectTransport();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.unsubscribeBus) {
      this.unsubscribeBus();
      this.unsubscribeBus = null;
    }
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      await new Promise<void>((resolve) => {
        if (socket.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        socket.once('close', () => resolve());
        socket.close(1000, 'Desktop RemoteBridge shutdown');
      });
    }
  }

  async startDirectTransport(
    bindHost: string,
    port = 0
  ): Promise<{ host: string; port: number; url: string }> {
    await this.stopDirectTransport();
    const identity = await this.ensureIdentity();
    this.ensureBusSubscription();
    const transport = new DirectPrivateTransport({
      bindHost,
      port,
      roomId: identity.roomId,
      onEnvelope: (env) => this.handleIncomingRelayFrame(env),
    });
    const endpoint = await transport.start();
    this.directTransport = transport;
    return endpoint;
  }

  async stopDirectTransport(): Promise<void> {
    if (!this.directTransport) return;
    await this.directTransport.stop();
    this.directTransport = null;
  }

  getDirectEndpoint(): string | null {
    return this.directTransport?.getEndpoint()?.url ?? null;
  }

  isConnected(): boolean {
    return (
      (this.connected && this.ws?.readyState === WebSocket.OPEN) ||
      Boolean(this.directTransport?.hasAnyClient())
    );
  }

  getRelayUrl(): string | null {
    return this.relayUrl;
  }

  async revokeDevice(deviceId: string): Promise<PairedDevice> {
    const updated = this.pairedDevices.revoke(deviceId);
    this.sessions.delete(deviceId);
    this.onlineMobileIds.delete(deviceId);
    this.directTransport?.disconnectClient(deviceId);

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const identity = await this.ensureIdentity();
      await this.sendEncryptedToDevice(deviceId, {
        kind: 'event',
        event: 'device_revoked',
        data: { deviceId, reason: 'Revoked by desktop host' },
        emittedAt: Date.now(),
      }).catch(() => {});

      this.ws.send(
        JSON.stringify({
          type: 'revoke_device',
          roomId: identity.roomId,
          targetDeviceId: deviceId,
        })
      );
    }
    return updated;
  }

  private async openOutboundSocket(relayUrl: string): Promise<void> {
    const identity = await this.ensureIdentity();
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
    }

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(relayUrl);
      this.ws = ws;
      let settled = false;

      ws.once('open', () => {
        ws.send(
          JSON.stringify({
            type: 'register',
            roomId: identity.roomId,
            deviceId: identity.desktopId,
            role: 'desktop',
            protocolVersion: 1,
          })
        );

        this.pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
          }
        }, 20_000);
        this.pingTimer.unref?.();
      });

      ws.on('message', (data) => {
        const raw = typeof data === 'string' ? data : data.toString('utf8');
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          return;
        }

        if (parsed.type === 'registered' && !settled) {
          this.connected = true;
          settled = true;
          resolve();
          return;
        }

        if (parsed.type === 'relay_frame') {
          void this.handleIncomingRelayFrame(parsed as unknown as RemoteEnvelope);
        }
      });

      ws.once('error', (err) => {
        this.connected = false;
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      ws.once('close', () => {
        this.connected = false;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.stopped && this.relayUrl) {
          this.reconnectTimer = setTimeout(() => {
            if (!this.stopped && this.relayUrl) {
              void this.openOutboundSocket(this.relayUrl).catch(() => {});
            }
          }, 2_000);
          this.reconnectTimer.unref?.();
        }
      });
    });
  }

  private async getOrCreateSession(
    deviceId: string,
    peerPublicKeyB64: string
  ): Promise<DeviceCryptoSession> {
    const existing = this.sessions.get(deviceId);
    if (existing) return existing;

    const identity = await this.ensureIdentity();
    const keys = await deriveDirectionalKeys({
      roomId: identity.roomId,
      myPrivateKeyPkcs8B64: identity.ecdh.privateKeyPkcs8B64,
      myPublicKeyB64: identity.ecdh.publicKeyB64,
      peerPublicKeyB64,
    });
    const session: DeviceCryptoSession = {
      deviceId,
      keys,
      replay: new ReplayWindow(64),
      outSeq: 0,
    };
    this.sessions.set(deviceId, session);
    return session;
  }

  async handleIncomingRelayFrame(envelope: RemoteEnvelope): Promise<void> {
    const identity = await this.ensureIdentity();
    if (
      envelope.roomId !== identity.roomId ||
      envelope.toDeviceId !== identity.desktopId ||
      envelope.direction !== 'm2d'
    ) {
      return;
    }

    const fromDeviceId = envelope.fromDeviceId;
    const stored = this.pairedDevices.getById(fromDeviceId);

    // If unknown device, check whether this is a valid pair_request carrying senderPub
    if (!stored) {
      if (!envelope.senderPub) return;
      await this.handlePairingFrame(envelope, envelope.senderPub);
      return;
    }

    if (!this.pairedDevices.isActive(fromDeviceId)) {
      this.sessions.delete(fromDeviceId);
      this.onlineMobileIds.delete(fromDeviceId);
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'revoke_device',
            roomId: identity.roomId,
            targetDeviceId: fromDeviceId,
          })
        );
      }
      return;
    }

    const session = await this.getOrCreateSession(fromDeviceId, stored.publicKey);
    let decrypted: RemoteRpcRequest | { kind: 'pair_request'; proof: PairingProofPayload };
    try {
      // Authenticate AEAD ciphertext before advancing the replay window to block unauthenticated sequence-desync DoS
      decrypted = await decryptJson<typeof decrypted>({
        key: session.keys.m2dKey,
        envelope,
      });
      session.replay.assertAndMark(envelope.seq);
    } catch {
      return;
    }

    this.pairedDevices.touchLastSeen(fromDeviceId);
    this.onlineMobileIds.add(fromDeviceId);

    if (decrypted.kind === 'rpc_request') {
      await executeRemoteRpcRequest({
        core: this.core,
        deviceId: fromDeviceId,
        req: decrypted,
        confirmRemoteCommand: this.confirmRemoteCommand,
        respond: (ok, data, errorCode, errorMessage) =>
          this.sendEncryptedToDevice(fromDeviceId, {
            kind: 'rpc_response',
            requestId: decrypted.requestId,
            ok,
            ...(ok ? { data } : { errorCode, errorMessage }),
          }),
      });
    }
  }

  private prunePendingTokens(now = Date.now()): void {
    for (const [key, ticket] of this.pendingTokens.entries()) {
      if (ticket.used || ticket.expiresAt < now) {
        this.pendingTokens.delete(key);
      }
    }
  }

  private async handlePairingFrame(envelope: RemoteEnvelope, senderPub: string): Promise<void> {
    const identity = await this.ensureIdentity();
    const tempKeys = await deriveDirectionalKeys({
      roomId: identity.roomId,
      myPrivateKeyPkcs8B64: identity.ecdh.privateKeyPkcs8B64,
      myPublicKeyB64: identity.ecdh.publicKeyB64,
      peerPublicKeyB64: senderPub,
    });

    let msg: { kind?: string; proof?: PairingProofPayload };
    try {
      msg = await decryptJson<{ kind?: string; proof?: PairingProofPayload }>({
        key: tempKeys.m2dKey,
        envelope,
      });
    } catch {
      return;
    }

    if (msg.kind !== 'pair_request' || !msg.proof) return;
    const proof = msg.proof;
    if (proof.mobileX25519Pub !== senderPub || proof.mobileId !== envelope.fromDeviceId) return;

    let matchedTicket: PendingPairToken | null = null;
    this.prunePendingTokens(Date.now());
    for (const ticket of this.pendingTokens.values()) {
      const ok = await verifyPairingProof(proof, ticket.pairToken);
      if (ok) {
        matchedTicket = ticket;
        break;
      }
    }
    if (!matchedTicket) return;
    matchedTicket.used = true;

    const device = this.pairedDevices.register({
      id: proof.mobileId,
      label: proof.deviceLabel,
      publicKey: proof.mobileX25519Pub,
      signingKey: proof.mobileEd25519Pub,
    });

    const session: DeviceCryptoSession = {
      deviceId: device.id,
      keys: tempKeys,
      replay: new ReplayWindow(64),
      outSeq: 0,
    };
    session.replay.assertAndMark(envelope.seq);
    this.sessions.set(device.id, session);
    this.onlineMobileIds.add(device.id);

    await this.sendEncryptedToDevice(device.id, {
      kind: 'pair_confirmed',
      deviceId: device.id,
      sessionExpiresAt: device.expiresAt,
      snapshot: buildSanitizedSnapshot(this.core),
    });
  }

  private async maybeDispatchPush(event: AppEvent): Promise<void> {
    if (!this.isConnected() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const activeDevices = this.pairedDevices
      .listAll(false)
      .filter((d) => this.pairedDevices.isActive(d.id));
    if (activeDevices.length === 0) return;

    const pushSpec = buildPushNotificationSpec(event);
    if (!pushSpec || this.dispatchedPushKeys.has(pushSpec.dedupeKey)) return;
    this.dispatchedPushKeys.add(pushSpec.dedupeKey);
    if (this.dispatchedPushKeys.size > 500) {
      const oldest = this.dispatchedPushKeys.values().next().value;
      if (oldest) this.dispatchedPushKeys.delete(oldest);
    }

    const identity = await this.ensureIdentity();
    this.ws.send(
      JSON.stringify({
        type: 'push_dispatch',
        roomId: identity.roomId,
        eventType: pushSpec.eventType,
        title: pushSpec.title,
        body: pushSpec.body,
        accountId: pushSpec.accountId,
        taskId: pushSpec.taskId,
      })
    );
  }

  private async broadcastAppEvent(event: AppEvent): Promise<void> {
    if (!this.isConnected()) return;

    await this.maybeDispatchPush(event).catch(() => {});

    if (this.onlineMobileIds.size === 0) return;

    const payload = {
      kind: 'event',
      event: event.type,
      data: sanitizeRemoteAppEvent(event),
      emittedAt: Date.now(),
    };

    for (const deviceId of this.onlineMobileIds) {
      if (!this.pairedDevices.isActive(deviceId)) {
        this.onlineMobileIds.delete(deviceId);
        continue;
      }
      await this.sendEncryptedToDevice(deviceId, payload).catch(() => {});
    }
  }

  private async sendEncryptedToDevice(deviceId: string, payload: unknown): Promise<void> {
    const task = this.sendQueue.then(async () => {
      const directReady = this.directTransport?.hasClient(deviceId) ?? false;
      const relayReady = this.ws?.readyState === WebSocket.OPEN;
      if (!directReady && !relayReady) return;
      const stored = this.pairedDevices.getById(deviceId);
      if (!stored || !this.pairedDevices.isActive(deviceId)) return;

      const identity = await this.ensureIdentity();
      const session = await this.getOrCreateSession(deviceId, stored.publicKey);
      session.outSeq += 1;

      const envelope = await encryptJson({
        key: session.keys.d2mKey,
        roomId: identity.roomId,
        fromDeviceId: identity.desktopId,
        toDeviceId: deviceId,
        direction: 'd2m',
        seq: session.outSeq,
        payload,
      });

      if (directReady && this.directTransport?.sendToClient(deviceId, envelope)) {
        return;
      }
      if (relayReady && this.ws) {
        this.ws.send(JSON.stringify(envelope));
      }
    });
    this.sendQueue = task.catch(() => {});
    return task;
  }
}
