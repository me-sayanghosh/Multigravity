import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { DiagnosticBundlePayload, EngineHealthStatus } from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { RedactedLogger } from './logger.js';

function countRows(db: DatabaseSync, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) as cnt FROM ${table}`).get() as { cnt: number };
  return row.cnt;
}

/**
 * Builds a privacy-safe diagnostic payload containing version metadata,
 * table counts, and scrubbed log lines with zero credentials or user code.
 */
export function buildDiagnosticBundle(params: {
  appVersion: string;
  engineHealth: EngineHealthStatus;
  db: DatabaseSync;
  logger: RedactedLogger;
}): DiagnosticBundlePayload {
  const { appVersion, engineHealth, db, logger } = params;
  const recentLogs = logger.readRecentLines(200).map((line) => redactSecrets(line));

  return {
    generatedAt: new Date().toISOString(),
    appVersion,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.versions.node,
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
