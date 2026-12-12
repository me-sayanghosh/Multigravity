import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgyCliAdapter } from './agy-adapter.js';

const FAKE_AGY = (nodePath: string) => `#!${nodePath}
const fs = require('node:fs');
const path = require('node:path');
const [cmd, sub] = process.argv.slice(2);
const marker = path.join(process.env.HOME, 'signed-in');
if (cmd === 'login' && sub === '--status') {
  if (fs.existsSync(marker)) { console.log('Signed in as fake.user@example.com (Google)'); process.exit(0); }
  console.error("not signed in; run 'agy login' to sign in"); process.exit(1);
}
if (cmd === 'acp') {
  require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
    const msg = JSON.parse(line);
    // Answers initialize but never answers authenticate, like a sign-in that is still pending.
    if (msg.method === 'initialize') console.log(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1 } }));
  });
  setInterval(() => {}, 1000);
}
`;

describe.skipIf(process.platform === 'win32')('sign-in completion', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  function setup() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-auth-'));
    dirs.push(root);
    const bin = path.join(root, 'agy');
    fs.writeFileSync(bin, FAKE_AGY(process.execPath), { mode: 0o755 });
    const profile = path.join(root, 'profile');
    return { adapter: new AgyCliAdapter(bin), profile };
  }

  it('finishes once the profile becomes signed in even if authenticate never replies', async () => {
    const { adapter, profile } = setup();
    fs.mkdirSync(profile, { recursive: true });
    setTimeout(() => fs.writeFileSync(path.join(profile, 'signed-in'), ''), 1500);
    const result = await adapter.authenticateInteractive(profile, { methodId: 'oauth-business' });
    expect(result.authenticated).toBe(true);
    expect(result.email).toBe('fake.user@example.com');
  }, 15_000);

  it('does not report success for a profile that was already signed in before the attempt', async () => {
    const { adapter, profile } = setup();
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(path.join(profile, 'signed-in'), '');
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 3500);
    const result = await adapter.authenticateInteractive(profile, {
      methodId: 'oauth-business',
      signal: ac.signal,
    });
    expect(result).toEqual({ authenticated: false, error: 'Sign-in was cancelled.' });
  }, 15_000);
});
