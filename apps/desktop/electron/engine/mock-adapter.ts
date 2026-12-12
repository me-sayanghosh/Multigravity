import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountAuthMethod,
  EffortLevel,
  EngineHealthStatus,
  EnginePluginInfo,
  ModelDescriptor,
  PromptAttachment,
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

/** Unique-per-profile fake email so multi-account tests don't look like duplicate sign-ins. */
function mockEmailForProfile(profileFolder: string): string {
  const id = profileFolder.split(/[\\/]/).filter(Boolean).pop() ?? 'profile';
  return `mock-${id.slice(0, 8)}@example.com`;
}

export class MockEngineAdapter implements IAgentEngineAdapter {
  readonly name = 'mock-engine';
  public failNextPromptWith: 'quota_hit' | 'auth_required' | 'crash' | null = null;
  public failAccountNextPrompt = new Map<string, 'quota_hit' | 'auth_required' | 'crash'>();
  public requirePermissionOnPrompt = false;
  public lastAuthMethod: AccountAuthMethod | null = null;
  public failNextAuthWith: string | null = null;
  public authDelayMs = 0;
  public lastModelByAccount = new Map<string, { model: string; effort: EffortLevel }>();
  public lastAttachmentsByAccount = new Map<string, PromptAttachment[]>();

  async checkHealth(): Promise<EngineHealthStatus> {
    return {
      installed: true,
      binaryPath: '/mock/bin/agy',
      version: '1.5.19',
      pinnedVersion: '1.5.19',
      compatible: true,
    };
  }

