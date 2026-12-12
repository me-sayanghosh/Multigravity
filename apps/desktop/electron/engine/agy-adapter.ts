import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  formatDisplayNameFromEmail,
  getErrorMessage,
  inferAttachmentKindAndMime,
  parseAgyModelsList,
  type AccountAuthMethod,
  type EffortLevel,
  type EnginePluginInfo,
  type EngineHealthStatus,
  type LocalPermissionMode,
  type ModelDescriptor,
  type PromptAttachment,
} from '@multigravity/shared';
import type {
  AccountProfileInfo,
  AuthInteractiveOptions,
  AuthInteractiveResult,
  EngineEvent,
  EngineSessionHandle,
  EngineSessionOptions,
  IAgentEngineAdapter,
} from './adapter.js';
import { createBrowserInterceptor, startGoogleLogin } from './direct-google-signin.js';
import { redactSecrets } from './profile-manager.js';
import { parseAcpNotification, parseAcpPermissionParams } from './stream-parser.js';

export const PINNED_ENGINE_VERSION = '1.5.19';
const SUPPORTED_ENGINE_RANGE = '>=1.5.19 <2.0.0';

const MAX_INLINE_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_INLINE_TEXT_BYTES = 256 * 1024;

const execFileAsync = promisify(execFile);

/** Extracts the signed-in email printed by `agy login --status`. */
export function parseAgyLoginStatusEmail(stdout: string): string | undefined {
  const match = stdout.match(/Signed\s+in\s+as\s+([^\s()]+@[^\s()]+)/i);
  const email = match?.[1]?.trim();
  return email || undefined;
}

async function tryRunShortCommand(
  cmd: string,
  args: readonly string[]
): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(cmd, args, {
      encoding: 'utf8',
      timeout: 1500,
    });
    const trimmed = stdout.trim();
    return trimmed || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Looks up a matching local full name (Git user.name or macOS/Linux `id -F`) for an email
 * so concatenated Google handles like `sayanghosh1887@gmail.com` resolve cleanly to `"Sayan Ghosh"`.
 */
async function resolveCandidateDisplayNameForEmail(email: string): Promise<string | undefined> {
  const normalizedTarget = email.trim().toLowerCase();
  if (!normalizedTarget) return undefined;

  const gitEmail = (
    await tryRunShortCommand('git', ['config', '--get', 'user.email'])
  )?.toLowerCase();
  if (gitEmail === normalizedTarget) {
    const gitName = await tryRunShortCommand('git', ['config', '--get', 'user.name']);
    if (gitName) return gitName;
  }

  if (process.platform === 'darwin' || process.platform === 'linux') {
    const fullName = await tryRunShortCommand('id', ['-F']);
    if (fullName) return fullName;
  }

  return undefined;
}

function tryReadInlineAttachment(
  filePath: string | undefined,
  maxBytes: number,
  encoding: 'base64' | 'utf8'
): string | undefined {
  if (!filePath) return undefined;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > maxBytes) return undefined;
    return encoding === 'base64'
      ? fs.readFileSync(filePath).toString('base64')
      : fs.readFileSync(filePath, 'utf8');
  } catch {
    // Unreadable path: fall back to text reference note
    return undefined;
  }
}

