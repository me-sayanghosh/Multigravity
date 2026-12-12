import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createBrowserInterceptor,
  isLocalOnboardingUrl,
  parseLoginResult,
  startGoogleLogin,
} from './direct-google-signin.js';

describe('isLocalOnboardingUrl', () => {
  it("matches only the engine's own local onboarding page", () => {
    expect(
      isLocalOnboardingUrl('http://127.0.0.1:64681/onboarding?login=true&acpOnboarding=1')
    ).toBe(true);
    expect(isLocalOnboardingUrl('http://localhost:1234/onboarding')).toBe(true);
    expect(isLocalOnboardingUrl('https://accounts.google.com/o/oauth2/auth?x=1')).toBe(false);
    expect(isLocalOnboardingUrl('http://127.0.0.1:1/other')).toBe(false);
    expect(isLocalOnboardingUrl('http://evil.example/onboarding')).toBe(false);
  });
});

describe('createBrowserInterceptor', () => {
  const unsupported = process.platform === 'win32';

  it('is unavailable on platforms without a shim-able opener', () => {
    expect(createBrowserInterceptor({ platform: 'win32' })).toBeNull();
  });

  it.skipIf(unsupported)(
    'swallows the local page and forwards everything else to the real opener',
    async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-shim-test-'));
      const log = path.join(dir, 'real.log');
      const real = path.join(dir, 'real-open');
      fs.writeFileSync(real, `#!/bin/sh\necho "$@" >> '${log}'\n`, { mode: 0o755 });
      const interceptor = createBrowserInterceptor({
        platform: 'darwin',
        realOpener: real,
        pollMs: 10,
      });
      expect(interceptor).not.toBeNull();
      try {
        const shim = path.join(interceptor!.shimDir, 'open');
        const waiting = interceptor!.nextOnboardingUrl();
        execFileSync(shim, ['http://127.0.0.1:5555/onboarding?login=true&acpOnboarding=1']);
        execFileSync(shim, ['https://accounts.google.com/o/oauth2/auth?client_id=abc&state=x y']);
        await expect(waiting).resolves.toBe(
          'http://127.0.0.1:5555/onboarding?login=true&acpOnboarding=1'
        );
        expect(fs.readFileSync(log, 'utf8').trim()).toBe(
          'https://accounts.google.com/o/oauth2/auth?client_id=abc&state=x y'
        );
      } finally {
        interceptor!.dispose();
        fs.rmSync(dir, { recursive: true, force: true });
      }
      expect(fs.existsSync(interceptor!.shimDir)).toBe(false);
    }
  );

  it.skipIf(unsupported)('stops waiting when disposed', async () => {
    const interceptor = createBrowserInterceptor({
      platform: 'darwin',
      realOpener: '/usr/bin/true',
      pollMs: 10,
    })!;
    const waiting = interceptor.nextOnboardingUrl();
    interceptor.dispose();
    await expect(waiting).rejects.toThrow(/cancelled/);
  });
});

describe('startGoogleLogin', () => {
  function serve(handler: http.RequestListener) {
    const server = http.createServer(handler);
    return new Promise<{ url: string; close: () => void }>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo;
        resolve({
          url: `http://127.0.0.1:${String(port)}/onboarding?login=true`,
          close: () => server.close(),
        });
      });
    });
  }

  it('sends the page CSRF token to the Login RPC', async () => {
    const seen: { path?: string; csrf?: string; body: string }[] = [];
    const srv = await serve((req, res) => {
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (c: Buffer) => (body += c.toString()));
        req.on('end', () => {
          seen.push({ path: req.url, csrf: String(req.headers['x-codeium-csrf-token']), body });
          res.end('{}');
        });
      } else {
        res.end('<script>window.__APP_CONFIG__ = {"csrfToken":"tok-123"};</script>');
      }
    });
    try {
      await startGoogleLogin(srv.url);
      await new Promise((r) => setTimeout(r, 50));
      expect(seen).toEqual([
        {
          path: '/exa.language_server_pb.LanguageServerService/Login',
          csrf: 'tok-123',
          body: '{}',
        },
      ]);
    } finally {
      srv.close();
    }
  });

  it('reports a rejected Login call and fails when no token is present', async () => {
    const rejected: number[] = [];
    const srv = await serve((req, res) => {
      if (req.method === 'POST') {
        res.statusCode = 403;
        res.end('nope');
      } else res.end('<script>window.__APP_CONFIG__ = {"csrfToken":"t"};</script>');
    });
    try {
      await startGoogleLogin(srv.url, undefined, { onRejected: (s) => rejected.push(s) });
      await new Promise((r) => setTimeout(r, 50));
      expect(rejected).toEqual([403]);
    } finally {
      srv.close();
    }
    const bare = await serve((_req, res) => res.end('<html></html>'));
    try {
      const ac = new AbortController();
      setTimeout(() => ac.abort(), 300);
      await expect(startGoogleLogin(bare.url, ac.signal)).rejects.toThrow(/cancelled/);
    } finally {
      bare.close();
    }
  });

  it('waits for the engine to issue a token', async () => {
    let loads = 0;
    const seen: string[] = [];
    const srv = await serve((req, res) => {
      if (req.method === 'POST') {
        seen.push(String(req.headers['x-codeium-csrf-token']));
        res.end('{}');
      } else {
        loads += 1;
        res.end(
          `<script>window.__APP_CONFIG__ = {"csrfToken":"${loads < 3 ? '' : 'late'}"};</script>`
        );
      }
    });
    try {
      await startGoogleLogin(srv.url);
      await new Promise((r) => setTimeout(r, 50));
      expect(loads).toBe(3);
      expect(seen).toEqual(['late']);
    } finally {
      srv.close();
    }
  });

  it('refuses a non-local page', async () => {
    await expect(startGoogleLogin('https://accounts.google.com/onboarding')).rejects.toThrow(
      /non-local/
    );
  });
});

describe('parseLoginResult', () => {
  it('reads success and failure from the Login response', () => {
    expect(parseLoginResult('{"authResult":{"hasValidAuth":true}}')).toEqual({ ok: true });
    expect(parseLoginResult('{"authResult":{"uiMessage":"Malformed auth code."}}')).toEqual({
      ok: false,
      message: 'Malformed auth code.',
    });
    expect(parseLoginResult('{}')).toBeNull();
    expect(parseLoginResult('not json')).toBeNull();
  });
});
