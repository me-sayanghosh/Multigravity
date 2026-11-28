import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openSqliteDatabase, type Migration } from './sqlite.js';

describe('SQLite bootstrap and migration runner', () => {
  it('enables WAL mode on disk, foreign keys, and applies migrations idempotently', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-sqlite-'));
    const dbPath = path.join(tmpDir, 'multigravity.sqlite');

    const migrations: Migration[] = [
      {
        version: 1,
        name: 'create_items',
        sql: 'CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT NOT NULL);',
      },
      {
        version: 2,
        name: 'create_children',
        sql: 'CREATE TABLE children (id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE);',
      },
    ];

    try {
      const conn = openSqliteDatabase(dbPath);
      const journal = conn.db.prepare('PRAGMA journal_mode;').get() as { journal_mode: string };
      const fk = conn.db.prepare('PRAGMA foreign_keys;').get() as { foreign_keys: number };

      expect(journal.journal_mode.toLowerCase()).toBe('wal');
      expect(fk.foreign_keys).toBe(1);

      expect(conn.runMigrations(migrations)).toEqual([1, 2]);
      expect(conn.runMigrations(migrations)).toEqual([]);

      // Verify FK constraint enforcement
      expect(() => {
        conn.db.prepare('INSERT INTO children (id, item_id) VALUES (?, ?)').run('c1', 'missing');
      }).toThrow();

      conn.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rolls back failed migration cleanly', () => {
    const conn = openSqliteDatabase(':memory:');
    try {
      expect(() =>
        conn.runMigrations([
          {
            version: 1,
            name: 'broken',
            sql: 'CREATE TABLE t (id TEXT PRIMARY KEY); INVALID SQL STATEMENT;',
          },
        ])
      ).toThrow();

      const applied = conn.db.prepare('SELECT version FROM schema_migrations').all();
      expect(applied).toEqual([]);
    } finally {
      conn.close();
    }
  });
});