export function buildAcpPromptBlocks(
  prompt: string,
  attachments: readonly PromptAttachment[] = []
): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const referenceNotes: string[] = [];

  for (const att of attachments) {
    const mimeType = inferAttachmentKindAndMime(att.name, att.mimeType).mimeType;
    const refLabel = att.filePath ? `${att.name} (${att.filePath})` : att.name;

    if (att.kind === 'image') {
      const base64 =
        att.dataBase64 ?? tryReadInlineAttachment(att.filePath, MAX_INLINE_IMAGE_BYTES, 'base64');
      if (base64) {
        blocks.push({ type: 'image', data: base64, mimeType });
        referenceNotes.push(refLabel);
        continue;
      }
    }

    if (att.kind === 'text') {
      const textContent =
        att.textContent ?? tryReadInlineAttachment(att.filePath, MAX_INLINE_TEXT_BYTES, 'utf8');
      if (textContent !== undefined) {
        const uri = att.filePath
          ? pathToFileURL(att.filePath).href
          : `attachment://${encodeURIComponent(att.name)}`;
        blocks.push({
          type: 'resource',
          resource: { uri, mimeType, text: textContent },
        });
        referenceNotes.push(refLabel);
        continue;
      }
    }

    referenceNotes.push(
      att.filePath
        ? `${att.name} (${att.filePath}, ${att.size} bytes)`
        : `${att.name} (${att.size} bytes)`
    );
  }

  const finalText =
    referenceNotes.length > 0
      ? `${prompt}\n\n[Attached files: ${referenceNotes.join('; ')}]`
      : prompt;
  blocks.unshift({ type: 'text', text: finalText });
  return blocks;
}

interface EnginePinConfig {
  engine: string;
  pinnedVersion: string;
  supportedRange: string;
}

export function loadEnginePinConfig(pinFilePath?: string): EnginePinConfig {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = pinFilePath
    ? [pinFilePath]
    : [
        ...(resourcesPath ? [path.join(resourcesPath, 'ENGINE_PIN.json')] : []),
        path.resolve(process.cwd(), 'docs/ENGINE_PIN.json'),
        path.resolve(process.cwd(), '../../docs/ENGINE_PIN.json'),
      ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as Partial<EnginePinConfig>;
        return {
          engine: parsed.engine ?? 'agy',
          pinnedVersion: parsed.pinnedVersion ?? PINNED_ENGINE_VERSION,
          supportedRange: parsed.supportedRange ?? SUPPORTED_ENGINE_RANGE,
        };
      }
    } catch {
      // fall through to default pin
    }
  }
  return {
    engine: 'agy',
    pinnedVersion: PINNED_ENGINE_VERSION,
    supportedRange: SUPPORTED_ENGINE_RANGE,
  };
}

export class EngineMissingError extends Error {
  constructor(message = 'Antigravity CLI (agy) was not found on this machine.') {
    super(message);
    this.name = 'EngineMissingError';
  }
}

interface Semver {
  major: number;
  minor: number;
  patch: number;
}

function parseSemver(raw: string): Semver | null {
  const match = raw.trim().match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match || !match[1] || !match[2] || !match[3]) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function isEngineVersionCompatible(
  installedVersion: string,
  pinnedVersion = PINNED_ENGINE_VERSION
): boolean {
  const cur = parseSemver(installedVersion);
  const pin = parseSemver(pinnedVersion);
  if (!cur || !pin) return false;
  if (cur.major !== pin.major) return false;
  if (cur.minor !== pin.minor) return cur.minor > pin.minor;
  return cur.patch >= pin.patch;
}

export function getCandidateAgyPaths(
  platform: NodeJS.Platform = process.platform,
  homeDir = os.homedir(),
  env: NodeJS.ProcessEnv = process.env
): string[] {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const candidates: string[] = [];
  if (env['AGY_BIN']) candidates.push(env['AGY_BIN']);

  if (platform === 'win32') {
    const localAppData = env['LOCALAPPDATA'] || p.join(homeDir, 'AppData', 'Local');
    const appData = env['APPDATA'] || p.join(homeDir, 'AppData', 'Roaming');
    const programFiles = env['ProgramFiles'] || 'C:\\Program Files';
    candidates.push(p.join(localAppData, 'agy', 'bin', 'agy.exe'));
    candidates.push(p.join(localAppData, 'agy', 'bin', 'agy.cmd'));
    candidates.push(p.join(appData, 'npm', 'agy.cmd'));
    candidates.push(p.join(programFiles, 'Antigravity', 'agy.exe'));
    candidates.push(p.join(homeDir, '.local', 'bin', 'agy.exe'));
  } else {
    candidates.push(p.join(homeDir, '.local', 'bin', 'agy'));
    candidates.push(p.join(homeDir, '.npm-global', 'bin', 'agy'));
    candidates.push('/opt/homebrew/bin/agy');
    candidates.push('/usr/local/bin/agy');
    candidates.push('/opt/local/bin/agy');
    candidates.push('/usr/bin/agy');
  }

  const pathVar = env['PATH'] || '';
  const sep = platform === 'win32' ? ';' : ':';
  const exes = platform === 'win32' ? ['agy.exe', 'agy.cmd'] : ['agy'];
  for (const entry of pathVar.split(sep)) {
    const trimmed = entry.trim();
    if (trimmed) {
      for (const exe of exes) {
        candidates.push(p.join(trimmed, exe));
      }
    }
  }

  return Array.from(new Set(candidates));
}

