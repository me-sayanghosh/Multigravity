import * as webpushNs from 'web-push';
import type { PushSubscription } from 'web-push';

const webpush = ((webpushNs as unknown as { default?: typeof import('web-push') }).default ??
  webpushNs) as typeof import('web-push');

export type PushEventType = 'task_done' | 'approval_needed' | 'quota_hit';

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
  subject?: string;
}

export interface StoredPushEntry {
  roomId: string;
  deviceId: string;
  subscription: PushSubscription;
  registeredAt: number;
}

export interface PushNotificationPayload {
  eventType: PushEventType;
  title: string;
  body: string;
  accountId: string;
  taskId: string;
  url?: string;
}

export type PushSenderFn = (subscription: PushSubscription, payloadJson: string) => Promise<void>;

export class RelayPushService {
  private readonly vapid: Required<VapidKeyPair>;
  private readonly subscriptions = new Map<string, Map<string, StoredPushEntry>>();
  private readonly sender: PushSenderFn;

  constructor(options?: { vapidKeys?: VapidKeyPair; pushSender?: PushSenderFn }) {
    const generated = options?.vapidKeys ? null : webpush.generateVAPIDKeys();
    this.vapid = {
      publicKey: options?.vapidKeys?.publicKey ?? generated!.publicKey,
      privateKey: options?.vapidKeys?.privateKey ?? generated!.privateKey,
      subject: options?.vapidKeys?.subject ?? 'mailto:security@multigravity.app',
    };

    if (options?.pushSender) {
      this.sender = options.pushSender;
    } else {
      webpush.setVapidDetails(this.vapid.subject, this.vapid.publicKey, this.vapid.privateKey);
      this.sender = async (sub, json) => {
        await webpush.sendNotification(sub, json);
      };
    }
  }

  getVapidPublicKey(): string {
    return this.vapid.publicKey;
  }

  subscribe(roomId: string, deviceId: string, subscription: PushSubscription): StoredPushEntry {
    let roomMap = this.subscriptions.get(roomId);
    if (!roomMap) {
      roomMap = new Map();
      this.subscriptions.set(roomId, roomMap);
    }
    const entry: StoredPushEntry = {
      roomId,
      deviceId,
      subscription,
      registeredAt: Date.now(),
    };
    roomMap.set(deviceId, entry);
    return entry;
  }

  unsubscribe(roomId: string, deviceId: string): boolean {
    return this.subscriptions.get(roomId)?.delete(deviceId) ?? false;
  }

  listRoomSubscriptions(roomId: string): StoredPushEntry[] {
    return Array.from(this.subscriptions.get(roomId)?.values() ?? []);
  }

  async dispatch(params: {
    roomId: string;
    targetDeviceId?: string;
    payload: PushNotificationPayload;
  }): Promise<{ sentCount: number; failedDeviceIds: string[] }> {
    const entries = this.listRoomSubscriptions(params.roomId).filter(
      (e) => !params.targetDeviceId || e.deviceId === params.targetDeviceId
    );

    const wirePayload = JSON.stringify({
      eventType: params.payload.eventType,
      title: params.payload.title,
      body: params.payload.body,
      accountId: params.payload.accountId,
      taskId: params.payload.taskId,
      tag: `${params.payload.eventType}:${params.payload.taskId}`,
      url:
        params.payload.url ??
        `./?accountId=${encodeURIComponent(params.payload.accountId)}&taskId=${encodeURIComponent(params.payload.taskId)}`,
    });

    let sentCount = 0;
    const failedDeviceIds: string[] = [];

    for (const entry of entries) {
      try {
        await this.sender(entry.subscription, wirePayload);
        sentCount += 1;
      } catch {
        failedDeviceIds.push(entry.deviceId);
      }
    }

    return { sentCount, failedDeviceIds };
  }
}
