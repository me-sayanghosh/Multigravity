import type { DatabaseSync } from 'node:sqlite';
import {
  clampVolumePercent,
  DEFAULT_APP_SETTINGS,
  DEFAULT_APPEARANCE_SETTINGS,
  DEFAULT_BROWSER_SETTINGS,
  DEFAULT_NETWORK_ACCESS_RULES,
  DEFAULT_TOOL_PERMISSIONS,
  DEFAULT_VOICE_SETTINGS,
  isAppearanceContrastMode,
  isAppearanceThemeMode,
  isConversationStepDetail,
  isInterfaceLayout,
  isLocalPermissionMode,
  isQueuedMessageBehavior,
  isSendMessageKey,
  normalizeHexColor,
  type AppSettings,
  type AppearanceSettings,
  type BrowserSettings,
  type NetworkAccessRulesConfig,
  type ShortcutOverridesMap,
  type ThemePaletteSettings,
  type ToolPermissionsConfig,
  type VoiceModeSettings,
} from '@multigravity/shared';
import { queryOne } from './sqlite.js';

function sanitizeStringArray(input: unknown): string[] {
  return Array.isArray(input) ? input.filter((x): x is string => typeof x === 'string') : [];
}

function sanitizePalette(raw: unknown, fallback: ThemePaletteSettings): ThemePaletteSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    preset:
      typeof obj['preset'] === 'string' && obj['preset'].trim()
        ? obj['preset'].trim()
        : fallback.preset,
    background: normalizeHexColor(obj['background'], fallback.background),
    foreground: normalizeHexColor(obj['foreground'], fallback.foreground),
    accent: normalizeHexColor(obj['accent'], fallback.accent),
  };
}

function sanitizeToolPermissions(raw: unknown): ToolPermissionsConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    fileRead:
      typeof obj['fileRead'] === 'boolean' ? obj['fileRead'] : DEFAULT_TOOL_PERMISSIONS.fileRead,
    fileWrite:
      typeof obj['fileWrite'] === 'boolean' ? obj['fileWrite'] : DEFAULT_TOOL_PERMISSIONS.fileWrite,
    terminal:
      typeof obj['terminal'] === 'boolean' ? obj['terminal'] : DEFAULT_TOOL_PERMISSIONS.terminal,
    mcpTools:
      typeof obj['mcpTools'] === 'boolean' ? obj['mcpTools'] : DEFAULT_TOOL_PERMISSIONS.mcpTools,
    browserControl:
      typeof obj['browserControl'] === 'boolean'
        ? obj['browserControl']
        : DEFAULT_TOOL_PERMISSIONS.browserControl,
  };
}

function sanitizeNetworkRules(raw: unknown): NetworkAccessRulesConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mode =
    obj['mode'] === 'allowlist' || obj['mode'] === 'denylist' || obj['mode'] === 'allow_all'
      ? obj['mode']
      : DEFAULT_NETWORK_ACCESS_RULES.mode;
  return {
    mode,
    allowedDomains: sanitizeStringArray(obj['allowedDomains']),
    deniedDomains: sanitizeStringArray(obj['deniedDomains']),
  };
}

function sanitizeVoiceMode(raw: unknown): VoiceModeSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    voice:
      typeof obj['voice'] === 'string' && obj['voice'].trim()
        ? obj['voice'].trim()
        : DEFAULT_VOICE_SETTINGS.voice,
    microphoneId:
      typeof obj['microphoneId'] === 'string' && obj['microphoneId'].trim()
        ? obj['microphoneId'].trim()
        : DEFAULT_VOICE_SETTINGS.microphoneId,
    volume: clampVolumePercent(obj['volume'], DEFAULT_VOICE_SETTINGS.volume),
  };
}