export function getAgySpawnOptions(
  bin: string,
  platform: NodeJS.Platform = process.platform
): { shell: boolean; windowsHide: boolean } {
  return {
    shell: platform === 'win32' && /\.(cmd|bat)$/i.test(bin),
    windowsHide: platform === 'win32',
  };
}

export function locateAgyBinary(
  candidates: readonly string[] = getCandidateAgyPaths(),
  existsFn: (p: string) => boolean = (p) => fs.existsSync(p)
): string | null {
  for (const candidate of candidates) {
    try {
      if (existsFn(candidate)) return candidate;
    } catch {
      // ignore unreadable candidate path
    }
  }
  return null;
}

export function buildIsolatedProfileEnv(
  profileFolder: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): NodeJS.ProcessEnv {
  const p = platform === 'win32' ? path.win32 : path;
  return {
    ...baseEnv,
    HOME: profileFolder,
    USERPROFILE: profileFolder,
    XDG_CONFIG_HOME: p.join(profileFolder, '.config'),
    XDG_DATA_HOME: p.join(profileFolder, '.local', 'share'),
  };
}

/**
 * Maps MultiGravity's composer permission picker onto agy's ACP session modes
 * (`default` | `accept-edits` | `auto` | `plan`). `request_review` and `turbo` stay on `default`:
 * review always prompts, and turbo is enforced by `--dangerously-skip-permissions` at spawn.
 */
export function mapPermissionModeToAcpMode(mode: LocalPermissionMode | undefined): string {
  return mode === 'auto' ? 'auto' : 'default';
}

/** Plugin names/targets are passed as argv: refuse anything that could be read as a flag. */
export function assertSafePluginArg(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('-') || /[\0\r\n]/.test(trimmed)) {
    throw new Error('Invalid plugin name or target.');
  }
  return trimmed;
}

export function parseAgyPluginList(stdout: string): EnginePluginInfo[] {
  const start = stdout.indexOf('[');
  if (start < 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.slice(start));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const plugins: EnginePluginInfo[] = [];
  for (const raw of parsed as Array<Record<string, unknown>>) {
    if (typeof raw?.['name'] !== 'string') continue;
    plugins.push({
      name: raw['name'],
      enabled: raw['enabled'] !== false,
      version: typeof raw['version'] === 'string' ? raw['version'] : null,
      source: typeof raw['source'] === 'string' ? raw['source'] : null,
      skills: Array.isArray(raw['skills'])
        ? (raw['skills'] as unknown[]).filter((x): x is string => typeof x === 'string')
        : [],
    });
  }
  return plugins;
}

export function classifyAgyError(
  code: number | undefined,
  message: string
): 'auth_required' | 'quota_hit' | 'error' {
  const lower = message.toLowerCase();
  if (
    code === -32000 ||
    /authentication required|please sign in|not authenticated|login required/i.test(lower)
  ) {
    return 'auth_required';
  }
  if (
    code === 429 ||
    /quota|rate limit|resource_exhausted|too many requests|usage limit|credit/i.test(lower)
  ) {
    return 'quota_hit';
  }
  return 'error';
}

