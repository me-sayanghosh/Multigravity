import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AgyCliAdapter,
  buildAcpPromptBlocks,
  buildIsolatedProfileEnv,
  classifyAgyError,
  getCandidateAgyPaths,
  isEngineVersionCompatible,
  loadEnginePinConfig,
  mapPermissionModeToAcpMode,
  locateAgyBinary,
  parseAgyLoginStatusEmail,
  PINNED_ENGINE_VERSION,
} from './agy-adapter.js';

describe('AgyCliAdapter discovery and version pinning', () => {
  it('validates semver compatibility against pinned version', () => {
    expect(isEngineVersionCompatible('1.5.19', PINNED_ENGINE_VERSION)).toBe(true);
    expect(isEngineVersionCompatible('1.6.0', PINNED_ENGINE_VERSION)).toBe(true);
    expect(isEngineVersionCompatible('1.5.18', PINNED_ENGINE_VERSION)).toBe(false);
    expect(isEngineVersionCompatible('2.0.0', PINNED_ENGINE_VERSION)).toBe(false);
  });

  it('builds cross-platform candidate binary paths and picks first existing', () => {
    const macPaths = getCandidateAgyPaths('darwin', '/Users/test', { PATH: '/usr/bin' });
    expect(macPaths[0]).toBe('/Users/test/.local/bin/agy');
    expect(macPaths).toContain('/Users/test/.npm-global/bin/agy');
    expect(macPaths).toContain('/opt/homebrew/bin/agy');
    expect(macPaths).toContain('/usr/local/bin/agy');
    expect(macPaths).toContain('/opt/local/bin/agy');

    const adapter = new AgyCliAdapter('/nonexistent/custom/agy');
    expect(() => adapter.resolveBinaryOrThrow()).toThrow();
    adapter.setCustomBinaryPath(null);
    // Custom binary override takes precedence over PATH discovery when set
    adapter.setCustomBinaryPath(process.execPath);
    expect(adapter.resolveBinaryOrThrow()).toBe(process.execPath);

    const winPaths = getCandidateAgyPaths('win32', 'C:\\Users\\test', {
      LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
      PATH: '',
    });
    expect(winPaths[0]).toContain('agy.exe');

    expect(locateAgyBinary(['/missing/agy', '/found/agy'], (p) => p === '/found/agy')).toBe(
      '/found/agy'
    );
    expect(locateAgyBinary(['/missing/agy'], () => false)).toBeNull();
  });

  it('reports installed: false and throws EngineMissingError when binary is missing', async () => {
    const adapter = new AgyCliAdapter('/nonexistent/path/to/agy');
    const health = await adapter.checkHealth();
    expect(health.installed).toBe(false);
    expect(health.compatible).toBe(false);
    expect(() => adapter.resolveBinaryOrThrow()).toThrow(/not found/i);
  });

  it('isolates HOME and XDG paths per account profile and classifies errors', () => {
    const env = buildIsolatedProfileEnv('/var/mg/profiles/acc-1', { PATH: '/bin' });
    expect(env['HOME']).toBe('/var/mg/profiles/acc-1');
    expect(env['XDG_CONFIG_HOME']).toBe('/var/mg/profiles/acc-1/.config');

    expect(classifyAgyError(-32000, 'Authentication required')).toBe('auth_required');
    expect(classifyAgyError(429, 'RESOURCE_EXHAUSTED: Quota exceeded')).toBe('quota_hit');
    expect(classifyAgyError(-32603, 'Unknown internal failure')).toBe('error');

    const pin = loadEnginePinConfig();
    expect(pin.pinnedVersion).toBe(PINNED_ENGINE_VERSION);
    expect(pin.supportedRange).toContain('>=1.5.19');
  });

  it('handles string JSON-RPC permission IDs and replays early session_ready event on subscribe', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acp-mock-bin-'));
    const profileDir = path.join(tmp, 'profile');
    fs.mkdirSync(profileDir, { recursive: true });
    const fakeAgyPath = path.join(tmp, 'fake-agy.mjs');

    // Fake ACP binary speaking the exact wire shapes observed from `agy acp` v1.5.20
    fs.writeFileSync(
      fakeAgyPath,
      `#!/usr/bin/env node
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1 } }) + '\\n');
  } else if (msg.method === 'session/new') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'conv-real-1' } }) + '\\n');
  } else if (msg.method === 'session/set_config_option') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: {} }) + '\\n');
  } else if (msg.method === 'session/prompt') {
    // Emit permission request with STRING JSON-RPC id ("1") just like real agy acp
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: '1',
      method: 'session/request_permission',
      params: {
        sessionId: 'conv-real-1',
        toolCall: { title: 'ls -la', kind: 'execute', rawInput: { CommandLine: 'ls -la' } },
        options: [
          { optionId: 'allow_once_custom', name: 'Allow', kind: 'allow_once' },
          { optionId: 'deny_once_custom', name: 'Deny', kind: 'reject_once' }
        ]
      }
    }) + '\\n');
    // Store prompt id to finish once permission reply arrives
    globalThis.__promptRpcId = msg.id;
  } else if (msg.id === '1' && msg.result) {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Approved ok: ' + msg.result.outcome.optionId } } }
    }) + '\\n');
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: globalThis.__promptRpcId,
      result: { stopReason: 'end_turn', usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } }
    }) + '\\n');
  }
});
`,
      { mode: 0o755 }
    );

    const adapter = new AgyCliAdapter(fakeAgyPath);
    const handle = await adapter.startSession({
      accountId: 'acc-1',
      taskId: 'task-1',
      profileFolder: profileDir,
      cwd: tmp,
      model: 'gemini-4-hydrogen',
      effort: 'low',
    });

    const events: Array<{ type: string; conversationId?: string; delta?: string }> = [];
    let resolvedPermId: string | null = null;
    handle.onEvent((ev) => {
      events.push(ev as { type: string; conversationId?: string; delta?: string });
      if (ev.type === 'permission_request') {
        resolvedPermId = ev.request.id;
        void handle.respondToPermission(ev.request.id, true);
      }
    });

    // session_ready should have been replayed immediately on subscribe
    expect(
      events.some((e) => e.type === 'session_ready' && e.conversationId === 'conv-real-1')
    ).toBe(true);

    await handle.sendPrompt('check workspace');
    expect(resolvedPermId).not.toBeNull();
    expect(
      events.some((e) => e.type === 'text_delta' && e.delta === 'Approved ok: allow_once_custom')
    ).toBe(true);
    expect(events.some((e) => e.type === 'turn_done')).toBe(true);

    await handle.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('drops replayed history on session/load and applies ACP mode from permission mode', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acp-load-'));
    const profileDir = path.join(tmp, 'profile');
    fs.mkdirSync(profileDir, { recursive: true });
    const fakeAgyPath = path.join(tmp, 'fake-agy.mjs');
    const modeLog = path.join(tmp, 'modes.log');

    fs.writeFileSync(
      fakeAgyPath,
      `#!/usr/bin/env node
import fs from 'node:fs';
import readline from 'node:readline';
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') out({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1 } });
  else if (msg.method === 'session/load') {
    for (const text of ['OLD user turn', 'OLD agent turn']) {
      out({ jsonrpc: '2.0', method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
    }
    out({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'conv-old' } });
  } else if (msg.method === 'session/set_config_option') {
    if (msg.params.configId === 'mode') fs.appendFileSync(${JSON.stringify(modeLog)}, msg.params.value + '\\n');
    out({ jsonrpc: '2.0', id: msg.id, result: {} });
  } else if (msg.method === 'session/prompt') {
    out({ jsonrpc: '2.0', method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'NEW' } } } });
    out({ jsonrpc: '2.0', id: msg.id, result: { stopReason: 'end_turn' } });
  }
});
`,
      { mode: 0o755 }
    );

    const adapter = new AgyCliAdapter(fakeAgyPath);
    const handle = await adapter.startSession({
      accountId: 'acc-1',
      taskId: 'task-1',
      profileFolder: profileDir,
      cwd: tmp,
      model: 'gemini-4-hydrogen',
      effort: 'low',
      permissionMode: 'auto',
      conversationId: 'conv-old',
    });
    const deltas: string[] = [];
    handle.onEvent((ev) => {
      if (ev.type === 'text_delta') deltas.push(ev.delta);
    });
    await handle.sendPrompt('hello');
    await handle.setPermissionMode?.('request_review');
    await handle.stop();

    expect(deltas).toEqual(['NEW']);
    expect(fs.readFileSync(modeLog, 'utf8').trim().split('\n')).toEqual(['auto', 'default']);
    expect(mapPermissionModeToAcpMode('turbo')).toBe('default');
    expect(mapPermissionModeToAcpMode(undefined)).toBe('default');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('builds structured ACP prompt blocks for image, text, and binary file attachments', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acp-att-'));
    const txtFile = path.join(tmp, 'notes.ts');
    const imgFile = path.join(tmp, 'screen.png');
    fs.writeFileSync(txtFile, 'export const answer = 42;\n', 'utf8');
    fs.writeFileSync(imgFile, Buffer.from('iVBORw0KGgo=', 'base64'));

    try {
      const blocks = buildAcpPromptBlocks('Inspect these files', [
        {
          id: 'att-1',
          name: 'notes.ts',
          filePath: txtFile,
          mimeType: 'text/plain',
          size: 25,
          kind: 'text',
        },
        {
          id: 'att-2',
          name: 'screen.png',
          filePath: imgFile,
          mimeType: 'image/png',
          size: 8,
          kind: 'image',
        },
        {
          id: 'att-3',
          name: 'archive.bin',
          filePath: path.join(tmp, 'archive.bin'),
          size: 2048,
          kind: 'binary',
        },
      ]);

      expect(blocks[0]).toMatchObject({ type: 'text' });
      expect(String(blocks[0]?.['text'])).toContain('Inspect these files');
      expect(String(blocks[0]?.['text'])).toContain('archive.bin');
      expect(blocks[1]).toMatchObject({
        type: 'resource',
        resource: {
          mimeType: 'text/plain',
          text: 'export const answer = 42;\n',
        },
      });
      expect(blocks[2]).toMatchObject({
        type: 'image',
        mimeType: 'image/png',
        data: Buffer.from('iVBORw0KGgo=', 'base64').toString('base64'),
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('parses email addresses from agy login --status output', () => {
    expect(parseAgyLoginStatusEmail('Signed in as sayanghosh1887@gmail.com (Google OAuth).')).toBe(
      'sayanghosh1887@gmail.com'
    );
    expect(parseAgyLoginStatusEmail('Not signed in.')).toBeUndefined();
  });

  it('forwards oauth-personal / oauth-business methodId, extracts displayName via ACP or login --status, redacts auth errors, and supports abort', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-acp-auth-bin-'));
    const profileDir = path.join(tmp, 'profile');
    const fakeAgyPath = path.join(tmp, 'fake-agy-auth.mjs');

    fs.writeFileSync(
      fakeAgyPath,
      `#!/usr/bin/env node
import readline from 'node:readline';
if (process.argv[2] === 'login' && process.argv[3] === '--status') {
  process.stdout.write(process.env.FAKE_LOGIN_STATUS ?? 'Signed in as alex.rivera@gmail.com (Google OAuth).\\n');
  process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1 } }) + '\\n');
  } else if (msg.method === 'authenticate') {
    const methodId = msg.params?.methodId;
    if (process.env.FAKE_AUTH_FAIL === '1') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32000, message: 'Failed with Bearer ya29.secretToken123456' }
      }) + '\\n');
    } else if (process.env.FAKE_AUTH_HANG === '1') {
      // keep process open until aborted
    } else if (process.env.FAKE_AUTH_EMPTY === '1') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: {}
      }) + '\\n');
    } else {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: { email: methodId === 'oauth-business' ? 'corp@acme.com' : 'user@gmail.com' }
      }) + '\\n');
    }
  }
});
`,
      { mode: 0o755 }
    );

    try {
      const adapter = new AgyCliAdapter(fakeAgyPath);
      const resBiz = await adapter.authenticateInteractive(profileDir, {
        methodId: 'oauth-business',
      });
      expect(resBiz).toEqual({
        authenticated: true,
        email: 'corp@acme.com',
        displayName: 'Corp',
      });

      process.env['FAKE_AUTH_EMPTY'] = '1';
      const resFallback = await adapter.authenticateInteractive(profileDir, {
        methodId: 'oauth-personal',
      });
      expect(resFallback).toEqual({
        authenticated: true,
        email: 'alex.rivera@gmail.com',
        displayName: 'Alex Rivera',
      });
      delete process.env['FAKE_AUTH_EMPTY'];

      const directProfile = await adapter.getAccountProfile(profileDir);
      expect(directProfile).toEqual({
        email: 'alex.rivera@gmail.com',
        displayName: 'Alex Rivera',
      });

      process.env['FAKE_AUTH_FAIL'] = '1';
      const resFail = await adapter.authenticateInteractive(profileDir, {
        methodId: 'oauth-personal',
      });
      expect(resFail.authenticated).toBe(false);
      expect(resFail.error).toContain('[REDACTED]');
      expect(resFail.error).not.toContain('ya29.secretToken123456');
      delete process.env['FAKE_AUTH_FAIL'];

      process.env['FAKE_AUTH_HANG'] = '1';
      const ac = new AbortController();
      const pending = adapter.authenticateInteractive(profileDir, { signal: ac.signal });
      setTimeout(() => ac.abort(), 50);
      const resCancel = await pending;
      expect(resCancel).toEqual({ authenticated: false, error: 'Sign-in was cancelled.' });
      delete process.env['FAKE_AUTH_HANG'];
    } finally {
      delete process.env['FAKE_AUTH_EMPTY'];
      delete process.env['FAKE_AUTH_FAIL'];
      delete process.env['FAKE_AUTH_HANG'];
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
