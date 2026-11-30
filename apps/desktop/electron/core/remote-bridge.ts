import path from 'node:path';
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
import type { AppEvent, PairedDevice, QueuedTaskFolder } from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { PairedDeviceRepository } from '../db/repositories.js';
import type { AppCore } from './app-core.js';
import { DirectPrivateTransport } from './direct-transport.js';

const RAW_ALLOWED_REMOTE_ACTIONS = new Set([
  'ping',
  'get_snapshot',
  'get_models',
  'list_tasks',
  'list_messages',
  'list_queue',
  'enqueue_task',
  'reorder_queue',
  'remove_queued_task',
  'stop_task',
  'respond_approval',
  'get_diff',
  'review_diff',
  'send_prompt',
  'register_push_subscription',
]);

export const ALLOWED_REMOTE_ACTIONS: ReadonlySet<string> = Object.freeze({
  has: (value: string) => RAW_ALLOWED_REMOTE_ACTIONS.has(value),
  get size() {
    return RAW_ALLOWED_REMOTE_ACTIONS.size;
  },
  [Symbol.iterator]: () => RAW_ALLOWED_REMOTE_ACTIONS[Symbol.iterator](),
  values: () => RAW_ALLOWED_REMOTE_ACTIONS.values(),
  keys: () => RAW_ALLOWED_REMOTE_ACTIONS.keys(),
  entries: () => RAW_ALLOWED_REMOTE_ACTIONS.entries(),
  forEach: (
    callbackfn: (value: string, value2: string, set: ReadonlySet<string>) => void,
    thisArg?: unknown
  ) => {
    RAW_ALLOWED_REMOTE_ACTIONS.forEach((v) =>
      callbackfn.call(thisArg, v, v, ALLOWED_REMOTE_ACTIONS)
    );
  },
});

export interface RemoteRiskAssessment {
  risky: boolean;
  reasons: string[];
}

const DESTRUCTIVE_PROMPT_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brm\s+-[a-z]*r[a-z]*f\b|\brm\s+-[a-z]*f[a-z]*r\b/i, reason: 'destructive rm -rf' },
  { pattern: /(?:^|\s)sudo\s+/i, reason: 'privileged sudo execution' },
  { pattern: /\bmkfs(?:\.[a-z0-9]+)?\b|\bdd\s+if=/i, reason: 'raw disk modification' },
  { pattern: /\bgit\s+push\s+(?:--force|-f)\b/i, reason: 'force git push' },
  { pattern: /\bdrop\s+(?:table|database)\b/i, reason: 'destructive SQL DROP' },
  {
    pattern: /(?:^|\s)(?:\/etc\/|\/System\/|~\/\.ssh\/?|\.\.\/\.\.|\/Users\/[^/\s]+\/\.ssh)/i,
    reason: 'sensitive or out-of-root host path reference',
  },
];

export function assessRemotePromptRisk(prompt: string): RemoteRiskAssessment {
  const reasons: string[] = [];
  for (const rule of DESTRUCTIVE_PROMPT_PATTERNS) {
    if (rule.pattern.test(prompt)) {
      reasons.push(rule.reason);
    }
  }
  return { risky: reasons.length > 0, reasons };
}

export type RemoteEnvelope = EncryptedEnvelope & { senderPub?: string };

export interface RemoteHostIdentity {
  roomId: string;
  desktopId: string;
  ecdh: ExportedKeyPair;
  signing: ExportedKeyPair;
}

export interface RemotePairingTicket {
  pairingUrl: string;
  pairToken: string;
  expiresAt: number;
  roomId: string;
  desktopId: string;
  relayUrl: string;
}

export interface RemoteRpcRequest {
  kind: 'rpc_request';
  requestId: string;
  action: string;
  payload?: Record<string, unknown>;
  sentAt?: number;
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
  private confirmRemoteCommand?: (req: {
    deviceId: string;
    accountId: string;
    prompt: string;
    reasons: string[];
  }) => Promise<boolean>;

