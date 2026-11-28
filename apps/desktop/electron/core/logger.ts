import fs from 'node:fs';
import path from 'node:path';
import { redactSecrets, redactUnknown } from '../engine/profile-manager.js';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  ts: string;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: unknown;
}

export interface RedactedLoggerOptions {
  maxBytes?: number;
  maxFiles?: number;
}

/**
 * Rotating file logger that enforces central secret redaction before writing to disk.
 */
export class RedactedLogger {
  readonly logsDir: string;
  readonly logFilePath: string;
  private readonly maxBytes: number;
  private readonly maxFiles: number;

  constructor(dataDir: string, options: RedactedLoggerOptions = {}) {
    this.logsDir = path.resolve(dataDir, 'logs');
    fs.mkdirSync(this.logsDir, { recursive: true, mode: 0o700 });
    this.logFilePath = path.join(this.logsDir, 'multigravity.log');
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    this.maxFiles = options.maxFiles ?? 3;
  }

  info(scope: string, message: string, meta?: unknown): void {
    this.write('info', scope, message, meta);
  }

  warn(scope: string, message: string, meta?: unknown): void {
    this.write('warn', scope, message, meta);
  }

  error(scope: string, message: string, meta?: unknown): void {
    this.write('error', scope, message, meta);
  }

  write(level: LogLevel, scope: string, message: string, meta?: unknown): void {
    const entry: LogEntry = {
      ts: new Date().toISOString(),
      level,
      scope: redactSecrets(scope),
      message: redactSecrets(message),
    };
    if (meta !== undefined) {
      entry.meta = redactUnknown(meta);
    }

    const line = `${redactSecrets(JSON.stringify(entry))}\n`;
    this.rotateIfNeeded(Buffer.byteLength(line, 'utf8'));
    fs.appendFileSync(this.logFilePath, line, { encoding: 'utf8', mode: 0o600 });
  }

  readRecentLines(limit = 200): string[] {
    if (!fs.existsSync(this.logFilePath)) return [];
    const raw = fs.readFileSync(this.logFilePath, 'utf8');
    const lines = raw.split('\n').filter((line) => line.length > 0);
    return lines.slice(-limit);
  }

  private rotateIfNeeded(incomingBytes: number): void {
    if (!fs.existsSync(this.logFilePath)) return;
    const size = fs.statSync(this.logFilePath).size;
    if (size + incomingBytes <= this.maxBytes) return;

    for (let i = this.maxFiles; i >= 1; i--) {
      const src = i === 1 ? this.logFilePath : `${this.logFilePath}.${i - 1}`;
      const dst = `${this.logFilePath}.${i}`;
      if (fs.existsSync(src)) {
        if (i === this.maxFiles && fs.existsSync(dst)) {
          fs.unlinkSync(dst);
        }
        fs.renameSync(src, dst);
      }
    }
  }
}
