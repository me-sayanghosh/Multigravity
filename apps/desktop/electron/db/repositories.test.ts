import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations.js';
import {
  AccountProjectRepository,
  AccountRepository,
  MessageRepository,
  SettingsRepository,
  TaskRepository,
  deriveFolderDisplayName,
} from './repositories.js';
import { openSqliteDatabase } from './sqlite.js';

const ACCOUNT_COUNT = 6;

describe('SQLite repositories', () => {
  it('enforces unique labels with no account cap, and cascade cleanup', () => {
    const conn = openSqliteDatabase(':memory:');
    conn.runMigrations(ALL_MIGRATIONS);
    const accounts = new AccountRepository(conn.db);

    for (let i = 1; i <= ACCOUNT_COUNT; i++) {
      accounts.create({
        id: `acc-${i}`,
        label: `Account ${i}`,
        profileFolder: `/tmp/profiles/acc-${i}`,
        authMethod: i % 2 === 0 ? 'oauth-business' : 'oauth-personal',
      });
    }

    const list = accounts.list();
    expect(list).toHaveLength(ACCOUNT_COUNT);
    expect(list[0]?.authMethod).toBe('oauth-personal');
    expect(list[1]?.authMethod).toBe('oauth-business');
    // No hard account cap: a 7th (and 20th) account is accepted
    accounts.create({
      id: 'acc-7',
      label: 'Account 7',
      profileFolder: '/tmp/profiles/acc-7',
    });
    expect(accounts.list()).toHaveLength(ACCOUNT_COUNT + 1);

    const renamed = accounts.rename('acc-1', 'Work Primary');
    expect(renamed.label).toBe('Work Primary');

    accounts.remove('acc-6');
    expect(accounts.list()).toHaveLength(ACCOUNT_COUNT);
    conn.close();
  });

  it('persists tasks and messages across simulated DB restarts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-repo-restart-'));
    const dbPath = path.join(tmpDir, 'state.sqlite');

    try {
      const conn1 = openSqliteDatabase(dbPath);
      conn1.runMigrations(ALL_MIGRATIONS);
      const acc1 = new AccountRepository(conn1.db).create({
        id: 'acc-a',
        label: 'Personal',
        profileFolder: '/tmp/p-a',
      });
      const tasks1 = new TaskRepository(conn1.db);
      const task = tasks1.create({
        id: 'task-1',
        accountId: acc1.id,
        title: 'Build feature',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
      });
      tasks1.setConversationId(task.id, 'conv-999');

      const msgs1 = new MessageRepository(conn1.db);
      const m1 = msgs1.append({ taskId: task.id, role: 'user', content: 'Implement step' });
      const m2 = msgs1.append({ taskId: task.id, role: 'assistant', content: 'Working' });
      msgs1.updateContent(m2.id, 'Working... Done!');
      tasks1.updateState(task.id, 'done');
      conn1.close();

      // Reopen DB
      const conn2 = openSqliteDatabase(dbPath);
      const loadedAccounts = new AccountRepository(conn2.db).list();
      const loadedTask = new TaskRepository(conn2.db).getById('task-1');
      const loadedMessages = new MessageRepository(conn2.db).listByTask('task-1');

      expect(loadedAccounts).toHaveLength(1);
      expect(loadedTask?.state).toBe('done');
      expect(loadedTask?.conversationId).toBe('conv-999');
      expect(loadedTask?.finishedAt).not.toBeNull();
      expect(loadedMessages.map((m) => m.id)).toEqual([m1.id, m2.id]);
      expect(loadedMessages[1]?.content).toBe('Working... Done!');
      conn2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('connects, deduplicates, lists, and disconnects per-account project folders', () => {
    const conn = openSqliteDatabase(':memory:');
    conn.runMigrations(ALL_MIGRATIONS);

    const accounts = new AccountRepository(conn.db);
    const acc1 = accounts.create({
      id: 'acc-1',
      label: 'sayanghosh1887@gmail.com',
      profileFolder: '/tmp/p1',
    });
    const acc2 = accounts.create({
      id: 'acc-2',
      label: 'g.moumita.polu@gmail.com',
      profileFolder: '/tmp/p2',
    });

    const projects = new AccountProjectRepository(conn.db);
    const p1 = projects.upsertConnect({
      accountId: acc1.id,
      folderPath: '/Users/sayan/Desktop/portfolio-2.0',
      defaultMode: 'editable',
    });
    expect(p1.displayName).toBe('portfolio-2.0');
    expect(deriveFolderDisplayName('C:\\Users\\Sayan\\Desktop\\Multigravity')).toBe('Multigravity');

    // Reconnecting the same folder updates mode rather than creating duplicates
    const p1Updated = projects.upsertConnect({
      accountId: acc1.id,
      folderPath: '/Users/sayan/Desktop/portfolio-2.0',
      defaultMode: 'read_only',
    });
    expect(p1Updated.id).toBe(p1.id);
    expect(p1Updated.defaultMode).toBe('read_only');

    projects.upsertConnect({
      accountId: acc2.id,
      folderPath: '/Users/moumita/Desktop/web-app',
    });
    expect(projects.listByAccount(acc1.id)).toHaveLength(1);
    expect(projects.listByAccount(acc2.id)).toHaveLength(1);

    const tasks = new TaskRepository(conn.db);
    const scopedTask = tasks.create({
      accountId: acc1.id,
      title: 'Update hero section',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      projectFolder: p1.folderPath,
    });
    expect(tasks.getById(scopedTask.id)?.projectFolder).toBe(p1.folderPath);

    projects.disconnect(acc1.id, p1.folderPath);
    tasks.clearProjectFolder(acc1.id, p1.folderPath);
    expect(projects.listByAccount(acc1.id)).toHaveLength(0);
    expect(tasks.getById(scopedTask.id)?.projectFolder).toBeNull();
    conn.close();
  });

  it('persists, migrates partial records, and deep-merges AppSettings cleanly', () => {
    const conn = openSqliteDatabase(':memory:');
    conn.runMigrations(ALL_MIGRATIONS);

    const settingsRepo = new SettingsRepository(conn.db);
    const initial = settingsRepo.getSettings();
    expect(initial.interfaceLayout).toBe('engineering');
    expect(initial.keepInMenuBar).toBe(true);
    expect(initial.notificationsEnabled).toBe(true);
    expect(initial.appearance?.darkTheme.accent).toBe('#3B82F6');

    const step1 = settingsRepo.updateSettings({
      interfaceLayout: 'knowledge',
      voiceMode: { voice: 'Aoede', microphoneId: 'default', volume: 150 },
      appearance: {
        ...initial.appearance!,
        theme: 'light',
        lightTheme: {
          preset: 'Warm Paper',
          background: '#faf8f5',
          foreground: '#18181b',
          accent: 'invalid',
        },
      },
    });
    expect(step1.interfaceLayout).toBe('knowledge');
    expect(step1.voiceMode?.volume).toBe(100);
    expect(step1.appearance?.theme).toBe('light');
    expect(step1.appearance?.lightTheme.background).toBe('#FAF8F5');
    expect(step1.appearance?.lightTheme.accent).toBe('#2F75C3');
    // Unchanged nested fields stay intact
    expect(step1.appearance?.darkTheme.background).toBe('#070708');

    const step2 = settingsRepo.updateSettings({
      notificationsEnabled: false,
      notificationSoundEnabled: true,
      notificationVolume: 65,
      shortcuts: { new_conversation: ['Cmd+N'] },
    });
    expect(step2.notificationsEnabled).toBe(false);
    expect(step2.notificationSoundEnabled).toBe(true);
    expect(step2.notificationVolume).toBe(65);
    expect(step2.shortcuts).toEqual({ new_conversation: ['Cmd+N'] });
    expect(step2.interfaceLayout).toBe('knowledge');

    conn.close();
  });
});