  constructor(options: {
    core: AppCore;
    pairedDevices: PairedDeviceRepository;
    db: DatabaseSync;
    pwaBaseUrl?: string;
    confirmRemoteCommand?: (req: {
      deviceId: string;
      accountId: string;
      prompt: string;
      reasons: string[];
    }) => Promise<boolean>;
  }) {
    this.core = options.core;
    this.pairedDevices = options.pairedDevices;
    this.db = options.db;
    this.pwaBaseUrl = options.pwaBaseUrl ?? 'https://remote.multigravity.app';
    this.confirmRemoteCommand = options.confirmRemoteCommand;
  }

  setRemoteConfirmationHandler(
    handler:
      | ((req: {
          deviceId: string;
          accountId: string;
          prompt: string;
          reasons: string[];
        }) => Promise<boolean>)
      | undefined
  ): void {
    this.confirmRemoteCommand = handler;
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
    for (const [key, ticket] of this.pendingTokens.entries()) {
      if (ticket.used || ticket.expiresAt < now) {
        this.pendingTokens.delete(key);
      }
    }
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
    if (!this.unsubscribeBus) {
      this.unsubscribeBus = this.core.bus.subscribe((event) => {
        this.broadcastQueue = this.broadcastQueue
          .then(() => this.broadcastAppEvent(event))
          .catch(() => {});
      });
    }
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
    if (!this.unsubscribeBus) {
      this.unsubscribeBus = this.core.bus.subscribe((event) => {
        this.broadcastQueue = this.broadcastQueue
          .then(() => this.broadcastAppEvent(event))
          .catch(() => {});
      });
    }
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
      await this.handleRpcRequest(fromDeviceId, decrypted);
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

    // Verify single-use unexpired pairToken
    let matchedTicket: PendingPairToken | null = null;
    const now = Date.now();
    for (const ticket of this.pendingTokens.values()) {
      if (!ticket.used && ticket.expiresAt >= now) {
        const ok = await verifyPairingProof(proof, ticket.pairToken);
        if (ok) {
          matchedTicket = ticket;
          break;
        }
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
      snapshot: await this.buildSanitizedSnapshot(),
    });
  }

  private resolveAllowedFoldersForAccount(
    accountId: string,
    requestedFolders: unknown
  ): { ok: true; folders: QueuedTaskFolder[] } | { ok: false; rejectedPath: string } {
    if (!Array.isArray(requestedFolders) || requestedFolders.length === 0) {
      return { ok: true, folders: [] };
    }
    const accountTasks = this.core.tasks.listByAccount(accountId);
    const knownRoots = new Set<string>();
    for (const t of accountTasks) {
      for (const r of this.core.workspaceRoots.listByTask(t.id)) {
        knownRoots.add(path.resolve(r.folderPath));
      }
    }

    const validated: QueuedTaskFolder[] = [];
    for (const item of requestedFolders) {
      if (!item || typeof item !== 'object') {
        return { ok: false, rejectedPath: String(item) };
      }
      const rawPath = String((item as { folderPath?: unknown }).folderPath ?? '');
      const resolved = path.resolve(rawPath);
      if (!rawPath || rawPath.includes('..') || !knownRoots.has(resolved)) {
        return { ok: false, rejectedPath: rawPath || '(empty)' };
      }
      validated.push({
        folderPath: resolved,
        mode: (item as { mode?: unknown }).mode === 'read_only' ? 'read_only' : 'editable',
      });
    }
    return { ok: true, folders: validated };
  }

