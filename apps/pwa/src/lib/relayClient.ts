import {
  createPairingProof,
  decryptJson,
  encryptJson,
  type DirectionalSessionKeys,
  type EncryptedEnvelope,
  ReplayWindow,
} from '@multigravity/crypto';
import type { StoredPairingRecord } from './pairingStore';

export type SocketConnectionState = 'disconnected' | 'connecting' | 'connected';

export interface RelayClientStatus {
  socketState: SocketConnectionState;
  desktopOnline: boolean;
  lastSeenDesktopAt: number | null;
  revoked: boolean;
  error: string | null;
}

export interface DecryptedRemoteEvent {
  kind: 'event' | 'pair_confirmed';
  event?: string;
  data?: unknown;
  emittedAt?: number;
  deviceId?: string;
  sessionExpiresAt?: number;
  snapshot?: Record<string, unknown>;
}

export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (ev: unknown) => void
  ): void;
  removeEventListener?(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (ev: unknown) => void
  ): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

const WS_OPEN = 1;

export function formatDesktopStatusBanner(status: RelayClientStatus): {
  tone: 'online' | 'offline' | 'revoked';
  text: string;
} {
  if (status.revoked) {
    return {
      tone: 'revoked',
      text: 'This device has been revoked by your desktop host. Re-pair to restore access.',
    };
  }
  if (status.desktopOnline && status.socketState === 'connected') {
    return {
      tone: 'online',
      text: 'Desktop online • E2EE Connected',
    };
  }
  const lastSeenText = status.lastSeenDesktopAt
    ? new Date(status.lastSeenDesktopAt).toLocaleString()
    : 'Never';
  return {
    tone: 'offline',
    text: `Desktop offline (last seen ${lastSeenText})`,
  };
}

export class PwaRelayClient {
  private readonly record: StoredPairingRecord;
  private readonly keys: DirectionalSessionKeys;
  private readonly wsFactory: WebSocketFactory;
  private readonly baseReconnectMs: number;
  private readonly maxReconnectMs: number;
  private readonly replay = new ReplayWindow(64);
  private ws: WebSocketLike | null = null;
  private outSeq = 0;
  private stopped = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private inboundQueue: Promise<void> = Promise.resolve();

  private status: RelayClientStatus = {
    socketState: 'disconnected',
    desktopOnline: false,
    lastSeenDesktopAt: null,
    revoked: false,
    error: null,
  };

