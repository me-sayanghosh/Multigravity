import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import {
  parseAgyModelsList,
  type EffortLevel,
  type EngineHealthStatus,
  type ModelDescriptor,
  type PromptAttachment,
} from '@multigravity/shared';
import type {
  EngineEvent,
  EngineSessionHandle,
  EngineSessionOptions,
  IAgentEngineAdapter,
} from './adapter.js';
import { parseAcpNotification, parseAcpPermissionParams } from './stream-parser.js';

export const PINNED_ENGINE_VERSION = '1.5.19';
export const SUPPORTED_ENGINE_RANGE = '>=1.5.19 <2.0.0';

const MAX_INLINE_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_INLINE_TEXT_BYTES = 256 * 1024;

function inferAttachmentMimeType(name: string, kind: PromptAttachment['kind']): string {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.json') return 'application/json';
  if (ext === '.md') return 'text/markdown';
  if (ext === '.csv') return 'text/csv';
  if (ext === '.pdf') return 'application/pdf';
  return kind === 'image' ? 'image/png' : 'text/plain';
}

export function buildAcpPromptBlocks(
  prompt: string,
  attachments: readonly PromptAttachment[] = []
): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const referenceNotes: string[] = [];

  for (const att of attachments) {
    const mimeType = att.mimeType || inferAttachmentMimeType(att.name, att.kind);

    if (att.kind === 'image') {
      let base64 = att.dataBase64;
      if (!base64 && att.filePath) {
        try {
          const stat = fs.statSync(att.filePath);
          if (stat.isFile() && stat.size <= MAX_INLINE_IMAGE_BYTES) {
            base64 = fs.readFileSync(att.filePath).toString('base64');
          }
        } catch {
          // Fall back to path reference note below if unreadable
        }
      }
      if (base64) {
        blocks.push({ type: 'image', data: base64, mimeType });
        referenceNotes.push(`${att.name}${att.filePath ? ` (${att.filePath})` : ''}`);
        continue;
      }
    }

    if (att.kind === 'text') {
      let textContent = att.textContent;
      if (textContent === undefined && att.filePath) {
        try {
          const stat = fs.statSync(att.filePath);
          if (stat.isFile() && stat.size <= MAX_INLINE_TEXT_BYTES) {
            textContent = fs.readFileSync(att.filePath, 'utf8');
          }
        } catch {
          // Fall back to path reference note below if unreadable
        }
      }
      if (textContent !== undefined) {
        const uri = att.filePath
          ? pathToFileURL(att.filePath).href
          : `attachment://${encodeURIComponent(att.name)}`;
        blocks.push({
          type: 'resource',
          resource: {
            uri,
            mimeType,
            text: textContent,
          },
        });
        referenceNotes.push(`${att.name}${att.filePath ? ` (${att.filePath})` : ''}`);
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

export interface EnginePinConfig {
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

export interface Semver {
  major: number;
  minor: number;
  patch: number;
}

export function parseSemver(raw: string): Semver | null {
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
      const version = await this.readVersion(bin);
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
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private readVersion(bin: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['--version'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        ...getAgySpawnOptions(bin),
      });
      let out = '';
      let err = '';
      child.stdout.on('data', (d: Buffer) => (out += d.toString()));
      child.stderr.on('data', (d: Buffer) => (err += d.toString()));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0) reject(new Error(err.trim() || `agy --version exited ${code}`));
        else resolve(out.trim());
      });
    });
  }

  async authenticateInteractive(
    profileFolder: string
  ): Promise<{ authenticated: boolean; email?: string }> {
    const bin = this.resolveBinaryOrThrow();
    fs.mkdirSync(profileFolder, { recursive: true, mode: 0o700 });
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['acp'], {
        env: buildIsolatedProfileEnv(profileFolder),
        stdio: ['pipe', 'pipe', 'pipe'],
        ...getAgySpawnOptions(bin),
      });

      let nextId = 1;
      const pending = new Map<
        number,
        { resolve: (val: unknown) => void; reject: (err: Error) => void }
      >();

      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on('line', (line) => {
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: unknown;
            error?: { message?: string };
          };
          if (msg.id !== undefined && pending.has(msg.id)) {
            const entry = pending.get(msg.id)!;
            pending.delete(msg.id);
            if (msg.error) entry.reject(new Error(msg.error.message ?? 'Auth failed'));
            else entry.resolve(msg.result);
          }
        } catch {
          // ignore non-JSON lines
        }
      });

      const rpc = (method: string, params: unknown) => {
        const id = nextId++;
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
        return new Promise((res, rej) => pending.set(id, { resolve: res, reject: rej }));
      };

      child.on('error', reject);

      void (async () => {
        try {
          await rpc('initialize', {
            protocolVersion: 1,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false,
            },
            clientInfo: { name: 'multi-gravity', version: '0.1.0' },
          });
          await rpc('authenticate', { methodId: 'oauth-personal' });
          resolve({ authenticated: true });
        } catch {
          resolve({ authenticated: false });
        } finally {
          rl.close();
          child.kill('SIGTERM');
        }
      })();
    });
  }

  async listModels(profileFolder: string): Promise<ModelDescriptor[]> {
    const bin = this.resolveBinaryOrThrow();
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['models'], {
        env: buildIsolatedProfileEnv(profileFolder),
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
          reject(new Error((err || out).trim() || `agy models exited ${code}`));
          return;
        }
        resolve(parseAgyModelsList(out));
      });
    });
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

    let nextId = 1;
    const pendingRpc = new Map<
      number,
      { resolve: (val: unknown) => void; reject: (err: Error) => void }
    >();
    const pendingPermissions = new Map<
      string,
      { rpcId: string | number; allowOptionId: string; denyOptionId: string }
    >();

    const sendRpc = (method: string, params: unknown): Promise<unknown> => {
      const id = nextId++;
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      return new Promise((resolve, reject) => {
        pendingRpc.set(id, { resolve, reject });
      });
    };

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

      if (typeof id === 'number' && !method && pendingRpc.has(id)) {
        const entry = pendingRpc.get(id)!;
        pendingRpc.delete(id);
        const errObj = msg['error'] as { code?: number; message?: string } | undefined;
        if (errObj) {
          const errMessage = errObj.message ?? 'ACP RPC error';
          const kind = classifyAgyError(errObj.code, errMessage);
          if (kind === 'auth_required') emit({ type: 'auth_required', message: errMessage });
          else if (kind === 'quota_hit') emit({ type: 'quota_hit', message: errMessage });
          entry.reject(new Error(errMessage));
        } else {
          entry.resolve(msg['result']);
        }
        return;
      }

      if (method === 'session/request_permission' && id !== undefined) {
        const params = (msg['params'] ?? {}) as Record<string, unknown>;
        const permEvent = parseAcpPermissionParams(params);
        const optionsList = Array.isArray(params['options'])
          ? (params['options'] as Array<{ optionId?: unknown; kind?: unknown; name?: unknown }>)
          : [];
        const allowOpt = optionsList.find(
          (o) => o.kind === 'allow_once' || /allow/i.test(String(o.optionId ?? o.name ?? ''))
        );
        const denyOpt = optionsList.find(
          (o) => o.kind === 'reject_once' || /deny|reject/i.test(String(o.optionId ?? o.name ?? ''))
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
        const params = (msg['params'] ?? {}) as Record<string, unknown>;
        const ev = parseAcpNotification(params);
        if (ev) emit(ev);
      }
    });

    child.stderr.on('data', (d: Buffer) => {
      const text = d.toString().trim();
      if (!text) return;
      const kind = classifyAgyError(undefined, text);
      if (kind === 'quota_hit') emit({ type: 'quota_hit', message: text });
      else if (kind === 'auth_required') emit({ type: 'auth_required', message: text });
    });

    child.on('close', (code, signal) => {
      rl.close();
      for (const entry of pendingRpc.values()) {
        entry.reject(new Error(`Engine process exited (${code ?? signal ?? 'unknown'})`));
      }
      pendingRpc.clear();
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

    const sessionId = sessionResult.sessionId ?? options.conversationId ?? randomUUID();

    await this.applyConfigOptions(sendRpc, sessionId, options.model, options.effort);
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
        try {
          child.stdin.write(
            JSON.stringify({
              jsonrpc: '2.0',
              method: 'session/cancel',
              params: { sessionId },
            }) + '\n'
          );
        } catch {
          // ignore if stdin already closed
        }
        try {
          child.kill('SIGTERM');
        } catch {
          return;
        }
        if (child.exitCode === null && !child.killed) {
          return;
        }
        await new Promise<void>((resolve) => {
          if (child.exitCode !== null) {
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
