function relayWsToHttp(relayUrl: string): string {
  return relayUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/$/, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = '='.repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface WebPushSubscribeResult {
  subscribed: boolean;
  subscription?: PushSubscriptionJSON;
}

export async function subscribeBrowserWebPush(params: {
  relayUrl: string;
  roomId: string;
  deviceId: string;
}): Promise<WebPushSubscribeResult> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof Notification === 'undefined'
  ) {
    return { subscribed: false };
  }

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { subscribed: false };

  const baseHttp = relayWsToHttp(params.relayUrl);
  const keyRes = await fetch(`${baseHttp}/push/vapid-public-key`);
  if (!keyRes.ok) return { subscribed: false };
  const { publicKey } = (await keyRes.json()) as { publicKey: string };

  const reg = await navigator.serviceWorker.ready;
  const keyBytes = base64UrlToUint8Array(publicKey);
  const applicationServerKey = new Uint8Array(keyBytes).buffer;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey,
  });

  const subJson = sub.toJSON();
  const subRes = await fetch(`${baseHttp}/push/subscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      roomId: params.roomId,
      deviceId: params.deviceId,
      subscription: subJson,
    }),
  });
  return {
    subscribed: subRes.ok,
    subscription: subRes.ok ? subJson : undefined,
  };
}
