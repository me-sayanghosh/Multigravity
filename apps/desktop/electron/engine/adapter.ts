import type {
  AccountAuthMethod,
  ApprovalRequestPayload,
  EffortLevel,
  EngineHealthStatus,
  LocalPermissionMode,
  EnginePluginInfo,
  ModelDescriptor,
  PromptAttachment,
} from '@multigravity/shared';

export interface EngineUsageSnapshot {
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export type EngineEvent =
  | { type: 'session_ready'; conversationId: string }
  | { type: 'text_delta'; delta: string }
  | {
      type: 'tool_call';
      toolCallId: string;
      title: string;
      status: 'running' | 'done' | 'failed';
      output?: string;
    }
  | { type: 'permission_request'; request: Omit<ApprovalRequestPayload, 'accountId' | 'taskId'> }
  | { type: 'usage'; usage: EngineUsageSnapshot }
  | { type: 'turn_done'; stopReason: string; usage?: EngineUsageSnapshot }
  | { type: 'quota_hit'; message: string }
  | { type: 'auth_required'; message: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'exit'; code: number | null; signal: string | null };

export interface EngineSessionOptions {
  accountId: string;
  taskId: string;
  profileFolder: string;
  cwd: string;
  additionalDirectories?: string[];
  model: string;
  effort: EffortLevel;
  permissionMode?: LocalPermissionMode;
  conversationId?: string | null;
}

export interface EngineSessionHandle {
  readonly sessionId: string;
  readonly pid?: number;
  sendPrompt(prompt: string, attachments?: readonly PromptAttachment[]): Promise<void>;
  respondToPermission(requestId: string, approved: boolean): Promise<void>;
  setModelAndEffort(model: string, effort: EffortLevel): Promise<void>;
  setPermissionMode?(mode: LocalPermissionMode): Promise<void>;
  stop(): Promise<void>;
  onEvent(listener: (event: EngineEvent) => void): () => void;
}

export interface AuthInteractiveOptions {
  methodId?: AccountAuthMethod;
  signal?: AbortSignal;
}

export interface AccountProfileInfo {
  email?: string;
  displayName?: string;
}

export interface AuthInteractiveResult extends AccountProfileInfo {
  authenticated: boolean;
  error?: string;
}

export interface IAgentEngineAdapter {
  readonly name: string;
  setCustomBinaryPath?(binaryPath: string | null): void;
  checkHealth(): Promise<EngineHealthStatus>;
  authenticateInteractive(
    profileFolder: string,
    options?: AuthInteractiveOptions
  ): Promise<AuthInteractiveResult>;
  getAccountProfile?(profileFolder: string): Promise<AccountProfileInfo>;
  listModels(profileFolder: string): Promise<ModelDescriptor[]>;
  startSession(options: EngineSessionOptions): Promise<EngineSessionHandle>;
  listPlugins?(profileFolder: string): Promise<EnginePluginInfo[]>;
  installPlugin?(profileFolder: string, target: string): Promise<void>;
  setPluginEnabled?(profileFolder: string, name: string, enabled: boolean): Promise<void>;
  uninstallPlugin?(profileFolder: string, name: string): Promise<void>;
}