function sanitizeAppearance(raw: unknown): AppearanceSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const fontSizeRaw = obj['fontSize'];
  const fontSize =
    typeof fontSizeRaw === 'number' &&
    Number.isFinite(fontSizeRaw) &&
    fontSizeRaw >= 11 &&
    fontSizeRaw <= 20
      ? Math.round(fontSizeRaw)
      : DEFAULT_APPEARANCE_SETTINGS.fontSize;
  return {
    conversationSteps: isConversationStepDetail(obj['conversationSteps'])
      ? obj['conversationSteps']
      : DEFAULT_APPEARANCE_SETTINGS.conversationSteps,
    theme: isAppearanceThemeMode(obj['theme']) ? obj['theme'] : DEFAULT_APPEARANCE_SETTINGS.theme,
    contrast: isAppearanceContrastMode(obj['contrast'])
      ? obj['contrast']
      : DEFAULT_APPEARANCE_SETTINGS.contrast,
    font:
      typeof obj['font'] === 'string' && obj['font'].trim()
        ? obj['font'].trim()
        : DEFAULT_APPEARANCE_SETTINGS.font,
    fontSize,
    seasonalTouches:
      typeof obj['seasonalTouches'] === 'boolean'
        ? obj['seasonalTouches']
        : DEFAULT_APPEARANCE_SETTINGS.seasonalTouches,
    lightTheme: sanitizePalette(obj['lightTheme'], DEFAULT_APPEARANCE_SETTINGS.lightTheme),
    darkTheme: sanitizePalette(obj['darkTheme'], DEFAULT_APPEARANCE_SETTINGS.darkTheme),
  };
}

function sanitizeBrowser(raw: unknown): BrowserSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    defaultBrowser: obj['defaultBrowser'] === 'builtin' ? 'builtin' : 'system',
    confirmExternalLinks:
      typeof obj['confirmExternalLinks'] === 'boolean'
        ? obj['confirmExternalLinks']
        : DEFAULT_BROWSER_SETTINGS.confirmExternalLinks,
    restoreFocusOnOAuth:
      typeof obj['restoreFocusOnOAuth'] === 'boolean'
        ? obj['restoreFocusOnOAuth']
        : DEFAULT_BROWSER_SETTINGS.restoreFocusOnOAuth,
  };
}

function sanitizeShortcuts(raw: unknown): ShortcutOverridesMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: ShortcutOverridesMap = {};
  for (const [key, val] of Object.entries(raw)) {
    if (Array.isArray(val)) {
      result[key] = val.filter((item): item is string => typeof item === 'string');
    }
  }
  return result;
}

