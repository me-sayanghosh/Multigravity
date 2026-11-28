import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  DiagnosticBundlePayload,
  EngineHealthStatus,
  LinuxDiagnosticsInfo,
} from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { RedactedLogger } from './logger.js';

function defaultBinaryExists(binaryName: string, env: NodeJS.ProcessEnv): boolean {
  const pathDirs = (env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const candidate = path.join(dir, binaryName);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return true;
    } catch {
      // keep scanning PATH entries
    }
  }
  return false;
}

/**
 * Inspects Linux D-Bus and Secret Service availability required by Electron safeStorage
 * and isolated profile keyring credentials on headless or tiling-WM Linux desktops.
 */
export function inspectLinuxSecretAndDbusEnvironment(options?: {
  platform?: string;
  env?: NodeJS.ProcessEnv;
  whichBinary?: (binaryName: string) => boolean;
}): LinuxDiagnosticsInfo {
  const platform = options?.platform ?? process.platform;
  const env = options?.env ?? process.env;
  const whichBinary = options?.whichBinary ?? ((bin: string) => defaultBinaryExists(bin, env));

  if (platform !== 'linux') {
    return {
      checkedOnPlatform: platform,
      applicable: false,
      dbusSessionAvailable: true,
      secretServiceAvailable: true,
      keyringProvider: 'none',
      warnings: [],
    };
  }

  const dbusSessionAvailable = Boolean(env.DBUS_SESSION_BUS_ADDRESS?.trim());
  const hasGnomeKeyring = whichBinary('gnome-keyring-daemon');
  const hasKwallet = whichBinary('kwalletd6') || whichBinary('kwalletd5');
  const hasSecretTool = whichBinary('secret-tool');

  const keyringProvider: LinuxDiagnosticsInfo['keyringProvider'] = hasGnomeKeyring
    ? 'gnome-keyring'
    : hasKwallet
      ? 'kwallet'
      : hasSecretTool
        ? 'secret-tool'
        : 'none';

  const secretServiceAvailable = dbusSessionAvailable && keyringProvider !== 'none';
  const warnings: string[] = [];

  if (!dbusSessionAvailable) {
    warnings.push(
      'DBUS_SESSION_BUS_ADDRESS is unset; launch desktop session under D-Bus (dbus-run-session) for Secret Service keyring persistence.'
    );
  }
  if (keyringProvider === 'none') {
    warnings.push(
      'No Linux Secret Service provider detected (gnome-keyring-daemon, kwalletd6/kwalletd5, or secret-tool missing).'
    );
  }

  return {
    checkedOnPlatform: platform,
    applicable: true,
    dbusSessionAvailable,
    secretServiceAvailable,
    keyringProvider,
    warnings,
  };
}

function countRows(db: DatabaseSync, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) as cnt FROM ${table}`).get() as { cnt: number };
  return row.cnt;
}

/**
 * Builds a privacy-safe diagnostic payload containing version metadata,
 * table counts, Linux D-Bus/keyring status, and scrubbed log lines with zero secrets or user code.
 */
export function buildDiagnosticBundle(params: {
  appVersion: string;
  engineHealth: EngineHealthStatus;
  db: DatabaseSync;
  logger: RedactedLogger;
}): DiagnosticBundlePayload {
  const { appVersion, engineHealth, db, logger } = params;
  const recentLogs = logger.readRecentLines(200).map((line) => redactSecrets(line));
  const linuxEnvironment = inspectLinuxSecretAndDbusEnvironment();

  return {
    generatedAt: new Date().toISOString(),
    appVersion,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.versions.node,
    linuxEnvironment,
    engineHealth: {
      installed: engineHealth.installed,
      binaryDetected: Boolean(engineHealth.binaryPath),
      version: engineHealth.version,
      pinnedVersion: engineHealth.pinnedVersion,
      supportedRange: engineHealth.supportedRange,
      compatible: engineHealth.compatible,
      errorMessage: engineHealth.errorMessage
        ? redactSecrets(engineHealth.errorMessage)
        : undefined,
    },
    dbStats: {
      accounts: countRows(db, 'accounts'),
      tasks: countRows(db, 'tasks'),
      workspaceRoots: countRows(db, 'workspace_roots'),
      messages: countRows(db, 'messages'),
      changeSets: countRows(db, 'change_sets'),
      usageRecords: countRows(db, 'usage_records'),
      pairedDevices: countRows(db, 'paired_devices'),
    },
    recentLogs,
  };
}

export function writeDiagnosticBundleFile(
  filePath: string,
  bundle: DiagnosticBundlePayload
): string {
  const payload = redactSecrets(JSON.stringify(bundle, null, 2));
  fs.writeFileSync(filePath, payload, { encoding: 'utf8', mode: 0o600 });
  return filePath;
}
