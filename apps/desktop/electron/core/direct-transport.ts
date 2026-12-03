import http from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { isPrivateOrTailscaleHost, type EncryptedEnvelope } from '@multigravity/crypto';

export { isPrivateOrTailscaleHost };

export type DirectEnvelope = EncryptedEnvelope & { senderPub?: string };

/**
 * Opt-in direct private-network / Tailscale E2EE WebSocket listener.
 * Binds strictly to private/Tailscale hosts and speaks mg-e2ee-v1 wire frames
 * directly with the Mobile PWA, bypassing any cloud Relay when reachable.
 */
export class DirectPrivateTransport {
  private readonly bindHost: string;
  private readonly requestedPort: number;
  private readonly roomId: string;
  private readonly onEnvelope: (envelope: DirectEnvelope) => Promise<void> | void;
  private readonly clients = new Map<string, WebSocket>();
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private listeningPort: number | null = null;

  constructor(options: {
    bindHost: string;
    port?: number;
    roomId: string;
    onEnvelope: (envelope: DirectEnvelope) => Promise<void> | void;
  }) {
    if (!isPrivateOrTailscaleHost(options.bindHost)) {
      throw new Error(
        `Refusing to bind direct transport to non-private/non-Tailscale host: ${options.bindHost}`
      );
    }
    this.bindHost = options.bindHost.trim();
    this.requestedPort = options.port ?? 0;
    this.roomId = options.roomId;
    this.onEnvelope = options.onEnvelope;
  }

  async start(): Promise<{ host: string; port: number; url: string }> {
    if (this.listeningPort !== null) {
      return this.getEndpoint()!;
    }

    const server = http.createServer((req, res) => {
      if (req.url === '/healthz') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', transport: 'direct-private' }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const wss = new WebSocketServer({ server, maxPayload: 1024 * 1024 });

    wss.on('connection', (ws) => {
      let registeredDeviceId: string | null = null;

      ws.on('message', (data) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(typeof data === 'string' ? data : data.toString('utf8')) as Record<
            string,
            unknown
          >;
        } catch {
          return;
        }

        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          return;
        }

        if (msg.type === 'register') {
          if (
            msg.roomId !== this.roomId ||
            msg.role !== 'mobile' ||
            typeof msg.deviceId !== 'string'
          ) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'INVALID_REGISTER',
                message: 'Direct registration requires matching roomId and mobile deviceId.',
              })
            );
            return;
          }
          registeredDeviceId = msg.deviceId;
          this.clients.set(registeredDeviceId, ws);
          ws.send(
            JSON.stringify({
              type: 'registered',
              roomId: this.roomId,
              deviceId: registeredDeviceId,
              desktopOnline: true,
              lastSeenDesktopAt: Date.now(),
            })
          );
          return;
        }

        if (
          msg.type === 'relay_frame' &&
          registeredDeviceId &&
          msg.fromDeviceId === registeredDeviceId
        ) {
          void this.onEnvelope(msg as unknown as DirectEnvelope);
        }
      });

      ws.on('close', () => {
        if (registeredDeviceId && this.clients.get(registeredDeviceId) === ws) {
          this.clients.delete(registeredDeviceId);
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.requestedPort, this.bindHost, () => {
        server.off('error', reject);
        resolve();
      });
    });

    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind direct private transport.');
    }

    this.httpServer = server;
    this.wss = wss;
    this.listeningPort = addr.port;
    return this.getEndpoint()!;
  }

  getEndpoint(): { host: string; port: number; url: string } | null {
    if (this.listeningPort === null) return null;
    const hostFormatted = this.bindHost.includes(':') ? `[${this.bindHost}]` : this.bindHost;
    return {
      host: this.bindHost,
      port: this.listeningPort,
      url: `ws://${hostFormatted}:${this.listeningPort}`,
    };
  }

  hasClient(deviceId: string): boolean {
    const ws = this.clients.get(deviceId);
    return Boolean(ws && ws.readyState === WebSocket.OPEN);
  }

  hasAnyClient(): boolean {
    for (const ws of this.clients.values()) {
      if (ws.readyState === WebSocket.OPEN) return true;
    }
    return false;
  }

  sendToClient(deviceId: string, payload: unknown): boolean {
    const ws = this.clients.get(deviceId);
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  }

  disconnectClient(deviceId: string): void {
    const ws = this.clients.get(deviceId);
    if (!ws) return;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'error',
          code: 'DEVICE_REVOKED',
          message: 'This device has been revoked by the desktop host.',
        })
      );
      ws.close(4003, 'Device revoked');
    }
    this.clients.delete(deviceId);
  }

  async stop(): Promise<void> {
    for (const ws of this.clients.values()) {
      ws.terminate();
    }
    this.clients.clear();
    if (this.wss && this.httpServer) {
      const wss = this.wss;
      const srv = this.httpServer;
      this.wss = null;
      this.httpServer = null;
      this.listeningPort = null;
      await new Promise<void>((resolve) => {
        wss.close(() => srv.close(() => resolve()));
      });
    }
  }
}
