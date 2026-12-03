import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_APP_SETTINGS,
  isLocalPermissionMode,
  type AppSettings,
} from '@multigravity/shared';
import { queryOne } from './sqlite.js';

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  getSettings(): AppSettings {
    const row = queryOne<{ value_json: string }>(
      this.db,
      'SELECT value_json FROM app_settings WHERE key = ?',
      'app'
    );
    if (!row) return { ...DEFAULT_APP_SETTINGS };
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return {
        keepAwake: Boolean(parsed.keepAwake),
        customAgyPath: typeof parsed.customAgyPath === 'string' ? parsed.customAgyPath : null,
        trustedFolders: Array.isArray(parsed.trustedFolders)
          ? parsed.trustedFolders.filter((x): x is string => typeof x === 'string')
          : [],
        remoteRelayUrl: typeof parsed.remoteRelayUrl === 'string' ? parsed.remoteRelayUrl : null,
        remoteDirectHost:
          typeof parsed.remoteDirectHost === 'string' ? parsed.remoteDirectHost : null,
        permissionMode:
          typeof parsed.permissionMode === 'string' && isLocalPermissionMode(parsed.permissionMode)
            ? parsed.permissionMode
            : 'default',
      };
    } catch {
      return { ...DEFAULT_APP_SETTINGS };
    }
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next: AppSettings = {
      ...this.getSettings(),
      ...patch,
    };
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