  private readonly statusListeners = new Set<(s: RelayClientStatus) => void>();
  private readonly eventListeners = new Set<(ev: DecryptedRemoteEvent) => void>();
  private readonly pendingRpcs = new Map<
    string,
    {
      resolve: (data: unknown) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  constructor(options: {
    record: StoredPairingRecord;
    keys: DirectionalSessionKeys;
    wsFactory?: WebSocketFactory;
    baseReconnectMs?: number;
    maxReconnectMs?: number;
  }) {
    this.record = options.record;
    this.keys = options.keys;
    this.wsFactory =
      options.wsFactory ?? ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
    this.baseReconnectMs = options.baseReconnectMs ?? 1000;
    this.maxReconnectMs = options.maxReconnectMs ?? 15_000;
  }

  getStatus(): RelayClientStatus {
    return { ...this.status };
  }

  onStatusChange(listener: (status: RelayClientStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.getStatus());
    return () => this.statusListeners.delete(listener);
  }

  onEvent(listener: (ev: DecryptedRemoteEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  connect(): void {
    if (this.stopped) return;
    this.stopped = false;
    this.openSocket();
  }

  disconnect(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const pending of this.pendingRpcs.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Relay client disconnected.'));
    }
    this.pendingRpcs.clear();
    if (this.ws) {
      try {
        this.ws.close(1000, 'PWA disconnect');
      } catch {
        // ignore close failure
      }
      this.ws = null;
    }
    this.updateStatus({ socketState: 'disconnected', desktopOnline: false });
  }

  async sendPairRequest(): Promise<void> {
    if (!this.ws || this.ws.readyState !== WS_OPEN) {
      throw new Error('Relay socket is not connected.');
    }
    const proof = await createPairingProof({
      roomId: this.record.roomId,
      desktopId: this.record.desktopId,
      mobileId: this.record.mobileId,
      deviceLabel: this.record.deviceLabel,
      mobileX25519Pub: this.record.mobileX25519.publicKeyB64,
      mobileEd25519Pub: this.record.mobileSigning.publicKeyB64,
      mobileEd25519Priv: this.record.mobileSigning.privateKeyPkcs8B64,
      pairToken: this.record.pairToken,
    });
    this.outSeq += 1;
    const env = await encryptJson({
      key: this.keys.m2dKey,
      roomId: this.record.roomId,
      fromDeviceId: this.record.mobileId,
      toDeviceId: this.record.desktopId,
      direction: 'm2d',
      seq: this.outSeq,
      payload: { kind: 'pair_request', proof },
    });
    this.ws.send(
      JSON.stringify({
        ...env,
        senderPub: this.record.mobileX25519.publicKeyB64,
      })
    );
  }

  async callRpc<T = unknown>(
    action: string,
    payload: Record<string, unknown> = {},
    timeoutMs = 8000
  ): Promise<T> {
    if (this.status.revoked) {
      throw new Error('Device revoked.');
    }
    if (!this.ws || this.ws.readyState !== WS_OPEN) {
      throw new Error('Desktop relay connection is offline.');
    }

    const requestId = `rpc-${globalThis.crypto.randomUUID()}`;
    this.outSeq += 1;
    const envelope = await encryptJson({
      key: this.keys.m2dKey,
      roomId: this.record.roomId,
      fromDeviceId: this.record.mobileId,
      toDeviceId: this.record.desktopId,
      direction: 'm2d',
      seq: this.outSeq,
      payload: {
        kind: 'rpc_request',
        requestId,
        action,
        payload,
        sentAt: Date.now(),
      },
    });

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpcs.delete(requestId);
        reject(new Error(`Remote RPC timed out: ${action}`));
      }, timeoutMs);

      this.pendingRpcs.set(requestId, {
        resolve: resolve as (data: unknown) => void,
        reject,
        timer,
      });

      try {
        this.ws!.send(JSON.stringify(envelope));
      } catch (err) {
        clearTimeout(timer);
        this.pendingRpcs.delete(requestId);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private openSocket(): void {
    this.updateStatus({ socketState: 'connecting', error: null });
    const ws = this.wsFactory(this.record.relayUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.reconnectAttempt = 0;
      this.updateStatus({ socketState: 'connected', error: null });
      ws.send(
        JSON.stringify({
          type: 'register',
          roomId: this.record.roomId,
          deviceId: this.record.mobileId,
          role: 'mobile',
          protocolVersion: 1,
        })
      );

      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WS_OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        }
      }, 20_000);
    });

    ws.addEventListener('message', (ev) => {
      const rawData = (ev as { data?: unknown }).data;
      const text =
        typeof rawData === 'string'
          ? rawData
          : rawData instanceof ArrayBuffer
            ? new TextDecoder().decode(rawData)
            : String(rawData ?? '');
      this.inboundQueue = this.inboundQueue
        .then(() => this.handleWireMessage(text))
        .catch(() => {});
    });

    ws.addEventListener('error', () => {
      this.updateStatus({ error: 'Relay WebSocket connection error' });
    });

    ws.addEventListener('close', () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.updateStatus({ socketState: 'disconnected', desktopOnline: false });
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.status.revoked) return;
    const delay = Math.min(this.baseReconnectMs * 2 ** this.reconnectAttempt, this.maxReconnectMs);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      if (!this.stopped && !this.status.revoked) {
        this.openSocket();
      }
    }, delay);
  }

  private async handleWireMessage(raw: string): Promise<void> {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'registered' || msg.type === 'presence') {
      this.updateStatus({
        desktopOnline: Boolean(msg.desktopOnline),
        lastSeenDesktopAt:
          typeof msg.lastSeenDesktopAt === 'number'
            ? msg.lastSeenDesktopAt
            : this.status.lastSeenDesktopAt,
      });
      return;
    }

    if (msg.type === 'error') {
      if (msg.code === 'DEVICE_REVOKED') {
        this.updateStatus({
          revoked: true,
          desktopOnline: false,
          error: String(msg.message ?? 'Device revoked'),
        });
        this.disconnect();
        return;
      }
      this.updateStatus({ error: String(msg.message ?? msg.code ?? 'Relay error') });
      return;
    }

    if (msg.type !== 'relay_frame') return;

    const envelope = msg as unknown as EncryptedEnvelope;
    if (
      envelope.roomId !== this.record.roomId ||
      envelope.toDeviceId !== this.record.mobileId ||
      envelope.fromDeviceId !== this.record.desktopId ||
      envelope.direction !== 'd2m'
    ) {
      return;
    }

    try {
      // Authenticate AEAD ciphertext before advancing the replay window to prevent sequence-desync DoS
      const decrypted = await decryptJson<Record<string, unknown>>({
        key: this.keys.d2mKey,
        envelope,
      });
      this.replay.assertAndMark(envelope.seq);

      if (decrypted.kind === 'rpc_response') {
        const requestId = String(decrypted.requestId ?? '');
        const pending = this.pendingRpcs.get(requestId);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingRpcs.delete(requestId);
          if (decrypted.ok) {
            pending.resolve(decrypted.data);
          } else {
            pending.reject(
              new Error(String(decrypted.errorMessage ?? decrypted.errorCode ?? 'Remote RPC error'))
            );
          }
        }
        return;
      }

      if (decrypted.kind === 'pair_confirmed' || decrypted.kind === 'event') {
        const event = decrypted as unknown as DecryptedRemoteEvent;
        if (event.event === 'device_revoked') {
          this.updateStatus({ revoked: true, desktopOnline: false });
          this.disconnect();
        }
        for (const listener of this.eventListeners) {
          listener(event);
        }
      }
    } catch {
      // Ignore tampered or replayed ciphertext envelopes
    }
  }

  private updateStatus(patch: Partial<RelayClientStatus>): void {
    this.status = { ...this.status, ...patch };
    const snap = this.getStatus();
    for (const listener of this.statusListeners) {
      listener(snap);
    }
  }
}