  private async verifyPromptSafety(
    deviceId: string,
    accountId: string,
    prompt: string
  ): Promise<{ allowed: boolean; code?: string; message?: string }> {
    const assessment = assessRemotePromptRisk(prompt);
    if (!assessment.risky) {
      return { allowed: true };
    }
    if (!this.confirmRemoteCommand) {
      return {
        allowed: false,
        code: 'DESKTOP_CONFIRMATION_REQUIRED',
        message: `Destructive or out-of-root remote command requires local desktop confirmation (${assessment.reasons.join(', ')}).`,
      };
    }
    const confirmed = await this.confirmRemoteCommand({
      deviceId,
      accountId,
      prompt,
      reasons: assessment.reasons,
    });
    if (!confirmed) {
      return {
        allowed: false,
        code: 'DESKTOP_CONFIRMATION_DECLINED',
        message: 'Local desktop user declined risky remote command.',
      };
    }
    return { allowed: true };
  }

  private async handleRpcRequest(deviceId: string, req: RemoteRpcRequest): Promise<void> {
    const payload = req.payload ?? {};
    const respond = (ok: boolean, data?: unknown, errorCode?: string, errorMessage?: string) =>
      this.sendEncryptedToDevice(deviceId, {
        kind: 'rpc_response',
        requestId: req.requestId,
        ok,
        ...(ok ? { data } : { errorCode, errorMessage }),
      });

    if (!ALLOWED_REMOTE_ACTIONS.has(req.action)) {
      this.core.logger.warn('remote-security', 'Blocked forbidden remote RPC action', {
        deviceId,
        action: req.action,
      });
      await respond(
        false,
        undefined,
        'FORBIDDEN_REMOTE_ACTION',
        `Action "${req.action}" is prohibited over remote control.`
      );
      return;
    }

    try {
      switch (req.action) {
        case 'ping':
          await respond(true, { pongAt: Date.now() });
          return;
        case 'get_snapshot':
          await respond(true, await this.buildSanitizedSnapshot());
          return;
        case 'get_models': {
          const accountId = String(payload.accountId ?? '');
          const models = await this.core.getAccountModels(accountId);
          await respond(true, { models });
          return;
        }
        case 'list_tasks': {
          const accountId = String(payload.accountId ?? '');
          await respond(true, { tasks: this.core.tasks.listByAccount(accountId) });
          return;
        }
        case 'list_messages': {
          const taskId = String(payload.taskId ?? '');
          const messages = this.core.listMessages(taskId).map((m) => ({
            ...m,
            content: redactSecrets(m.content),
          }));
          await respond(true, { messages });
          return;
        }
        case 'list_queue': {
          const accountId = String(payload.accountId ?? '');
          await respond(true, { items: this.core.taskQueue.listByAccount(accountId) });
          return;
        }
        case 'enqueue_task': {
          const accountId = String(payload.accountId ?? '');
          const prompt = String(payload.prompt ?? '');
          const folderCheck = this.resolveAllowedFoldersForAccount(accountId, payload.folders);
          if (!folderCheck.ok) {
            await respond(
              false,
              undefined,
              'FORBIDDEN_OUT_OF_ROOT',
              `Folder is outside pre-attached workspace roots: ${folderCheck.rejectedPath}`
            );
            return;
          }
          const riskCheck = await this.verifyPromptSafety(deviceId, accountId, prompt);
          if (!riskCheck.allowed) {
            await respond(false, undefined, riskCheck.code, riskCheck.message);
            return;
          }
          const item = this.core.taskQueue.enqueue({
            accountId,
            title: String(payload.title ?? (prompt.slice(0, 80) || 'Remote Queued Task')),
            prompt,
            model: String(payload.model ?? 'gemini-4-hydrogen'),
            effort: (payload.effort as 'low' | 'medium' | 'high' | 'xhigh' | 'fixed') ?? 'medium',
            folders: folderCheck.folders,
          });
          await respond(true, { item });
          return;
        }
        case 'reorder_queue': {
          const accountId = String(payload.accountId ?? '');
          const orderedIds = Array.isArray(payload.orderedIds)
            ? payload.orderedIds.map(String)
            : [];
          const items = this.core.taskQueue.reorder(accountId, orderedIds);
          await respond(true, { items });
          return;
        }
        case 'remove_queued_task': {
          const accountId = String(payload.accountId ?? '');
          const queueItemId = String(payload.queueItemId ?? '');
          const items = this.core.taskQueue.remove(accountId, queueItemId);
          await respond(true, { items });
          return;
        }
        case 'stop_task': {
          const taskId = String(payload.taskId ?? '');
          await this.core.stopTask(taskId);
          await respond(true, { stopped: true });
          return;
        }
        case 'respond_approval': {
          if (payload.skipApproval === true || payload.autoApproveAll === true) {
            await respond(
              false,
              undefined,
              'FORBIDDEN_REMOTE_ACTION',
              'Remote approval skipping is prohibited.'
            );
            return;
          }
          const approvalId = String(payload.approvalId ?? '');
          const approved = Boolean(payload.approved);
          const editedCommand =
            typeof payload.editedCommand === 'string' ? payload.editedCommand : undefined;
          await this.core.respondToApproval(approvalId, approved, editedCommand);
          await respond(true, { acknowledged: true });
          return;
        }
        case 'get_diff': {
          const taskId = String(payload.taskId ?? '');
          const changeSet = await this.core.refreshTaskDiff(taskId);
          await respond(true, { changeSet });
          return;
        }
        case 'review_diff': {
          const changeSetId = String(payload.changeSetId ?? '');
          const decision = payload.decision as 'approved' | 'rejected' | 'changes_requested';
          const comment = typeof payload.comment === 'string' ? payload.comment : undefined;
          const changeSet = await this.core.reviewTaskDiff(changeSetId, decision, comment);
          await respond(true, { changeSet });
          return;
        }
        case 'send_prompt': {
          const taskId = typeof payload.taskId === 'string' ? payload.taskId : null;
          const prompt = String(payload.prompt ?? '');
          const targetTask = taskId ? this.core.tasks.getById(taskId) : null;
          const accountId = targetTask?.accountId ?? String(payload.accountId ?? '');

          const folderCheck = this.resolveAllowedFoldersForAccount(accountId, payload.folders);
          if (!folderCheck.ok) {
            await respond(
              false,
              undefined,
              'FORBIDDEN_OUT_OF_ROOT',
              `Folder is outside pre-attached workspace roots: ${folderCheck.rejectedPath}`
            );
            return;
          }

          const riskCheck = await this.verifyPromptSafety(deviceId, accountId, prompt);
          if (!riskCheck.allowed) {
            await respond(false, undefined, riskCheck.code, riskCheck.message);
            return;
          }

          if (taskId) {
            if (!targetTask) {
              await respond(false, undefined, 'TASK_NOT_FOUND', `Task not found: ${taskId}`);
              return;
            }
            void this.core.sendPrompt(taskId, prompt).catch((err) => {
              this.core.logger.warn('remote', 'Remote sendPrompt failed', {
                taskId,
                error: err instanceof Error ? err.message : String(err),
              });
            });
            await respond(true, { taskId });
            return;
          }
          const model = String(payload.model ?? 'gemini-4-hydrogen');
          const effort =
            (payload.effort as 'low' | 'medium' | 'high' | 'xhigh' | 'fixed') ?? 'medium';
          const task = await this.core.createTask({
            accountId,
            title: prompt.slice(0, 80) || 'Remote Task',
            model,
            effort,
            folders: folderCheck.folders,
          });
          void this.core.sendPrompt(task.id, prompt).catch((err) => {
            this.core.logger.warn('remote', 'Remote sendPrompt failed', {
              taskId: task.id,
              error: err instanceof Error ? err.message : String(err),
            });
          });
          await respond(true, { task });
          return;
        }
        case 'register_push_subscription': {
          const subscription = payload.subscription;
          const json = subscription ? JSON.stringify(subscription) : null;
          const updated = this.pairedDevices.savePushSubscription(deviceId, json);
          await respond(true, { saved: Boolean(updated.pushSubscriptionJson) });
          return;
        }
        default:
          await respond(
            false,
            undefined,
            'FORBIDDEN_REMOTE_ACTION',
            `Prohibited action: ${req.action}`
          );
      }
    } catch (err) {
      await respond(
        false,
        undefined,
        'RPC_EXECUTION_ERROR',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  private sanitizeRemoteAppEvent(event: AppEvent): AppEvent {
    switch (event.type) {
      case 'task:updated':
        return {
          ...event,
          task: {
            ...event.task,
            title: redactSecrets(event.task.title),
          },
        };
      case 'account:project-added':
        return {
          ...event,
          project: {
            ...event.project,
            displayName: redactSecrets(event.project.displayName),
          },
        };
      case 'message:added':
        return {
          ...event,
          message: { ...event.message, content: redactSecrets(event.message.content) },
        };
      case 'message:delta':
        return {
          ...event,
          delta: redactSecrets(event.delta),
        };
      case 'messages:replaced':
        return {
          ...event,
          messages: event.messages.map((m) => ({
            ...m,
            content: redactSecrets(m.content),
          })),
        };
      case 'approval:requested':
        return {
          ...event,
          approval: {
            ...event.approval,
            title: redactSecrets(event.approval.title),
            commandOrPath: redactSecrets(event.approval.commandOrPath),
          },
        };
      default:
        return event;
    }
  }

  private async buildSanitizedSnapshot(): Promise<Record<string, unknown>> {
    const accounts = this.core.accounts.list().map((a) => ({
      id: a.id,
      label: a.label,
      status: a.status,
      updatedAt: a.updatedAt,
    }));
    const tasks = this.core.tasks.listAll().map((t) => ({
      ...t,
      title: redactSecrets(t.title),
    }));
    const pendingApprovals = this.core.approvals.listPending().map((a) => ({
      ...a,
      title: redactSecrets(a.title),
      commandOrPath: redactSecrets(a.commandOrPath),
    }));
    return {
      accounts,
      tasks,
      pendingApprovals,
    };
  }

  private async maybeDispatchPush(event: AppEvent): Promise<void> {
    if (!this.isConnected() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const activeDevices = this.pairedDevices
      .listAll(false)
      .filter((d) => this.pairedDevices.isActive(d.id));
    if (activeDevices.length === 0) return;

    let pushSpec: {
      eventType: 'task_done' | 'approval_needed' | 'quota_hit';
      title: string;
      body: string;
      accountId: string;
      taskId: string;
      dedupeKey: string;
    } | null = null;

    if (event.type === 'task:updated') {
      if (event.task.state === 'done') {
        pushSpec = {
          eventType: 'task_done',
          title: 'Task Completed',
          body: 'A task finished on your Multi-Gravity desktop.',
          accountId: event.task.accountId,
          taskId: event.task.id,
          dedupeKey: `task_done:${event.task.id}:${event.task.finishedAt ?? event.task.createdAt}`,
        };
      } else if (event.task.state === 'quota_hit') {
        pushSpec = {
          eventType: 'quota_hit',
          title: 'Account Quota Reached',
          body: 'An active account paused after hitting its model quota.',
          accountId: event.task.accountId,
          taskId: event.task.id,
          dedupeKey: `quota_hit:${event.task.id}`,
        };
      }
    } else if (event.type === 'approval:requested') {
      pushSpec = {
        eventType: 'approval_needed',
        title: 'Approval Needed',
        body: 'An agent action requires your approval in Multi-Gravity Remote.',
        accountId: event.approval.accountId,
        taskId: event.approval.taskId,
        dedupeKey: `approval_needed:${event.approval.id}`,
      };
    }

    if (!pushSpec || this.dispatchedPushKeys.has(pushSpec.dedupeKey)) return;
    this.dispatchedPushKeys.add(pushSpec.dedupeKey);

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
      data: this.sanitizeRemoteAppEvent(event),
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