function runAgyCliCommand(
  bin: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [...args], {
      ...(env ? { env } : {}),
      stdio: ['ignore', 'pipe', 'pipe'],
      ...getAgySpawnOptions(bin),
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error((err || out).trim() || `agy ${args[0] ?? ''} exited ${code}`));
        return;
      }
      resolve(out);
    });
  });
}

function createAcpJsonRpcClient(
  child: ChildProcessWithoutNullStreams,
  onNotification?: (
    method: string,
    id: string | number | undefined,
    params: Record<string, unknown>
  ) => void,
  onRpcError?: (code: number | undefined, message: string) => void
) {
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (val: unknown) => void; reject: (err: Error) => void }
  >();

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      return;
    }

    // JSON-RPC 2.0 allows id to be either a number or a string (`agy acp` uses string IDs like "1" for server->client requests)
    const id =
      typeof msg['id'] === 'number' || typeof msg['id'] === 'string' ? msg['id'] : undefined;
    const method = typeof msg['method'] === 'string' ? msg['method'] : undefined;

    if (typeof id === 'number' && !method && pending.has(id)) {
      const entry = pending.get(id)!;
      pending.delete(id);
      const errObj = msg['error'] as { code?: number; message?: string } | undefined;
      if (errObj) {
        const errMessage = errObj.message ?? 'ACP RPC error';
        onRpcError?.(errObj.code, errMessage);
        entry.reject(new Error(errMessage));
      } else {
        entry.resolve(msg['result']);
      }
      return;
    }

    if (method && onNotification) {
      onNotification(method, id, (msg['params'] ?? {}) as Record<string, unknown>);
    }
  });

  const sendRpc = (method: string, params: unknown): Promise<unknown> => {
    const id = nextId++;
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
  };

  const rejectAllPending = (reason: Error) => {
    rl.close();
    for (const entry of pending.values()) {
      entry.reject(reason);
    }
    pending.clear();
  };

  return { sendRpc, rl, rejectAllPending };
}

export class AgyCliAdapter implements IAgentEngineAdapter {
  readonly name = 'agy-cli-acp';
  private customBinaryPath: string | undefined;

  constructor(customBinaryPath?: string) {
    this.customBinaryPath = customBinaryPath?.trim() || undefined;
  }

  setCustomBinaryPath(binaryPath: string | null): void {
    this.customBinaryPath = binaryPath?.trim() || undefined;
  }

  resolveBinaryOrThrow(): string {
    const bin = this.customBinaryPath ?? locateAgyBinary();
    if (!bin || !fs.existsSync(bin)) {
      throw new EngineMissingError();
    }
    return bin;
  }

  async checkHealth(): Promise<EngineHealthStatus> {
    const pin = loadEnginePinConfig();
    const bin = this.customBinaryPath ?? locateAgyBinary();
    if (!bin || !fs.existsSync(bin)) {
      return {
        installed: false,
        binaryPath: null,
        version: null,
        pinnedVersion: pin.pinnedVersion,
        supportedRange: pin.supportedRange,
        compatible: false,
        errorMessage: 'Antigravity CLI (agy) binary not found.',
      };
    }

    try {
      const version = (await runAgyCliCommand(bin, ['--version'])).trim();
      const compatible = isEngineVersionCompatible(version, pin.pinnedVersion);
      return {
        installed: true,
        binaryPath: bin,
        version,
        pinnedVersion: pin.pinnedVersion,
        supportedRange: pin.supportedRange,
        compatible,
        errorMessage: compatible
          ? undefined
          : `Installed agy v${version} is outside supported range (${pin.supportedRange}) for pinned v${pin.pinnedVersion}.`,
      };
    } catch (err) {
      return {
        installed: true,
        binaryPath: bin,
        version: null,
        pinnedVersion: pin.pinnedVersion,
        supportedRange: pin.supportedRange,
        compatible: false,
        errorMessage: getErrorMessage(err),
      };
    }
  }

