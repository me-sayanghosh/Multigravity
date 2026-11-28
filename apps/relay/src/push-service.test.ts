import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import { createRelayServer, type RelayServer } from './index.js';

describe('Relay Web Push (VAPID) & PWA Service Worker handler (Step 103)', () => {
  const servers: RelayServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
  });

  it('registers VAPID push subscriptions, dispatches push payloads, and triggers SW notifications for task_done, approval_needed, quota_hit', async () => {
    const delivered: Array<{ endpoint: string; payload: Record<string, unknown> }> = [];
    const server = createRelayServer({
      pushSender: async (sub, payloadJson) => {
        delivered.push({
          endpoint: sub.endpoint,
          payload: JSON.parse(payloadJson) as Record<string, unknown>,
        });
      },
    });
    servers.push(server);
    const info = await server.start();

    const keyRes = await fetch(`${info.httpUrl}/push/vapid-public-key`);
    expect(keyRes.status).toBe(200);
    const keyBody = (await keyRes.json()) as { publicKey: string };
    expect(keyBody.publicKey.length).toBeGreaterThan(20);

    const subRes = await fetch(`${info.httpUrl}/push/subscribe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        roomId: 'room-push-1',
        deviceId: 'mob-push-1',
        subscription: {
          endpoint: 'https://push.example/sub/123',
          keys: { p256dh: 'abc', auth: 'def' },
        },
      }),
    });
    expect(subRes.status).toBe(201);

    const events = [
      {
        eventType: 'task_done',
        title: 'Task Done: Refactor API',
        body: 'Work Pro finished successfully.',
        accountId: 'acc-1',
        taskId: 'task-1',
      },
      {
        eventType: 'approval_needed',
        title: 'Approval Needed',
        body: 'Work Pro wants to run npm test.',
        accountId: 'acc-1',
        taskId: 'task-2',
      },
      {
        eventType: 'quota_hit',
        title: 'Quota Reached',
        body: 'Personal hit account quota.',
        accountId: 'acc-2',
        taskId: 'task-3',
      },
    ] as const;

    for (const ev of events) {
      const res = await fetch(`${info.httpUrl}/push/dispatch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ roomId: 'room-push-1', ...ev }),
      });
      expect(res.status).toBe(200);
    }

    expect(delivered).toHaveLength(3);

    // Execute real apps/pwa/public/sw.js push listener in vm for all 3 delivered payloads
    const swPath = path.resolve(process.cwd(), 'apps/pwa/public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf8');
    const handlers = new Map<string, (ev: unknown) => void>();
    const shownNotifications: Array<{ title: string; options: Record<string, unknown> }> = [];

    vm.runInNewContext(swSource, {
      self: {
        location: { origin: 'https://remote.multigravity.app' },
        addEventListener: (name: string, fn: (ev: unknown) => void) => handlers.set(name, fn),
        registration: {
          showNotification: async (title: string, options: Record<string, unknown>) => {
            shownNotifications.push({ title, options });
          },
        },
      },
      caches: {},
      clients: {},
    });

    const pushHandler = handlers.get('push')!;
    for (const item of delivered) {
      let waited: Promise<unknown> | undefined;
      pushHandler({
        data: { json: () => item.payload },
        waitUntil: (p: Promise<unknown>) => {
          waited = p;
        },
      });
      await waited;
    }

    expect(shownNotifications.map((n) => n.options.tag)).toEqual([
      'task_done:task-1',
      'approval_needed:task-2',
      'quota_hit:task-3',
    ]);
    expect(shownNotifications[1]?.options.requireInteraction).toBe(true);
  });
});