export function normalizeAppSettings(parsed: Partial<AppSettings>): AppSettings {
  return {
    keepAwake: Boolean(parsed.keepAwake),
    keepInMenuBar:
      typeof parsed.keepInMenuBar === 'boolean'
        ? parsed.keepInMenuBar
        : DEFAULT_APP_SETTINGS.keepInMenuBar,
    customAgyPath: typeof parsed.customAgyPath === 'string' ? parsed.customAgyPath : null,
    trustedFolders: sanitizeStringArray(parsed.trustedFolders),
    remoteRelayUrl: typeof parsed.remoteRelayUrl === 'string' ? parsed.remoteRelayUrl : null,
    remoteDirectHost: typeof parsed.remoteDirectHost === 'string' ? parsed.remoteDirectHost : null,
    remoteControlEnabled:
      typeof parsed.remoteControlEnabled === 'boolean'
        ? parsed.remoteControlEnabled
        : Boolean(parsed.remoteRelayUrl || parsed.remoteDirectHost),
    deviceName: typeof parsed.deviceName === 'string' ? parsed.deviceName : null,
    permissionMode:
      typeof parsed.permissionMode === 'string' && isLocalPermissionMode(parsed.permissionMode)
        ? parsed.permissionMode
        : 'default',
    interfaceLayout: isInterfaceLayout(parsed.interfaceLayout)
      ? parsed.interfaceLayout
      : DEFAULT_APP_SETTINGS.interfaceLayout,
    toolPermissions: sanitizeToolPermissions(parsed.toolPermissions),
    networkRules: sanitizeNetworkRules(parsed.networkRules),
    queuedMessageBehavior: isQueuedMessageBehavior(parsed.queuedMessageBehavior)
      ? parsed.queuedMessageBehavior
      : DEFAULT_APP_SETTINGS.queuedMessageBehavior,
    sendMessageKey: isSendMessageKey(parsed.sendMessageKey)
      ? parsed.sendMessageKey
      : DEFAULT_APP_SETTINGS.sendMessageKey,
    voiceMode: sanitizeVoiceMode(parsed.voiceMode),
    appearance: sanitizeAppearance(parsed.appearance),
    notificationsEnabled:
      typeof parsed.notificationsEnabled === 'boolean'
        ? parsed.notificationsEnabled
        : DEFAULT_APP_SETTINGS.notificationsEnabled,
    notificationSoundEnabled:
      typeof parsed.notificationSoundEnabled === 'boolean'
        ? parsed.notificationSoundEnabled
        : DEFAULT_APP_SETTINGS.notificationSoundEnabled,
    notificationVolume: clampVolumePercent(
      parsed.notificationVolume,
      DEFAULT_APP_SETTINGS.notificationVolume
    ),
    browser: sanitizeBrowser(parsed.browser),
    shortcuts: sanitizeShortcuts(parsed.shortcuts),
  };
}

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  getSettings(): AppSettings {
    const row = queryOne<{ value_json: string }>(
      this.db,
      'SELECT value_json FROM app_settings WHERE key = ?',
      'app'
    );
    if (!row) return normalizeAppSettings(DEFAULT_APP_SETTINGS);
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return normalizeAppSettings(parsed);
    } catch {
      return normalizeAppSettings(DEFAULT_APP_SETTINGS);
    }
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const cur = this.getSettings();
    const merged: Partial<AppSettings> = {
      ...cur,
      ...patch,
      toolPermissions: patch.toolPermissions
        ? { ...(cur.toolPermissions ?? DEFAULT_TOOL_PERMISSIONS), ...patch.toolPermissions }
        : cur.toolPermissions,
      networkRules: patch.networkRules
        ? { ...(cur.networkRules ?? DEFAULT_NETWORK_ACCESS_RULES), ...patch.networkRules }
        : cur.networkRules,
      voiceMode: patch.voiceMode
        ? { ...(cur.voiceMode ?? DEFAULT_VOICE_SETTINGS), ...patch.voiceMode }
        : cur.voiceMode,
      appearance: patch.appearance
        ? {
            ...(cur.appearance ?? DEFAULT_APPEARANCE_SETTINGS),
            ...patch.appearance,
            lightTheme: patch.appearance.lightTheme
              ? {
                  ...(cur.appearance?.lightTheme ?? DEFAULT_APPEARANCE_SETTINGS.lightTheme),
                  ...patch.appearance.lightTheme,
                }
              : (cur.appearance?.lightTheme ?? DEFAULT_APPEARANCE_SETTINGS.lightTheme),
            darkTheme: patch.appearance.darkTheme
              ? {
                  ...(cur.appearance?.darkTheme ?? DEFAULT_APPEARANCE_SETTINGS.darkTheme),
                  ...patch.appearance.darkTheme,
                }
              : (cur.appearance?.darkTheme ?? DEFAULT_APPEARANCE_SETTINGS.darkTheme),
          }
        : cur.appearance,
      browser: patch.browser
        ? { ...(cur.browser ?? DEFAULT_BROWSER_SETTINGS), ...patch.browser }
        : cur.browser,
      shortcuts: patch.shortcuts ? patch.shortcuts : cur.shortcuts,
    };
    const next = normalizeAppSettings(merged);
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value_json, updated_at)
         VALUES ('app', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(next), now);
    return next;
  }
}
