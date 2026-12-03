import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export interface SqliteConnection {
  db: DatabaseSync;
  dbPath: string;
  runMigrations(migrations: readonly Migration[]): number[];
  transaction<T>(fn: () => T): T;
  close(): void;
}

export function openSqliteDatabase(dbPath: string): SqliteConnection {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const transaction = <T>(fn: () => T): T => runInTransaction(db, fn);

  const runMigrations = (migrations: readonly Migration[]): number[] => {
    const sorted = [...migrations].sort((a, b) => a.version - b.version);
    const appliedStmt = db.prepare('SELECT version FROM schema_migrations');
    const appliedRows = appliedStmt.all() as Array<{ version: number }>;
    const appliedSet = new Set(appliedRows.map((row) => row.version));

    const insertStmt = db.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
    );

    const newlyApplied: number[] = [];
    for (const migration of sorted) {
      if (appliedSet.has(migration.version)) continue;
      transaction(() => {
        db.exec(migration.sql);
        insertStmt.run(migration.version, migration.name, Date.now());
      });
      newlyApplied.push(migration.version);
    }
    return newlyApplied;
  };

  return {
    db,
    dbPath,
    runMigrations,
    transaction,
    close: () => db.close(),
  };
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

export function queryAll<T>(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

export function queryOne<T>(
  db: DatabaseSync,
  sql: string,
  ...params: SQLInputValue[]
): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}
