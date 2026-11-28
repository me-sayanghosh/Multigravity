import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from '../db/migrations.js';
import { MessageRepository, AccountRepository, TaskRepository } from '../db/repositories.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { RedactedLogger } from './logger.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Central log & SQLite redaction middleware (Step 058)', () => {
  it('masks OAuth tokens, API keys, and auth URLs in rotating log files', () => {
    const dataDir = makeTempDir('mg-logger-');
    const logger = new RedactedLogger(dataDir, { maxBytes: 350, maxFiles: 2 });

    logger.error(
      'auth',
      'Failed login with Authorization: Bearer ya29.secretTokenValue_12345 and https://antigravity.google/oauth-callback?code=4/0AUn6Hd9ka7F6OAufukC531&state=StateXYZ',
      {
        apiKey: 'AIzaSyD-secretApiKey12345678901234',
        rawJson: '{"refresh_token":"1//0gSecretRefreshToken","email":"user@example.com"}',
      }
    );
    logger.info('engine', 'GEMINI_API_KEY=AIzaSyAnotherSecret1234567890123');
    logger.info('engine', 'Normal diagnostic line without secrets.');

    const allFiles = fs.readdirSync(logger.logsDir).map((f) => path.join(logger.logsDir, f));
    expect(allFiles.length).toBeGreaterThanOrEqual(2);
    const combined = allFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

    expect(combined).not.toContain('ya29.secretTokenValue_12345');
    expect(combined).not.toContain('4/0AUn6Hd9ka7F6OAufukC531');
    expect(combined).not.toContain('StateXYZ');
    expect(combined).not.toContain('AIzaSyD-secretApiKey12345678901234');
    expect(combined).not.toContain('1//0gSecretRefreshToken');
    expect(combined).not.toContain('AIzaSyAnotherSecret1234567890123');
    expect(combined).toContain('[REDACTED]');
    expect(combined).toContain('user@example.com');
  });

  it('scrubs secrets before persisting messages or metadata into SQLite', () => {
    const dataDir = makeTempDir('mg-db-redact-');
    const conn = openSqliteDatabase(path.join(dataDir, 'test.sqlite'));
    conn.runMigrations(ALL_MIGRATIONS);

    const accounts = new AccountRepository(conn.db);
    const tasks = new TaskRepository(conn.db);
    const messages = new MessageRepository(conn.db);

    const acc = accounts.create({ label: 'Work', profileFolder: path.join(dataDir, 'p1') });
    const task = tasks.create({
      accountId: acc.id,
      title: 'Test',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });

    const msg = messages.append({
      taskId: task.id,
      role: 'system',
      content: 'Auth header Bearer my-secret-jwt-token and key AIzaSySecretKey123456789012345',
      metadata: {
        token: 'secret-token-value',
        redirect:
          'https://antigravity.google/oauth-callback?code=4/0ASecretCode12345678901234&state=s1',
      },
    });

    expect(msg.content).not.toContain('my-secret-jwt-token');
    expect(msg.content).not.toContain('AIzaSySecretKey123456789012345');
    expect(JSON.stringify(msg.metadata)).not.toContain('secret-token-value');
    expect(JSON.stringify(msg.metadata)).not.toContain('4/0ASecretCode12345678901234');

    const stored = messages.listByTask(task.id)[0]!;
    expect(stored.content).toContain('Bearer [REDACTED]');
    expect(JSON.stringify(stored.metadata)).not.toContain('secret-token-value');
    conn.close();
  });
});
