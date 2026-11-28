import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { buildPairingUrl } from '@multigravity/crypto';
import { ALL_MIGRATIONS } from '../../electron/db/migrations';
import { PairedDeviceRepository } from '../../electron/db/repositories';
import { openSqliteDatabase } from '../../electron/db/sqlite';
import { PairedDevicesSettings } from './PairedDevicesSettings';
import { QrPairingModal, sanitizeQrUrlForDisplay } from './QrPairingModal';

describe('PairedDevicesSettings & QrPairingModal (Step 095)', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      fs.rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('keeps pairing secrets isolated to URL #fragment and omits them from relay URLs', () => {
    const pairToken = 'super-secret-single-use-pair-token';
    const fullUrl = buildPairingUrl('https://pwa.multigravity.app', {
      relayUrl: 'wss://relay.multigravity.app',
      roomId: 'room-1',
      desktopId: 'desk-1',
      desktopX25519Pub: 'pub-x25519',
      desktopEd25519Pub: 'pub-ed25519',
      pairToken,
      expiresAt: Date.now() + 60_000,
    });

    const parsed = new URL(fullUrl);
    expect(parsed.search).toBe('');
    expect(parsed.hash).toContain(pairToken);
    expect(sanitizeQrUrlForDisplay(fullUrl)).not.toContain(pairToken);

    const modalHtml = renderToStaticMarkup(
      <QrPairingModal
        open
        pairing={{
          pairingUrl: fullUrl,
          qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          expiresAt: Date.now() + 60_000,
          roomId: 'room-1',
          relayUrl: 'wss://relay.multigravity.app',
        }}
        onRegenerate={() => {}}
        onClose={() => {}}
      />
    );
    expect(modalHtml).toContain('Pair Mobile PWA (E2EE)');
    expect(modalHtml).toContain('data:image/png;base64');
    expect(modalHtml).not.toContain(pairToken);
  });

  it('renders paired devices, TTL options, and persists revocation in SQLite', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ui-paired-'));
    dirs.push(tmp);
    const conn = openSqliteDatabase(path.join(tmp, 'test.sqlite'));
    conn.runMigrations(ALL_MIGRATIONS);
    const repo = new PairedDeviceRepository(conn.db);
    const dev = repo.register({
      id: 'dev-mob-1',
      label: 'Test iPhone',
      publicKey: 'pk-1',
    });

    const html = renderToStaticMarkup(
      <PairedDevicesSettings
        devices={[dev]}
        remoteStatus={{ connected: true, relayUrl: 'wss://relay.multigravity.app' }}
        onCreatePairing={async () => ({
          pairingUrl: 'https://pwa.local/pair#v=1',
          qrDataUrl: 'data:image/png;base64,AA==',
          expiresAt: Date.now() + 60_000,
          roomId: 'r1',
          relayUrl: 'wss://relay.multigravity.app',
        })}
        onConnectRelay={() => {}}
        onDisconnectRelay={() => {}}
        onRenameDevice={() => {}}
        onUpdateTtl={() => {}}
        onRevokeDevice={(id) => {
          repo.revoke(id);
        }}
      />
    );

    expect(html).toContain('Test iPhone');
    expect(html).toContain('Relay Connected');
    expect(html).toContain('7 days');
    expect(html).toContain('Revoke');

    repo.revoke(dev.id);
    expect(repo.getById(dev.id)?.revoked).toBe(true);
    conn.close();
  });
});
