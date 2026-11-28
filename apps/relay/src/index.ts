import console from 'node:console';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { APP_NAME } from '@multigravity/shared';
import { createRelayServer } from './relay-server.js';

export { RelayServer, createRelayServer } from './relay-server.js';
export { RelayPushService } from './push-service.js';
export type {
  PushEventType,
  PushNotificationPayload,
  PushSenderFn,
  StoredPushEntry,
  VapidKeyPair,
} from './push-service.js';
export type {
  DeviceRole,
  RelayServerOptions,
  RelayWireCipherFrame,
  RelayWirePing,
  RelayWireRegister,
  RelayWireRevokeDevice,
} from './relay-server.js';

export function getRelayBanner(): string {
  return `${APP_NAME} E2EE Relay`;
}

const isEntrypoint =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '0.0.0.0';
  const server = createRelayServer({ port, host });
  void server.start().then((info) => {
    console.info(`${getRelayBanner()} listening on ${info.url}`);
  });
}
