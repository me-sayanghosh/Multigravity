import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import {
  parseAgyModelsList,
  type EffortLevel,
  type EngineHealthStatus,
  type ModelDescriptor,
} from '@multigravity/shared';
import type {
  EngineEvent,
  EngineSessionHandle,
  EngineSessionOptions,
  IAgentEngineAdapter,
} from './adapter.js';

export const PINNED_ENGINE_VERSION = '1.5.19';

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
  const candidates: string[] = [];
  if (env['AGY_BIN']) candidates.push(env['AGY_BIN']);

  if (platform === 'win32') {
    const localAppData = env['LOCALAPPDATA'] || path.join(homeDir, 'AppData', 'Local');
    candidates.push(path.join(localAppData, 'agy', 'bin', 'agy.exe'));
  } else {
    candidates.push(path.join(homeDir, '.local', 'bin', 'agy'));
    candidates.push('/opt/homebrew/bin/agy');
    candidates.push('/usr/local/bin/agy');
  }

  const pathVar = env['PATH'] || '';
  const sep = platform === 'win32' ? ';' : ':';
  const exe = platform === 'win32' ? 'agy.exe' : 'agy';
  for (const entry of pathVar.split(sep)) {
    if (entry.trim()) {
      candidates.push(path.join(entry.trim(), exe));
    }
  }

  return Array.from(new Set(candidates));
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
  baseEnv: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  return {
    ...baseEnv,
    HOME: profileFolder,
    USERPROFILE: profileFolder,
    XDG_CONFIG_HOME: path.join(profileFolder, '.config'),
    XDG_DATA_HOME: path.join(profileFolder, '.local', 'share'),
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

  constructor(private readonly customBinaryPath?: string) {}

  resolveBinaryOrThrow(): string {
    const bin = this.customBinaryPath ?? locateAgyBinary();
    if (!bin || !fs.existsSync(bin)) {
      throw new EngineMissingError();
    }
    return bin;
  }

  async checkHealth(): Promise<EngineHealthStatus> {
    const bin = this.customBinaryPath ?? locateAgyBinary();
    if (!bin || !fs.existsSync(bin)) {
      return {
        installed: false,
        binaryPath: null,
        version: null,
        pinnedVersion: PINNED_ENGINE_VERSION,
        compatible: false,
        errorMessage: 'Antigravity CLI (agy) binary not found.',
      };
    }

    try {
      const version = await this.readVersion(bin);
      const compatible = isEngineVersionCompatible(version, PINNED_ENGINE_VERSION);
      return {
        installed: true,
        binaryPath: bin,
        version,
        pinnedVersion: PINNED_ENGINE_VERSION,
        compatible,
        errorMessage: compatible
          ? undefined
          : `Installed agy v${version} is outside tested range for pinned v${PINNED_ENGINE_VERSION}.`,
      };
    } catch (err) {
      return {
        installed: true,
        binaryPath: bin,
        version: null,
        pinnedVersion: PINNED_ENGINE_VERSION,
        compatible: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private readVersion(bin: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['--version'], { stdio: ['ignore', 'pipe', 'pipe'] });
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
      const child = spawn(bin, ['acp', '--login'], {
        env: buildIsolatedProfileEnv(profileFolder),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let combined = '';
      child.stdout.on('data', (d: Buffer) => (combined += d.toString()));
      child.stderr.on('data', (d: Buffer) => (combined += d.toString()));
      child.on('error', reject);
      child.on('close', (code) => {
        const emailMatch = combined.match(/Logged in as\s+([^\s.]+@[^\s]+)/i);
        resolve({
          authenticated: code === 0,
          email: emailMatch?.[1],
        });
      });
    });
  }

  async listModels(profileFolder: string): Promise<ModelDescriptor[]> {
    const bin = this.resolveBinaryOrThrow();
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['models'], {
        env: buildIsolatedProfileEnv(profileFolder),
        stdio: ['ignore', 'pipe', 'pipe'],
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
    for (const extraDir of options.additionalDirectories ?? []) {
      args.push('--add-dir', extraDir);
    }

    const child: ChildProcessWithoutNullStreams = spawn(bin, args, {
      cwd: options.cwd,
      env: buildIsolatedProfileEnv(options.profileFolder),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const listeners = new Set<(event: EngineEvent) => void>();
    const emit = (event: EngineEvent) => {
      for (const listener of listeners) listener(event);
    };

    let nextId = 1;
    const pendingRpc = new Map<
      number,
      { resolve: (val: unknown) => void; reject: (err: Error) => void }
    >();
    const pendingPermissions = new Map<string, number>();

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

      const id = typeof msg['id'] === 'number' ? msg['id'] : undefined;
      const method = typeof msg['method'] === 'string' ? msg['method'] : undefined;

      if (id !== undefined && !method && pendingRpc.has(id)) {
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
        const params = (msg['params'] ?? {}) as {
          toolCall?: { title?: string; kind?: string };
        };
        const reqId = randomUUID();
        pendingPermissions.set(reqId, id);
        const title = params.toolCall?.title ?? 'Tool permission requested';
        const rawKind = params.toolCall?.kind;
        const kind = rawKind === 'execute' ? 'execute' : rawKind === 'delete' ? 'delete' : 'other';
        emit({
          type: 'permission_request',
          request: {
            id: reqId,
            title,
            kind,
            riskLevel: kind === 'delete' ? 'high' : 'medium',
            commandOrPath: title,
            createdAt: Date.now(),
          },
        });
        return;
      }

      if (method === 'session/update') {
        const params = (msg['params'] ?? {}) as {
          update?: {
            sessionUpdate?: string;
            content?: { text?: string };
            toolCallId?: string;
            title?: string;
            status?: string;
            usage?: Record<string, number>;
          };
        };
        const upd = params.update;
        if (!upd) return;
        if (upd.sessionUpdate === 'agent_message_chunk' && upd.content?.text) {
          emit({ type: 'text_delta', delta: upd.content.text });
        } else if (upd.sessionUpdate === 'tool_call' || upd.sessionUpdate === 'tool_call_update') {
          emit({
            type: 'tool_call',
            toolCallId: upd.toolCallId ?? randomUUID(),
            title: upd.title ?? 'Tool call',
            status: upd.status === 'completed' ? 'done' : 'running',
          });
        } else if (upd.sessionUpdate === 'usage_update' && upd.usage) {
          emit({
            type: 'usage',
            usage: {
              tokensIn: upd.usage['inputTokens'] ?? 0,
              tokensOut: upd.usage['outputTokens'] ?? 0,
              thinkingTokens: upd.usage['thoughtTokens'] ?? 0,
              cacheReadTokens: upd.usage['cachedReadTokens'] ?? 0,
              totalTokens: upd.usage['totalTokens'] ?? 0,
            },
          });
        }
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
      onEvent(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setModelAndEffort: async (model: string, effort: EffortLevel) => {
        await this.applyConfigOptions(sendRpc, sessionId, model, effort);
      },
      respondToPermission: async (requestId: string, approved: boolean) => {
        const rpcId = pendingPermissions.get(requestId);
        if (rpcId === undefined) return;
        pendingPermissions.delete(requestId);
        child.stdin.write(
          JSON.stringify({
            jsonrpc: '2.0',
            id: rpcId,
            result: {
              outcome: {
                outcome: 'selected',
                optionId: approved ? 'allow' : 'deny',
              },
            },
          }) + '\n'
        );
      },
      sendPrompt: async (prompt: string) => {
        const res = (await sendRpc('session/prompt', {
          sessionId,
          prompt: [{ type: 'text', text: prompt }],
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
        child.kill('SIGTERM');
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
      if (effort !== 'fixed') {
        await sendRpc('session/set_config_option', {
          sessionId,
          configId: 'thought_level',
          value: effort,
        });
      }
    } catch {
      // Some models or older CLI builds may not support setting both options; ignore gracefully
    }
  }
}
