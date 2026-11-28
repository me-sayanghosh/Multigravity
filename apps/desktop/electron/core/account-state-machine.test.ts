import { describe, expect, it } from 'vitest';
import type { AppEvent } from '@multigravity/shared';
import { ALL_MIGRATIONS } from '../db/migrations.js';
import { AccountRepository, MessageRepository, TaskRepository } from '../db/repositories.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { AccountStateMachine } from './account-state-machine.js';
import { AppEventBus } from './event-bus.js';

describe('AccountStateMachine and AppEventBus', () => {
  function setup() {
    const conn = openSqliteDatabase(':memory:');
    conn.runMigrations(ALL_MIGRATIONS);
    const accounts = new AccountRepository(conn.db);
    const tasks = new TaskRepository(conn.db);
    const messages = new MessageRepository(conn.db);
    const bus = new AppEventBus();
    const events: AppEvent[] = [];
    bus.subscribe((e) => events.push(e));

    const acc = accounts.create({
      id: 'acc-1',
      label: 'Primary',
      profileFolder: '/tmp/acc-1',
    });
    const task = tasks.create({
      id: 'task-1',
      accountId: acc.id,
      title: 'Verify state machine',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });

    const sm = new AccountStateMachine(accounts, tasks, messages, bus);
    return { conn, accounts, tasks, messages, sm, events, acc, task };
  }

  it('transitions idle -> running -> waiting_approval -> running -> done with streaming', () => {
    const { conn, accounts, tasks, messages, sm, events, acc, task } = setup();

    sm.handleUserPrompt(acc.id, task.id, 'Run tests');
    expect(accounts.getById(acc.id)?.status).toBe('running');

    sm.handleEngineEvent(acc.id, task.id, {
      type: 'permission_request',
      request: {
        id: 'apr-1',
        title: 'npm test',
        kind: 'execute',
        riskLevel: 'medium',
        commandOrPath: 'npm test',
        createdAt: 100,
      },
    });
    expect(accounts.getById(acc.id)?.status).toBe('waiting_approval');
    expect(events.some((e) => e.type === 'approval:requested')).toBe(true);

    sm.handleApprovalDecision(acc.id, task.id, 'apr-1', true);
    expect(accounts.getById(acc.id)?.status).toBe('running');

    sm.handleEngineEvent(acc.id, task.id, { type: 'text_delta', delta: 'All ' });
    sm.handleEngineEvent(acc.id, task.id, { type: 'text_delta', delta: 'passed!' });
    sm.handleEngineEvent(acc.id, task.id, { type: 'turn_done', stopReason: 'end_turn' });

    expect(accounts.getById(acc.id)?.status).toBe('done');
    expect(tasks.getById(task.id)?.state).toBe('done');
    const saved = messages.listByTask(task.id);
    expect(saved.map((m) => m.content)).toEqual(['Run tests', 'All passed!']);
    conn.close();
  });

  it('handles quota_hit and unexpected exit cleanly while redacting secrets', () => {
    const { conn, accounts, tasks, sm, events, acc, task } = setup();

    sm.handleEngineEvent(acc.id, task.id, {
      type: 'quota_hit',
      message: 'Quota exhausted Bearer secret123',
    });
    expect(accounts.getById(acc.id)?.status).toBe('quota_hit');
    expect(tasks.getById(task.id)?.state).toBe('quota_hit');

    const errEv = events.find((e) => e.type === 'engine:error');
    expect(errEv && errEv.type === 'engine:error' ? errEv.message : '').not.toContain('secret123');

    // Simulate crash on a running task
    const task2 = tasks.create({
      id: 'task-2',
      accountId: acc.id,
      title: 'Crash test',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
    });
    sm.handleUserPrompt(acc.id, task2.id, 'Do work');
    sm.handleEngineEvent(acc.id, task2.id, { type: 'exit', code: 1, signal: null });
    expect(accounts.getById(acc.id)?.status).toBe('error');
    expect(tasks.getById(task2.id)?.state).toBe('error');
    conn.close();
  });
});