  async authenticateInteractive(
    profileFolder: string,
    options?: AuthInteractiveOptions
  ): Promise<AuthInteractiveResult> {
    const methodId: AccountAuthMethod = options?.methodId ?? 'oauth-personal';
    const signal = options?.signal;
    if (signal?.aborted) {
      return { authenticated: false, error: 'Sign-in was cancelled.' };
    }

    const bin = this.resolveBinaryOrThrow();
    fs.mkdirSync(profileFolder, { recursive: true, mode: 0o700 });
    // Personal accounts skip the engine's local "Welcome to Antigravity" page and go straight to
    // Google. Business sign-in still needs that page to choose the account type.
    const interceptor = methodId === 'oauth-personal' ? createBrowserInterceptor() : null;
    const env = buildIsolatedProfileEnv(profileFolder);
    if (interceptor) env['PATH'] = `${interceptor.shimDir}${path.delimiter}${env['PATH'] ?? ''}`;
    const loginAbort = new AbortController();

    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['acp'], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        ...getAgySpawnOptions(bin),
      });

      const { sendRpc, rejectAllPending } = createAcpJsonRpcClient(child);
      let settled = false;
      let stderrOutput = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderrOutput += chunk.toString();
      });

      const finish = (result: AuthInteractiveResult) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        loginAbort.abort();
        interceptor?.dispose();
        rejectAllPending(new Error('Auth session closed'));
        if (!child.killed) {
          child.kill('SIGTERM');
        }
        resolve(result);
      };

      const onAbort = () => {
        finish({ authenticated: false, error: 'Sign-in was cancelled.' });
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        loginAbort.abort();
        interceptor?.dispose();
        rejectAllPending(new Error('Auth session failed'));
        reject(err);
      });

      child.on('close', (code) => {
        if (!settled && code !== 0) {
          const detail = stderrOutput.trim();
          finish({
            authenticated: false,
            error: detail
              ? redactSecrets(detail)
              : `Sign-in process exited unexpectedly (code ${String(code ?? 'unknown')}).`,
          });
        }
      });

      // Finish as soon as the engine says the account is signed in, however it tells us: the
      // `authenticate` reply, the Login call's result, or the profile's sign-in status.
      const completeSignIn = async (known?: { email?: string; displayName?: string }) => {
        if (settled) return;
        let email = known?.email?.trim() || undefined;
        let displayName = known?.displayName?.trim() || undefined;
        if (!email) {
          const profile = await this.getAccountProfile(profileFolder).catch(
            () => ({}) as AccountProfileInfo
          );
          email = profile.email;
          displayName = displayName ?? profile.displayName;
        }
        if (email && !displayName) {
          const candidate = await resolveCandidateDisplayNameForEmail(email);
          displayName = formatDisplayNameFromEmail(email, candidate);
        }
        finish({
          authenticated: true,
          ...(email ? { email } : {}),
          ...(displayName ? { displayName } : {}),
        });
      };

      if (interceptor) {
        void interceptor
          .nextOnboardingUrl()
          .then((url) =>
            startGoogleLogin(url, loginAbort.signal, {
              onRejected: () => interceptor.openInBrowser(url),
              onResult: (result) => {
                if (result.ok) void completeSignIn();
                else
                  finish({
                    authenticated: false,
                    error: redactSecrets(result.message ?? 'Google sign-in did not complete.'),
                  });
              },
            }).catch(() => {
              if (!settled) interceptor.openInBrowser(url);
            })
          )
          .catch(() => undefined);
      }

      // A profile that is already signed in (re-authentication) cannot be watched this way.
      const statusArgs = ['login', '--status'];
      const statusEnv = buildIsolatedProfileEnv(profileFolder);
      const isSignedIn = () =>
        runAgyCliCommand(bin, statusArgs, statusEnv).then(
          () => true,
          () => false
        );
      void isSignedIn().then((alreadySignedIn) => {
        if (alreadySignedIn || settled) return;
        const watcher = setInterval(() => {
          if (settled) {
            clearInterval(watcher);
            return;
          }
          void isSignedIn().then((signedIn) => {
            if (signedIn && !settled) {
              clearInterval(watcher);
              void completeSignIn();
            }
          });
        }, 2000);
        watcher.unref?.();
        loginAbort.signal.addEventListener('abort', () => clearInterval(watcher), { once: true });
      });

      void (async () => {
        try {
          await sendRpc('initialize', {
            protocolVersion: 1,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false,
            },
            clientInfo: { name: 'multi-gravity', version: '0.1.0' },
          });
          const authResult = (await sendRpc('authenticate', { methodId })) as
            | {
                email?: unknown;
                name?: unknown;
                displayName?: unknown;
                account?: { email?: unknown; name?: unknown; displayName?: unknown };
              }
            | undefined;
          const rawEmail =
            typeof authResult?.email === 'string'
              ? authResult.email
              : typeof authResult?.account?.email === 'string'
                ? authResult.account.email
                : undefined;
          const rawDisplayName =
            typeof authResult?.displayName === 'string'
              ? authResult.displayName
              : typeof authResult?.name === 'string'
                ? authResult.name
                : typeof authResult?.account?.displayName === 'string'
                  ? authResult.account.displayName
                  : typeof authResult?.account?.name === 'string'
                    ? authResult.account.name
                    : undefined;

          await completeSignIn({ email: rawEmail, displayName: rawDisplayName });
        } catch (err) {
          if (signal?.aborted) {
            finish({ authenticated: false, error: 'Sign-in was cancelled.' });
            return;
          }
          const detail = redactSecrets(getErrorMessage(err));
          finish({
            authenticated: false,
            error: detail || 'Google sign-in did not complete.',
          });
        }
      })();
    });
  }

  async getAccountProfile(profileFolder: string): Promise<AccountProfileInfo> {
    const bin = this.resolveBinaryOrThrow();
    const out = await runAgyCliCommand(
      bin,
      ['login', '--status'],
      buildIsolatedProfileEnv(profileFolder)
    );
    const email = parseAgyLoginStatusEmail(out);
    if (!email) {
      return {};
    }
    const candidate = await resolveCandidateDisplayNameForEmail(email);
    const displayName = formatDisplayNameFromEmail(email, candidate);
    return {
      email,
      ...(displayName ? { displayName } : {}),
    };
  }

  async listModels(profileFolder: string): Promise<ModelDescriptor[]> {
    const bin = this.resolveBinaryOrThrow();
    const out = await runAgyCliCommand(bin, ['models'], buildIsolatedProfileEnv(profileFolder));
    return parseAgyModelsList(out);
  }

  private runPluginCommand(profileFolder: string, args: string[]): Promise<string> {
    const bin = this.resolveBinaryOrThrow();
    return runAgyCliCommand(bin, ['plugin', ...args], buildIsolatedProfileEnv(profileFolder));
  }

  async listPlugins(profileFolder: string): Promise<EnginePluginInfo[]> {
    const out = await this.runPluginCommand(profileFolder, ['list', '--json']);
    return parseAgyPluginList(out);
  }

  async installPlugin(profileFolder: string, target: string): Promise<void> {
    await this.runPluginCommand(profileFolder, ['install', assertSafePluginArg(target)]);
  }

  async setPluginEnabled(profileFolder: string, name: string, enabled: boolean): Promise<void> {
    await this.runPluginCommand(profileFolder, [
      enabled ? 'enable' : 'disable',
      assertSafePluginArg(name),
    ]);
  }

  async uninstallPlugin(profileFolder: string, name: string): Promise<void> {
    await this.runPluginCommand(profileFolder, ['uninstall', assertSafePluginArg(name)]);
  }

  async startSession(options: EngineSessionOptions): Promise<EngineSessionHandle> {
    const bin = this.resolveBinaryOrThrow();
    const args = ['acp', '--disable-telemetry'];
    if (options.permissionMode === 'turbo') {
      args.push('--dangerously-skip-permissions');
    }
    for (const extraDir of options.additionalDirectories ?? []) {
      args.push('--add-dir', extraDir);
    }

    const child: ChildProcessWithoutNullStreams = spawn(bin, args, {
      cwd: options.cwd,
      env: buildIsolatedProfileEnv(options.profileFolder),
      stdio: ['pipe', 'pipe', 'pipe'],
      ...getAgySpawnOptions(bin),
    });

    const listeners = new Set<(event: EngineEvent) => void>();
    const earlyEvents: EngineEvent[] = [];
    const emit = (event: EngineEvent) => {
      if (listeners.size === 0) {
        earlyEvents.push(event);
        return;
      }
      for (const listener of listeners) listener(event);
    };

    // `session/load` replays the whole saved history as session/update notifications BEFORE its
    // response arrives. Those turns are already persisted by MultiGravity, so drop them to avoid
    // duplicated assistant/user messages in the transcript.
    let replayingHistory = Boolean(options.conversationId);

    const pendingPermissions = new Map<
      string,
      { rpcId: string | number; allowOptionId: string; denyOptionId: string }
    >();

    const { sendRpc, rejectAllPending } = createAcpJsonRpcClient(
      child,
      (method, id, params) => {
        if (method === 'session/request_permission' && id !== undefined) {
          const permEvent = parseAcpPermissionParams(params);
          const optionsList = Array.isArray(params['options'])
            ? (params['options'] as Array<{ optionId?: unknown; kind?: unknown; name?: unknown }>)
            : [];
          const allowOpt = optionsList.find(
            (o) => o.kind === 'allow_once' || /allow/i.test(String(o.optionId ?? o.name ?? ''))
          );
          const denyOpt = optionsList.find(
            (o) =>
              o.kind === 'reject_once' || /deny|reject/i.test(String(o.optionId ?? o.name ?? ''))
          );
          pendingPermissions.set(permEvent.request.id, {
            rpcId: id,
            allowOptionId: typeof allowOpt?.optionId === 'string' ? allowOpt.optionId : 'allow',
            denyOptionId: typeof denyOpt?.optionId === 'string' ? denyOpt.optionId : 'deny',
          });
          emit(permEvent);
          return;
        }

        if (method === 'session/update') {
          if (replayingHistory) return;
          const ev = parseAcpNotification(params);
          if (ev) emit(ev);
        }
      },
      (code, errMessage) => {
        const kind = classifyAgyError(code, errMessage);
        if (kind === 'auth_required') emit({ type: 'auth_required', message: errMessage });
        else if (kind === 'quota_hit') emit({ type: 'quota_hit', message: errMessage });
      }
    );

    child.stderr.on('data', (d: Buffer) => {
      const text = d.toString().trim();
      if (!text) return;
      const kind = classifyAgyError(undefined, text);
      if (kind === 'quota_hit') emit({ type: 'quota_hit', message: text });
      else if (kind === 'auth_required') emit({ type: 'auth_required', message: text });
    });

    child.on('close', (code, signal) => {
      rejectAllPending(new Error(`Engine process exited (${code ?? signal ?? 'unknown'})`));
      emit({ type: 'exit', code, signal });
    });

    await sendRpc('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'multi-gravity', version: '0.1.0' },
    });

    const sessionResult = (await sendRpc(
      options.conversationId ? 'session/load' : 'session/new',
      options.conversationId
        ? { sessionId: options.conversationId, cwd: options.cwd, mcpServers: [] }
        : {
            cwd: options.cwd,
            mcpServers: [],
            additionalDirectories: options.additionalDirectories ?? [],
          }
    )) as { sessionId?: string };

    replayingHistory = false;
    const sessionId = sessionResult.sessionId ?? options.conversationId ?? randomUUID();

    await this.applyConfigOptions(sendRpc, sessionId, options.model, options.effort);
    await this.applySessionMode(sendRpc, sessionId, options.permissionMode);
    emit({ type: 'session_ready', conversationId: sessionId });

    return {
      sessionId,
      pid: child.pid,
      onEvent(listener) {
        listeners.add(listener);
        if (earlyEvents.length > 0) {
          const replay = earlyEvents.splice(0, earlyEvents.length);
          for (const ev of replay) listener(ev);
        }
        return () => listeners.delete(listener);
      },
      setModelAndEffort: async (model: string, effort: EffortLevel) => {
        await this.applyConfigOptions(sendRpc, sessionId, model, effort);
      },
      setPermissionMode: async (mode: LocalPermissionMode) => {
        await this.applySessionMode(sendRpc, sessionId, mode);
      },
      respondToPermission: async (requestId: string, approved: boolean) => {
        const pending = pendingPermissions.get(requestId);
        if (!pending) return;
        pendingPermissions.delete(requestId);
        child.stdin.write(
          JSON.stringify({
            jsonrpc: '2.0',
            id: pending.rpcId,
            result: {
              outcome: {
                outcome: 'selected',
                optionId: approved ? pending.allowOptionId : pending.denyOptionId,
              },
            },
          }) + '\n'
        );
      },
      sendPrompt: async (prompt: string, attachments: readonly PromptAttachment[] = []) => {
        const res = (await sendRpc('session/prompt', {
          sessionId,
          prompt: buildAcpPromptBlocks(prompt, attachments),
        })) as { stopReason?: string; usage?: Record<string, number> };
        emit({
          type: 'turn_done',
          stopReason: res.stopReason ?? 'end_turn',
          usage: res.usage
            ? {
                tokensIn: res.usage['inputTokens'] ?? 0,
                tokensOut: res.usage['outputTokens'] ?? 0,
                thinkingTokens: res.usage['thoughtTokens'] ?? 0,
                cacheReadTokens: res.usage['cachedReadTokens'] ?? 0,
                totalTokens: res.usage['totalTokens'] ?? 0,
              }
            : undefined,
        });
      },
      stop: async () => {
        if (child.stdin.writable) {
          try {
            child.stdin.write(
              JSON.stringify({
                jsonrpc: '2.0',
                method: 'session/cancel',
                params: { sessionId },
              }) + '\n'
            );
          } catch {
            // ignore if stdin closed concurrently
          }
        }
        if (child.exitCode !== null || child.signalCode !== null) {
          return;
        }
        try {
          child.kill('SIGTERM');
        } catch {
          return;
        }
        await new Promise<void>((resolve) => {
          if (child.exitCode !== null || child.signalCode !== null) {
            resolve();
            return;
          }
          const killTimer = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch {
              // process already exited
            }
            resolve();
          }, 1500);
          killTimer.unref?.();
          child.once('close', () => {
            clearTimeout(killTimer);
            resolve();
          });
        });
      },
    };
  }

  private async applySessionMode(
    sendRpc: (method: string, params: unknown) => Promise<unknown>,
    sessionId: string,
    permissionMode: LocalPermissionMode | undefined
  ): Promise<void> {
    const modeId = mapPermissionModeToAcpMode(permissionMode);
    try {
      await sendRpc('session/set_config_option', { sessionId, configId: 'mode', value: modeId });
    } catch {
      try {
        await sendRpc('session/set_mode', { sessionId, modeId });
      } catch {
        // Mode switching unsupported on this build: MultiGravity's own approval gate still applies
      }
    }
  }

  private async applyConfigOptions(
    sendRpc: (method: string, params: unknown) => Promise<unknown>,
    sessionId: string,
    model: string,
    effort: EffortLevel
  ): Promise<void> {
    try {
      await sendRpc('session/set_config_option', {
        sessionId,
        configId: 'model',
        value: model,
      });
    } catch {
      try {
        await sendRpc('session/set_model', { sessionId, modelId: model });
      } catch {
        // Ignore if model setter is unsupported on this session/build
      }
    }
    if (effort !== 'fixed') {
      try {
        await sendRpc('session/set_config_option', {
          sessionId,
          configId: 'thought_level',
          value: effort,
        });
      } catch {
        // Ignore gracefully when thought_level is fixed or unsupported
      }
    }
  }
}
