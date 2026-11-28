import http from 'node:http';
import { URL } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';
import type { PushSubscription } from 'web-push';
import {
  RelayPushService,
  type PushEventType,
  type PushSenderFn,
  type VapidKeyPair,
} from './push-service.js';

export type DeviceRole = 'desktop' | 'mobile';

export interface RelayWireRegister {
  type: 'register';
  roomId: string;
  deviceId: string;
  role: DeviceRole;
  protocolVersion: 1;
}

export interface RelayWirePing {
  type: 'ping';
  ts: number;
}

export interface RelayWireRevokeDevice {
  type: 'revoke_device';
  roomId: string;
  targetDeviceId: string;
}

export interface RelayWireCipherFrame {
  type: 'relay_frame';
  roomId: string;
  fromDeviceId: string;
  toDeviceId: string;
  direction: 'd2m' | 'm2d';
  seq: number;
  nonce: string;
  ciphertext: string;
  tag: string;
  senderPub?: string;
}

export interface RelayServerOptions {
  host?: string;
  port?: number;
  maxPayloadBytes?: number;
  heartbeatIntervalMs?: number;
  staleConnectionMs?: number;
  maxFramesPerWindow?: number;
  frameRateWindowMs?: number;
  maxConnectionsPerMinutePerIp?: number;
  vapidKeys?: VapidKeyPair;
  pushSender?: PushSenderFn;
}

interface ClientSession {
  ws: WebSocket;
  ip: string;
  roomId: string | null;
  deviceId: string | null;
  role: DeviceRole | null;
  lastSeen: number;
  frameTimestamps: number[];
}

interface RoomState {
  desktop?: ClientSession;
  mobiles: Map<string, ClientSession>;
  lastSeenDesktopAt: number | null;
}

const FORBIDDEN_PLAINTEXT_KEYS = new Set([
  'payload',
  'prompt',
  'command',
  'diff',
  'messages',
  'plaintext',
]);

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= 256;
}

export class RelayServer {
  private readonly options: Omit<Required<RelayServerOptions>, 'vapidKeys' | 'pushSender'>;
  private readonly httpServer: http.Server;
  private readonly wss: WebSocketServer;
  private readonly rooms = new Map<string, RoomState>();
  private readonly sessions = new Map<WebSocket, ClientSession>();
  private readonly ipConnectionHits = new Map<string, number[]>();
  readonly pushService: RelayPushService;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private listeningPort: number | null = null;

  constructor(options: RelayServerOptions = {}) {
    this.options = {
      host: options.host ?? '127.0.0.1',
      port: options.port ?? 0,
      maxPayloadBytes: options.maxPayloadBytes ?? 1024 * 1024,
      heartbeatIntervalMs: options.heartbeatIntervalMs ?? 20_000,
      staleConnectionMs: options.staleConnectionMs ?? 65_000,
      maxFramesPerWindow: options.maxFramesPerWindow ?? 60,
      frameRateWindowMs: options.frameRateWindowMs ?? 10_000,
      maxConnectionsPerMinutePerIp: options.maxConnectionsPerMinutePerIp ?? 120,
    };
    this.pushService = new RelayPushService({
      vapidKeys: options.vapidKeys,
      pushSender: options.pushSender,
    });

    this.httpServer = http.createServer((req, res) => {
      void this.handleHttpRequest(req, res);
    });

    this.wss = new WebSocketServer({
      server: this.httpServer,
      maxPayload: this.options.maxPayloadBytes,
    });

    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
  }

  async start(): Promise<{ port: number; host: string; url: string; httpUrl: string }> {
    if (this.listeningPort !== null) {
      return {
        port: this.listeningPort,
        host: this.options.host,
        url: `ws://${this.options.host}:${this.listeningPort}`,
        httpUrl: `http://${this.options.host}:${this.listeningPort}`,
      };
    }

    await new Promise<void>((resolve, reject) => {
      this.httpServer.once('error', reject);
      this.httpServer.listen(this.options.port, this.options.host, () => {
        this.httpServer.off('error', reject);
        resolve();
      });
    });

    const address = this.httpServer.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind relay HTTP/WebSocket address.');
    }
    this.listeningPort = address.port;

