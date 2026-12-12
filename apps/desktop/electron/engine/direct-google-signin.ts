import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const LOCAL_ONBOARDING_RE = /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/onboarding(?:[/?#]|$)/;
const LOGIN_RPC = '/exa.language_server_pb.LanguageServerService/Login';

/**
 * Plain `http` request on purpose: the engine only fills in the page token for requests that
 * look like a normal page load, and `fetch` adds headers that make it leave the token blank.
 */
function getText(url: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { signal }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      res.on('end', () => resolve(body));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Sign-in was cancelled.'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Sign-in was cancelled.'));
      },
      { once: true }
    );
  });
}

export function isLocalOnboardingUrl(url: string): boolean {
  return LOCAL_ONBOARDING_RE.test(url);
}

function openerNameFor(platform: NodeJS.Platform): string | null {
  if (platform === 'darwin') return 'open';
  if (platform === 'linux') return 'xdg-open';
  return null;
}

function findExecutable(name: string, searchPath: string | undefined): string | null {
  for (const dir of (searchPath ?? '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      /* not here */
    }
  }
  return null;
}

export interface BrowserInterceptor {
  /** Directory to put at the front of the engine's PATH. */
  shimDir: string;
  /** Resolves with the first local onboarding URL the engine tried to open. */
  nextOnboardingUrl(): Promise<string>;
  /** Opens a URL in the user's real browser (used when direct sign-in is not possible). */
  openInBrowser(url: string): void;
  dispose(): void;
}

/**
 * The engine opens its own local "Welcome to Antigravity" page with the system opener before it
 * shows the Google sign-in. This installs an opener on the engine's PATH that swallows only that
 * local page and hands every other URL (the Google sign-in) to the real opener unchanged.
 */
export function createBrowserInterceptor(
  options: {
    platform?: NodeJS.Platform;
    searchPath?: string;
    realOpener?: string;
    pollMs?: number;
  } = {}
): BrowserInterceptor | null {
  const platform = options.platform ?? process.platform;
  const name = openerNameFor(platform);
  if (!name) return null;
  const searchPath = options.searchPath ?? process.env['PATH'];
  const realOpener = options.realOpener ?? findExecutable(name, searchPath);
  if (!realOpener) return null;

  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-opener-'));
  const urlFile = path.join(shimDir, 'onboarding.url');
  const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const script = [
    '#!/bin/sh',
    'case "$1" in',
    '  http://127.0.0.1:*/onboarding*|http://localhost:*/onboarding*)',
    `    printf '%s\\n' "$1" >> ${quote(urlFile)}`,
    '    exit 0 ;;',
    'esac',
    `exec ${quote(realOpener)} "$@"`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(shimDir, name), script, { mode: 0o755 });

  const pollMs = options.pollMs ?? 100;
  let disposed = false;
  const waiting = new Set<{ timer: NodeJS.Timeout; reject: (err: Error) => void }>();

  return {
    shimDir,
    nextOnboardingUrl() {
      return new Promise<string>((resolve, reject) => {
        const entry = {
          reject,
          timer: setInterval(() => {
            try {
              const first = fs.readFileSync(urlFile, 'utf8').split('\n')[0]?.trim();
              if (first) {
                clearInterval(entry.timer);
                waiting.delete(entry);
                resolve(first);
              }
            } catch {
              /* not written yet */
            }
          }, pollMs),
        };
        entry.timer.unref?.();
        if (disposed) {
          clearInterval(entry.timer);
          reject(new Error('Sign-in was cancelled.'));
          return;
        }
        waiting.add(entry);
      });
    },
    openInBrowser(url: string) {
      const child = spawn(realOpener, [url], { stdio: 'ignore', detached: true });
      child.on('error', () => undefined);
      child.unref();
    },
    dispose() {
      disposed = true;
      for (const entry of waiting) {
        clearInterval(entry.timer);
        entry.reject(new Error('Sign-in was cancelled.'));
      }
      waiting.clear();
      fs.rmSync(shimDir, { recursive: true, force: true });
    },
  };
}

/**
 * Starts Google sign-in the same way the onboarding page's "Continue with Google" button does:
 * read the page's CSRF token, then call the engine's local Login RPC. The engine opens the Google
 * consent screen itself. That call stays open until sign-in finishes, so it is not awaited: it
 * reports its outcome through `handlers`.
 */
export interface GoogleLoginHandlers {
  /** The engine refused the Login call outright (before opening Google). */
  onRejected?: (status: number) => void;
  /** The engine finished the sign-in, successfully or not. */
  onResult?: (result: { ok: boolean; message?: string }) => void;
}

export function parseLoginResult(body: string): { ok: boolean; message?: string } | null {
  try {
    const authResult = (JSON.parse(body) as { authResult?: Record<string, unknown> }).authResult;
    if (!authResult) return null;
    if (authResult['hasValidAuth'] === true) return { ok: true };
    const message =
      typeof authResult['uiMessage'] === 'string' ? authResult['uiMessage'] : undefined;
    return { ok: false, ...(message ? { message } : {}) };
  } catch {
    return null;
  }
}

export async function startGoogleLogin(
  onboardingUrl: string,
  signal?: AbortSignal,
  handlers: GoogleLoginHandlers = {}
): Promise<void> {
  if (!isLocalOnboardingUrl(onboardingUrl)) {
    throw new Error('Refusing to talk to a non-local sign-in page.');
  }
  const origin = new URL(onboardingUrl).origin;
  // The page carries an empty token until the engine's local server has finished starting.
  let csrf: string | undefined;
  for (let attempt = 0; attempt < 50 && !csrf; attempt++) {
    if (attempt > 0) await sleep(200, signal);
    const html = await getText(onboardingUrl, signal);
    csrf = /"csrfToken"\s*:\s*"([^"]+)"/.exec(html)?.[1];
  }
  if (!csrf) throw new Error('The sign-in page did not provide a security token.');
  void fetch(origin + LOGIN_RPC, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-codeium-csrf-token': csrf,
    },
    body: '{}',
  })
    .then(async (res) => {
      if (!res.ok) {
        handlers.onRejected?.(res.status);
        return;
      }
      const result = parseLoginResult(await res.text());
      if (result) handlers.onResult?.(result);
    })
    .catch(() => undefined);
}