  async authenticateInteractive(
    _profileFolder: string,
    options?: AuthInteractiveOptions
  ): Promise<AuthInteractiveResult> {
    const methodId: AccountAuthMethod = options?.methodId ?? 'oauth-personal';
    this.lastAuthMethod = methodId;

    if (options?.signal?.aborted) {
      return { authenticated: false, error: 'Sign-in was cancelled.' };
    }

    if (this.authDelayMs > 0) {
      const cancelled = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          options?.signal?.removeEventListener('abort', onAbort);
          resolve(false);
        }, this.authDelayMs);
        const onAbort = () => {
          clearTimeout(timer);
          resolve(true);
        };
        options?.signal?.addEventListener('abort', onAbort, { once: true });
      });
      if (cancelled) {
        return { authenticated: false, error: 'Sign-in was cancelled.' };
      }
    }

    if (this.failNextAuthWith) {
      const error = this.failNextAuthWith;
      this.failNextAuthWith = null;
      return { authenticated: false, error };
    }

    return {
      authenticated: true,
      email:
        methodId === 'oauth-business'
          ? 'enterprise@company.com'
          : mockEmailForProfile(_profileFolder),
      displayName: methodId === 'oauth-business' ? 'Enterprise User' : 'Mock User',
    };
  }

  async getAccountProfile(_profileFolder: string): Promise<AccountProfileInfo> {
    return {
      email: mockEmailForProfile(_profileFolder),
      displayName: 'Mock User',
    };
  }

  async listModels(_profileFolder: string): Promise<ModelDescriptor[]> {
    return [
      {
        baseId: 'gemini-4-hydrogen',
        displayName: 'Gemini 4 Hydrogen',
        adjustable: true,
        supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
        defaultNewTaskEffort: 'medium',
        available: true,
        variantIds: {
          low: 'gemini-4-hydrogen-low',
          medium: 'gemini-4-hydrogen-medium',
          high: 'gemini-4-hydrogen-high',
          xhigh: 'gemini-4-hydrogen-xhigh',
        },
      },
    ];
  }

  private readonly pluginsByProfile = new Map<string, Map<string, EnginePluginInfo>>();

  private pluginsFor(profileFolder: string): Map<string, EnginePluginInfo> {
    let plugins = this.pluginsByProfile.get(profileFolder);
    if (!plugins) {
      plugins = new Map();
      this.pluginsByProfile.set(profileFolder, plugins);
    }
    return plugins;
  }

  async listPlugins(profileFolder: string): Promise<EnginePluginInfo[]> {
    return [...this.pluginsFor(profileFolder).values()];
  }

  async installPlugin(profileFolder: string, target: string): Promise<void> {
    if (target.startsWith('bad')) throw new Error(`unknown marketplace: ${target}`);
    let name = target.split('@')[0] ?? target;
    if (path.isAbsolute(target)) {
      // Like agy, a local plugin folder is named by its plugin.json (fallback: folder name).
      try {
        const manifest = JSON.parse(fs.readFileSync(path.join(target, 'plugin.json'), 'utf8')) as {
          name?: string;
        };
        name = manifest.name || path.basename(target);
      } catch {
        name = path.basename(target);
      }
    }
    this.pluginsFor(profileFolder).set(name, {
      name,
      enabled: true,
      version: '1.0.0',
      source: target.split('@')[1] ?? null,
      skills: [`${name}-skill`],
    });
  }

  async setPluginEnabled(profileFolder: string, name: string, enabled: boolean): Promise<void> {
    const plugin = this.pluginsFor(profileFolder).get(name);
    if (!plugin) throw new Error(`plugin "${name}" not found or invalid`);
    plugin.enabled = enabled;
  }

  async uninstallPlugin(profileFolder: string, name: string): Promise<void> {
    this.pluginsFor(profileFolder).delete(name);
  }

  async startSession(options: EngineSessionOptions): Promise<EngineSessionHandle> {
    const sessionId = options.conversationId ?? randomUUID();
    const listeners = new Set<(event: EngineEvent) => void>();
    const emit = (event: EngineEvent) => {
      for (const listener of listeners) listener(event);
    };

    const pendingPermissions = new Map<string, (approved: boolean) => void>();
    let stopped = false;

    queueMicrotask(() => {
      emit({ type: 'session_ready', conversationId: sessionId });
    });

    this.lastModelByAccount.set(options.accountId, {
      model: options.model,
      effort: options.effort,
    });

    return {
      sessionId,
      onEvent(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setModelAndEffort: async (model: string, effort: EffortLevel) => {
        this.lastModelByAccount.set(options.accountId, { model, effort });
      },
      async respondToPermission(requestId: string, approved: boolean) {
        const resolver = pendingPermissions.get(requestId);
        if (resolver) {
          pendingPermissions.delete(requestId);
          resolver(approved);
        }
      },
      sendPrompt: async (prompt: string, attachments: readonly PromptAttachment[] = []) => {
        if (stopped) throw new Error('Session is stopped');
        this.lastAttachmentsByAccount.set(options.accountId, [...attachments]);
        const perAccountMode = this.failAccountNextPrompt.get(options.accountId) ?? null;
        if (perAccountMode) {
          this.failAccountNextPrompt.delete(options.accountId);
        }
        const mode = perAccountMode ?? this.failNextPromptWith;
        if (!perAccountMode) {
          this.failNextPromptWith = null;
        }

        if (mode === 'quota_hit') {
          emit({ type: 'quota_hit', message: 'Quota exceeded for account' });
          return;
        }
        if (mode === 'auth_required') {
          emit({ type: 'auth_required', message: 'Authentication required' });
          return;
        }
        if (mode === 'crash') {
          emit({ type: 'exit', code: 137, signal: 'SIGKILL' });
          return;
        }

        if (this.requirePermissionOnPrompt) {
          const reqId = randomUUID();
          const approved = await new Promise<boolean>((resolve) => {
            pendingPermissions.set(reqId, resolve);
            emit({
              type: 'permission_request',
              request: {
                id: reqId,
                title: 'echo mock_cmd',
                kind: 'execute',
                riskLevel: 'medium',
                commandOrPath: 'echo mock_cmd',
                createdAt: Date.now(),
              },
            });
          });
          if (!approved) {
            emit({ type: 'turn_done', stopReason: 'cancelled' });
            return;
          }
        }

        const attachNote =
          attachments.length > 0
            ? ` [attachments: ${attachments.map((a) => a.name).join(', ')}]`
            : '';
        emit({ type: 'text_delta', delta: `[${options.accountId}] ` });
        emit({ type: 'text_delta', delta: `Echo: ${prompt}${attachNote}` });
        const usage = {
          tokensIn: 100,
          tokensOut: 20,
          thinkingTokens: 10,
          cacheReadTokens: 0,
          totalTokens: 120,
        };
        emit({ type: 'usage', usage });
        emit({ type: 'turn_done', stopReason: 'end_turn', usage });
      },
      async stop() {
        stopped = true;
        // Like the real adapter, unblock any in-flight turn waiting on a permission answer
        for (const resolve of pendingPermissions.values()) resolve(false);
        pendingPermissions.clear();
        emit({ type: 'exit', code: 0, signal: null });
      },
    };
  }
}