    this.heartbeatTimer = setInterval(
      () => this.pruneStaleSessions(),
      this.options.heartbeatIntervalMs
    );
    this.heartbeatTimer.unref?.();

    return {
      port: address.port,
      host: this.options.host,
      url: `ws://${this.options.host}:${address.port}`,
      httpUrl: `http://${this.options.host}:${address.port}`,
    };
  }

  async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    for (const session of this.sessions.keys()) {
      session.terminate();
    }
    this.sessions.clear();
    this.rooms.clear();

    await new Promise<void>((resolve) => {
      this.wss.close(() => {
        this.httpServer.close(() => resolve());
      });
    });
    this.listeningPort = null;
  }

  getStats(): { rooms: number; connections: number } {
    return {
      rooms: this.rooms.size,
      connections: this.sessions.size,
    };
  }

  private checkIpRateLimit(ip: string): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    const hits = (this.ipConnectionHits.get(ip) ?? []).filter((ts) => ts > cutoff);
    if (hits.length >= this.options.maxConnectionsPerMinutePerIp) {
      this.ipConnectionHits.set(ip, hits);
      return false;
    }
    hits.push(now);
    this.ipConnectionHits.set(ip, hits);
    return true;
  }

  private checkDeviceFrameRateLimit(session: ClientSession): boolean {
    const now = Date.now();
    const cutoff = now - this.options.frameRateWindowMs;
    session.frameTimestamps = session.frameTimestamps.filter((ts) => ts > cutoff);
    if (session.frameTimestamps.length >= this.options.maxFramesPerWindow) {
      return false;
    }
    session.frameTimestamps.push(now);
    return true;
  }

  private handleConnection(ws: WebSocket, req: http.IncomingMessage): void {
    const ip = req.socket.remoteAddress ?? 'unknown';
    if (!this.checkIpRateLimit(ip)) {
      this.sendJson(ws, {
        type: 'error',
        code: 'IP_RATE_LIMITED',
        message: 'Connection rate limit exceeded.',
      });
      ws.close(1008, 'Rate limit exceeded');
      return;
    }

    const session: ClientSession = {
      ws,
      ip,
      roomId: null,
      deviceId: null,
      role: null,
      lastSeen: Date.now(),
      frameTimestamps: [],
    };
    this.sessions.set(ws, session);

    ws.on('message', (data) => {
      const raw = typeof data === 'string' ? data : data.toString('utf8');
      this.handleMessage(session, raw);
    });

    ws.on('close', () => {
      this.detachSession(session);
      this.sessions.delete(ws);
    });

    ws.on('error', () => {
      this.detachSession(session);
      this.sessions.delete(ws);
    });
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private getOrCreateRoom(roomId: string): RoomState {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = { mobiles: new Map(), lastSeenDesktopAt: null };
      this.rooms.set(roomId, room);
    }
    return room;
  }

  private broadcastPresence(roomId: string, room: RoomState): void {
    const msg = {
      type: 'presence',
      roomId,
      desktopOnline: Boolean(room.desktop && room.desktop.ws.readyState === WebSocket.OPEN),
      lastSeenDesktopAt: room.lastSeenDesktopAt,
    };
    for (const mobile of room.mobiles.values()) {
      this.sendJson(mobile.ws, msg);
    }
  }

  private handleMessage(session: ClientSession, raw: string): void {
    let parsed: Record<string, unknown>;
    try {
      const candidate = JSON.parse(raw) as unknown;
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        throw new Error('Invalid frame object');
      }
      parsed = candidate as Record<string, unknown>;
    } catch {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'INVALID_JSON',
        message: 'Malformed JSON frame.',
      });
      return;
    }

    // Reject frames that attempt to carry unencrypted plaintext keys
    for (const forbidden of FORBIDDEN_PLAINTEXT_KEYS) {
      if (forbidden in parsed) {
        this.sendJson(session.ws, {
          type: 'error',
          code: 'PLAINTEXT_FORBIDDEN',
          message: `Relay rejects plaintext field "${forbidden}". Use E2EE ciphertext envelopes only.`,
        });
        return;
      }
    }

    session.lastSeen = Date.now();
    const type = parsed.type;

    if (type === 'ping') {
      if (session.role === 'desktop' && session.roomId) {
        const room = this.rooms.get(session.roomId);
        if (room) room.lastSeenDesktopAt = session.lastSeen;
      }
      this.sendJson(session.ws, { type: 'pong', ts: session.lastSeen });
      return;
    }

    if (type === 'register') {
      this.handleRegister(session, parsed as unknown as Partial<RelayWireRegister>);
      return;
    }

    if (!session.roomId || !session.deviceId || !session.role) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'UNREGISTERED',
        message: 'Client must register before sending frames.',
      });
      return;
    }

    if (type === 'revoke_device') {
      this.handleRevokeDevice(session, parsed as unknown as Partial<RelayWireRevokeDevice>);
      return;
    }

    if (type === 'push_dispatch') {
      void this.handleWsPushDispatch(session, parsed);
      return;
    }

    if (type === 'relay_frame') {
      this.handleRelayFrame(session, parsed as unknown as Partial<RelayWireCipherFrame>);
      return;
    }

    this.sendJson(session.ws, {
      type: 'error',
      code: 'UNKNOWN_MESSAGE_TYPE',
      message: `Unsupported message type: ${String(type)}`,
    });
  }

  private handleRegister(session: ClientSession, msg: Partial<RelayWireRegister>): void {
    if (
      !isNonEmptyString(msg.roomId) ||
      !isNonEmptyString(msg.deviceId) ||
      (msg.role !== 'desktop' && msg.role !== 'mobile') ||
      msg.protocolVersion !== 1
    ) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'INVALID_REGISTER',
        message: 'Registration requires valid roomId, deviceId, role, and protocolVersion=1.',
      });
      return;
    }

    this.detachSession(session);

    session.roomId = msg.roomId;
    session.deviceId = msg.deviceId;
    session.role = msg.role;

    const room = this.getOrCreateRoom(msg.roomId);
    if (msg.role === 'desktop') {
      if (room.desktop && room.desktop.ws !== session.ws) {
        room.desktop.ws.close(1000, 'Replaced by newer desktop connection');
      }
      room.desktop = session;
      room.lastSeenDesktopAt = Date.now();
    } else {
      const existing = room.mobiles.get(msg.deviceId);
      if (existing && existing.ws !== session.ws) {
        existing.ws.close(1000, 'Replaced by newer mobile connection');
      }
      room.mobiles.set(msg.deviceId, session);
    }

    this.sendJson(session.ws, {
      type: 'registered',
      roomId: msg.roomId,
      deviceId: msg.deviceId,
      desktopOnline: Boolean(room.desktop && room.desktop.ws.readyState === WebSocket.OPEN),
      lastSeenDesktopAt: room.lastSeenDesktopAt,
    });

    if (msg.role === 'desktop') {
      this.broadcastPresence(msg.roomId, room);
    }
  }

  private handleRevokeDevice(session: ClientSession, msg: Partial<RelayWireRevokeDevice>): void {
    if (
      session.role !== 'desktop' ||
      msg.roomId !== session.roomId ||
      !isNonEmptyString(msg.targetDeviceId)
    ) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'FORBIDDEN_CONTROL_FRAME',
        message: 'Only the room desktop host may disconnect a paired device.',
      });
      return;
    }
    const room = this.rooms.get(session.roomId!);
    const target = room?.mobiles.get(msg.targetDeviceId);
    if (target) {
      this.sendJson(target.ws, {
        type: 'error',
        code: 'DEVICE_REVOKED',
        message: 'This device has been revoked by the desktop host.',
      });
      target.ws.close(4003, 'Device revoked');
      room?.mobiles.delete(msg.targetDeviceId);
    }
    this.pushService.unsubscribe(session.roomId!, msg.targetDeviceId);
  }

  private handleRelayFrame(session: ClientSession, frame: Partial<RelayWireCipherFrame>): void {
    if (!this.checkDeviceFrameRateLimit(session)) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Frame rate limit exceeded for this device.',
      });
      return;
    }

    if (
      frame.roomId !== session.roomId ||
      frame.fromDeviceId !== session.deviceId ||
      !isNonEmptyString(frame.toDeviceId) ||
      (frame.direction !== 'd2m' && frame.direction !== 'm2d') ||
      typeof frame.seq !== 'number' ||
      !Number.isSafeInteger(frame.seq) ||
      frame.seq < 1 ||
      typeof frame.nonce !== 'string' ||
      typeof frame.ciphertext !== 'string' ||
      typeof frame.tag !== 'string'
    ) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'INVALID_RELAY_FRAME',
        message: 'Malformed E2EE relay_frame envelope.',
      });
      return;
    }

    const room = this.rooms.get(session.roomId!);
    if (!room) return;

    if (session.role === 'desktop') {
      room.lastSeenDesktopAt = Date.now();
    }

    // Blind forwarding rules:
    // - mobile may ONLY target the room's desktop (blocks mobile-to-mobile lateral forwarding)
    // - desktop may target a registered mobile in the same room
    let target: ClientSession | undefined;
    if (session.role === 'mobile') {
      if (frame.direction !== 'm2d') {
        this.sendJson(session.ws, {
          type: 'error',
          code: 'INVALID_DIRECTION',
          message: 'Mobile devices may only send m2d frames.',
        });
        return;
      }
      if (!room.desktop || room.desktop.deviceId !== frame.toDeviceId) {
        this.sendJson(session.ws, {
          type: 'error',
          code: 'TARGET_OFFLINE',
          toDeviceId: frame.toDeviceId,
          message: 'Desktop host is offline.',
        });
        return;
      }
      target = room.desktop;
    } else {
      if (frame.direction !== 'd2m') {
        this.sendJson(session.ws, {
          type: 'error',
          code: 'INVALID_DIRECTION',
          message: 'Desktop host may only send d2m frames.',
        });
        return;
      }
      target = room.mobiles.get(frame.toDeviceId);
    }

    if (!target || target.ws.readyState !== WebSocket.OPEN) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'TARGET_OFFLINE',
        toDeviceId: frame.toDeviceId,
        message: `Target device ${frame.toDeviceId} is offline.`,
      });
      return;
    }

    // Forward opaque E2EE envelope blindly
    this.sendJson(target.ws, {
      type: 'relay_frame',
      roomId: frame.roomId,
      fromDeviceId: frame.fromDeviceId,
      toDeviceId: frame.toDeviceId,
      direction: frame.direction,
      seq: frame.seq,
      nonce: frame.nonce,
      ciphertext: frame.ciphertext,
      tag: frame.tag,
      ...(typeof frame.senderPub === 'string' ? { senderPub: frame.senderPub } : {}),
    });
  }

  private detachSession(session: ClientSession): void {
    if (!session.roomId || !session.deviceId) return;
    const room = this.rooms.get(session.roomId);
    if (!room) return;

    if (session.role === 'desktop' && room.desktop === session) {
      room.desktop = undefined;
      room.lastSeenDesktopAt = Date.now();
      this.broadcastPresence(session.roomId, room);
    } else if (session.role === 'mobile') {
      const existing = room.mobiles.get(session.deviceId);
      if (existing === session) {
        room.mobiles.delete(session.deviceId);
      }
    }

    if (!room.desktop && room.mobiles.size === 0 && room.lastSeenDesktopAt === null) {
      this.rooms.delete(session.roomId);
    }
  }

  private async handleWsPushDispatch(
    session: ClientSession,
    msg: Record<string, unknown>
  ): Promise<void> {
    if (session.role !== 'desktop' || !session.roomId || msg.roomId !== session.roomId) {
      this.sendJson(session.ws, {
        type: 'error',
        code: 'FORBIDDEN_CONTROL_FRAME',
        message: 'Only the room desktop host may dispatch push notifications.',
      });
      return;
    }
    const eventType = String(msg.eventType ?? '') as PushEventType;
    if (eventType !== 'task_done' && eventType !== 'approval_needed' && eventType !== 'quota_hit') {
      return;
    }
    await this.pushService.dispatch({
      roomId: session.roomId,
      targetDeviceId: typeof msg.targetDeviceId === 'string' ? msg.targetDeviceId : undefined,
      payload: {
        eventType,
        title: String(msg.title ?? 'Multi-Gravity'),
        body: String(msg.body ?? ''),
        accountId: String(msg.accountId ?? ''),
        taskId: String(msg.taskId ?? ''),
      },
    });
  }

  private async readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  }

  private async handleHttpRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const corsHeaders = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'content-type': 'application/json',
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/healthz' && req.method === 'GET') {
      res.writeHead(200, corsHeaders);
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'multigravity-relay',
          rooms: this.rooms.size,
          connections: this.sessions.size,
        })
      );
      return;
    }

    if (url.pathname === '/push/vapid-public-key' && req.method === 'GET') {
      res.writeHead(200, corsHeaders);
      res.end(JSON.stringify({ publicKey: this.pushService.getVapidPublicKey() }));
      return;
    }

    if (url.pathname === '/push/subscribe' && req.method === 'POST') {
      try {
        const body = await this.readJsonBody(req);
        const roomId = String(body.roomId ?? '');
        const deviceId = String(body.deviceId ?? '');
        const subscription = body.subscription as PushSubscription | undefined;
        if (!roomId || !deviceId || !subscription?.endpoint) {
          res.writeHead(400, corsHeaders);
          res.end(JSON.stringify({ error: 'roomId, deviceId, and valid subscription required' }));
          return;
        }
        this.pushService.subscribe(roomId, deviceId, subscription);
        res.writeHead(201, corsHeaders);
        res.end(JSON.stringify({ subscribed: true }));
      } catch {
        res.writeHead(400, corsHeaders);
        res.end(JSON.stringify({ error: 'Invalid subscription payload' }));
      }
      return;
    }

    if (url.pathname === '/push/dispatch' && req.method === 'POST') {
      try {
        const body = await this.readJsonBody(req);
        const roomId = String(body.roomId ?? '');
        const eventType = String(body.eventType ?? '') as PushEventType;
        if (
          !roomId ||
          (eventType !== 'task_done' &&
            eventType !== 'approval_needed' &&
            eventType !== 'quota_hit')
        ) {
          res.writeHead(400, corsHeaders);
          res.end(JSON.stringify({ error: 'Invalid push dispatch parameters' }));
          return;
        }
        const result = await this.pushService.dispatch({
          roomId,
          targetDeviceId: typeof body.targetDeviceId === 'string' ? body.targetDeviceId : undefined,
          payload: {
            eventType,
            title: String(body.title ?? 'Multi-Gravity'),
            body: String(body.body ?? ''),
            accountId: String(body.accountId ?? ''),
            taskId: String(body.taskId ?? ''),
          },
        });
        res.writeHead(200, corsHeaders);
        res.end(JSON.stringify(result));
      } catch {
        res.writeHead(400, corsHeaders);
        res.end(JSON.stringify({ error: 'Invalid dispatch body' }));
      }
      return;
    }

    res.writeHead(404, corsHeaders);
    res.end(JSON.stringify({ error: 'Not found' }));
  }

  private pruneStaleSessions(): void {
    const cutoff = Date.now() - this.options.staleConnectionMs;
    for (const [ws, session] of this.sessions.entries()) {
      if (session.lastSeen < cutoff) {
        ws.close(1001, 'Heartbeat timeout');
      }
    }
  }
}

export function createRelayServer(options?: RelayServerOptions): RelayServer {
  return new RelayServer(options);
}
