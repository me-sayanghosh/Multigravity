import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IpcMain } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { IPC_CHANNELS } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { registerAppIpcHandlers } from '../ipc-handlers.js';
import { AppCore } from './app-core.js';

describe('AppCore isolated sign-in and persistence', () => {
  it('adds account with isolated profile folder, caches models, and stores zero credentials in SQLite', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });

    try {
      const account = await core.addAccount('Work Pro');
      expect(fs.existsSync(account.profileFolder)).toBe(true);
      expect(account.status).toBe('idle');

      const models = await core.getAccountModels(account.id);
      expect(models.length).toBeGreaterThan(0);

      // Inspect raw DB columns for accounts to ensure no secrets/tokens exist
      const cols = core.conn.db.prepare('PRAGMA table_info(accounts)').all() as Array<{
        name: string;
      }>;
      const colNames = cols.map((c) => c.name);
      expect(colNames).not.toContain('token');
      expect(colNames).not.toContain('password');

      await core.removeAccount(account.id);
      expect(fs.existsSync(account.profileFolder)).toBe(false);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('auto-approves permission requests in turbo mode and pauses in default mode', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-perm-'));
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter });

    try {
      const account = await core.addAccount('Turbo Tester');
      const task = await core.createTask({
        accountId: account.id,
        title: 'Turbo permission task',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        permissionMode: 'turbo',
        folders: [],
      });
      expect(task.permissionMode).toBe('turbo');

      await core.sendPrompt(task.id, 'Run tests automatically');
      const msgs = core.messages.listByTask(task.id);
      expect(
        msgs.some(
          (m) => m.role === 'assistant' && m.content.includes('Echo: Run tests automatically')
        )
      ).toBe(true);
      expect(core.approvals.listPending()).toHaveLength(0);

      const updated = await core.updateTaskPermissionMode(task.id, 'request_review');
      expect(updated.permissionMode).toBe('request_review');
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('runs two tasks of one account in parallel without disturbing each other', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-par-'));
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter });

    try {
      const account = await core.addAccount('Parallel');
      const mk = (title: string) =>
        core.createTask({
          accountId: account.id,
          title,
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          folders: [],
        });
      const a = await mk('First');
      const b = await mk('Second');

      const first = core.sendPrompt(a.id, 'work A');
      await vi.waitFor(() => expect(core.approvals.listPending()).toHaveLength(1));
      const second = core.sendPrompt(b.id, 'work B');
      await vi.waitFor(() => expect(core.approvals.listPending()).toHaveLength(2));

      expect(core.supervisor.activeCount()).toBe(2);
      expect(core.tasks.getById(a.id)?.state).toBe('waiting_approval');
      expect(core.tasks.getById(b.id)?.state).toBe('waiting_approval');

      const [approvalA, approvalB] = core.approvals.listPending();
      await core.respondToApproval(approvalA!.id, true);
      await first;
      expect(core.tasks.getById(a.id)?.state).toBe('done');
      // Task B is still waiting, so the account badge must not claim it is done
      expect(core.tasks.getById(b.id)?.state).toBe('waiting_approval');
      expect(core.accounts.getById(account.id)?.status).toBe('waiting_approval');

      await core.stopTask(b.id);
      expect(core.tasks.getById(b.id)?.state).toBe('cancelled');
      expect(core.accounts.getById(account.id)?.status).toBe('idle');
      expect(core.approvals.get(approvalB!.id)).toBeNull();
      await second.catch(() => undefined);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('rejects signing in the same Google account twice', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-dup-'));
    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });
    try {
      const first = await core.addAccount('Primary');
      const second = await core.addAccount('Secondary');
      expect(second.id).not.toBe(first.id);

      // Force the next sign-in to resolve to the first account's identity
      const original = adapter.authenticateInteractive.bind(adapter);
      adapter.authenticateInteractive = async (folder, opts) => ({
        ...(await original(folder, opts)),
        email: (await adapter.getAccountProfile(first.profileFolder)).email,
      });
      await expect(core.addAccount('Again')).rejects.toThrow(/already added as "Primary"/);
      expect(core.accounts.list()).toHaveLength(2);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('records edited commands when approving risky actions', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-appcore-edit-'));
    const adapter = new MockEngineAdapter();
    adapter.requirePermissionOnPrompt = true;
    const core = new AppCore({ dataDir, adapter });

    try {
      const account = await core.addAccount('Ops');
      const task = await core.createTask({
        accountId: account.id,
        title: 'Approval edit flow',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [],
      });

      const approvalIdPromise = new Promise<string>((resolve) => {
        const unsub = core.bus.subscribe((event) => {
          if (event.type === 'approval:requested') {
            unsub();
            resolve(event.approval.id);
          }
        });
      });

      const promptPromise = core.sendPrompt(task.id, 'Run cleanup');
      const approvalId = await approvalIdPromise;
      await core.respondToApproval(approvalId, true, 'rm -rf ./dist-only');
      await promptPromise;

      const msgs = core.listMessages(task.id);
      expect(
        msgs.some(
          (m) =>
            m.role === 'approval' &&
            m.content.includes('Approved with edited command: rm -rf ./dist-only')
        )
      ).toBe(true);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('clears stale ChangeSet when modified editable worktree changes are reverted back to clean', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-clean-diff-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'data');
    fs.mkdirSync(repoDir, { recursive: true });
    const { simpleGit } = await import('simple-git');
    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Test User');
    await git.addConfig('user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'file.ts'), 'export const a = 1;\n');
    await git.add('file.ts');
    await git.commit('init');

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Clean diff check',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [{ folderPath: repoDir, mode: 'editable' }],
      });
      const cs1 = await core.writeTaskEditorFile(
        task.id,
        repoDir,
        'file.ts',
        'export const a = 2;\n'
      );
      expect(cs1?.files).toHaveLength(1);

      const cs2 = await core.writeTaskEditorFile(
        task.id,
        repoDir,
        'file.ts',
        'export const a = 1;\n'
      );
      expect(cs2?.files).toEqual([]);
      expect(cs2?.diff).toBe('');
    } finally {
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('keeps reviewTaskDiff idempotent on duplicate approval and rejects invalid IPC arguments', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ipc-diff-'));
    const repoDir = path.join(tmp, 'repo');
    const dataDir = path.join(tmp, 'data');
    fs.mkdirSync(repoDir, { recursive: true });
    const { simpleGit } = await import('simple-git');
    const git = simpleGit(repoDir);
    await git.init();
    await git.addConfig('user.name', 'Test User');
    await git.addConfig('user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'file.ts'), 'export const v = 1;\n');
    await git.add('file.ts');
    await git.commit('init');

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const acc = await core.addAccount('Work');
      const task = await core.createTask({
        accountId: acc.id,
        title: 'Idempotent approve',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        folders: [{ folderPath: repoDir, mode: 'editable' }],
      });

      const cs = await core.writeTaskEditorFile(
        task.id,
        repoDir,
        'file.ts',
        'export const v = 2;\n'
      );
      expect(cs).not.toBeNull();

      const first = await core.reviewTaskDiff(cs!.id, 'approved');
      expect(first.reviewState).toBe('approved');
      // Duplicate approval should not re-apply patch and fail with merge conflict
      const second = await core.reviewTaskDiff(cs!.id, 'approved');
      expect(second.reviewState).toBe('approved');

      // IPC handler preserves rejection contract and rejects malformed inputs
      const handlers = new Map<string, (...args: unknown[]) => unknown>();
      const fakeIpc = {
        handle(channel: string, listener: (...args: unknown[]) => unknown) {
          handlers.set(channel, listener);
        },
      } as unknown as IpcMain;
      const cleanup = registerAppIpcHandlers(fakeIpc, core, () => null);
      try {
        const stopHandler = handlers.get(IPC_CHANNELS.TASKS_STOP)!;
        await expect(stopHandler(null, '   ')).rejects.toThrow(/Invalid IPC argument/);
        const reviewHandler = handlers.get(IPC_CHANNELS.DIFF_REVIEW)!;
        await expect(reviewHandler(null, cs!.id, 'bogus')).rejects.toThrow(
          /Invalid diff review decision/
        );
      } finally {
        cleanup();
      }
    } finally {
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('persists connected account folders, scopes tasks, and clears projectFolder safely on disconnect', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-core-folders-'));
    const repoDir = path.join(tmp, 'portfolio-2.0');
    fs.mkdirSync(repoDir, { recursive: true });
    const events: string[] = [];
    const core = new AppCore({ dataDir: tmp, adapter: new MockEngineAdapter() });
    const unsub = core.bus.subscribe((ev) => events.push(ev.type));
    try {
      const account = await core.addAccount('sayanghosh1887@gmail.com');
      const connected = core.connectAccountFolder(account.id, repoDir, 'editable');
      expect(connected.displayName).toBe('portfolio-2.0');
      expect(events).toContain('account:project-added');

      const boot = await core.getBootState();
      expect(boot.accountProjects).toHaveLength(1);
      expect(boot.accountProjects?.[0]?.accountId).toBe(account.id);

      const task = await core.createTask({
        accountId: account.id,
        title: 'Inspect hero component',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        projectFolder: repoDir,
        folders: [{ folderPath: repoDir, mode: 'editable' }],
      });
      expect(task.projectFolder).toBe(repoDir);
      await core.sendPrompt(task.id, 'Hello repo');
      expect(core.listMessages(task.id).length).toBeGreaterThan(0);

      core.disconnectAccountFolder(account.id, repoDir);
      expect(events).toContain('account:project-removed');
      expect(core.listAccountFolders(account.id)).toHaveLength(0);
      expect(core.tasks.getById(task.id)?.projectFolder).toBeNull();
      expect(core.listMessages(task.id).length).toBeGreaterThan(0);
    } finally {
      unsub();
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('connects non-git >50 MB folder with spaces cleanly via IPC without large-folder warning', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-core-spaces-'));
    const dataDir = path.join(tmp, 'appdata');
    const spacedFolder = path.join(tmp, 'PHICSIT PROJECTS', 'OSC-India');
    fs.mkdirSync(path.join(spacedFolder, '.next', 'cache'), { recursive: true });
    fs.writeFileSync(path.join(spacedFolder, '.next', 'cache', 'chunk.bin'), 'cached');
    fs.writeFileSync(path.join(spacedFolder, 'README.md'), '# OSC India\n');

    const bundlePath = path.join(spacedFolder, 'assets.bin');
    const fd = fs.openSync(bundlePath, 'w');
    try {
      fs.ftruncateSync(fd, 55 * 1024 * 1024);
    } finally {
      fs.closeSync(fd);
    }

    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown> | unknown>();
    const fakeIpc = {
      handle(channel: string, listener: (...args: unknown[]) => Promise<unknown> | unknown) {
        handlers.set(channel, listener);
      },
    } as unknown as IpcMain;
    const cleanup = registerAppIpcHandlers(fakeIpc, core, () => null);

    try {
      const account = await core.addAccount('gmoumitapolu@gmail.com');
      const connectHandler = handlers.get(IPC_CHANNELS.FOLDERS_CONNECT_ACCOUNT);
      const scanHandler = handlers.get(IPC_CHANNELS.FOLDERS_SCAN);
      expect(connectHandler).toBeTypeOf('function');
      expect(scanHandler).toBeTypeOf('function');

      const scanResult = (await scanHandler!(null, [{ folderPath: spacedFolder }])) as Array<{
        folderPath: string;
        fileCount: number;
        totalBytes: number;
        exceedsWarningThreshold: boolean;
        warningReason?: string;
      }>;
      expect(scanResult).toHaveLength(1);
      expect(scanResult[0]!.exceedsWarningThreshold).toBe(false);
      expect(scanResult[0]!.warningReason).toBeUndefined();
      expect(scanResult[0]!.fileCount).toBe(2);
      expect(scanResult[0]!.totalBytes).toBeGreaterThan(50 * 1024 * 1024);

      const connected = (await connectHandler!(null, account.id, spacedFolder, 'editable')) as {
        displayName: string;
        folderPath: string;
      };
      expect(connected.displayName).toBe('OSC-India');
      expect(connected.folderPath).toBe(path.resolve(spacedFolder));

      const task = await core.createTask({
        accountId: account.id,
        title: 'Inspect OSC-India',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        projectFolder: connected.folderPath,
        folders: [{ folderPath: connected.folderPath, mode: 'editable' }],
      });
      await core.sendPrompt(task.id, 'Summarize project');
      expect(core.listMessages(task.id).length).toBeGreaterThan(0);
    } finally {
      cleanup();
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('supports live TASKS_UPDATE_CONFIG, attachment forwarding, and FOLDERS_LIST_FILES via IPC', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-core-cfg-'));
    const dataDir = path.join(tmp, 'appdata');
    const folderDir = path.join(tmp, 'workspace');
    fs.mkdirSync(path.join(folderDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(folderDir, '.next'), { recursive: true });
    fs.writeFileSync(path.join(folderDir, 'src', 'index.ts'), 'export const ok = true;\n');
    fs.writeFileSync(path.join(folderDir, '.next', 'ignored.js'), 'ignored\n');

    const adapter = new MockEngineAdapter();
    const core = new AppCore({ dataDir, adapter });
    const handlers = new Map<string, (...args: unknown[]) => Promise<unknown> | unknown>();
    const fakeIpc = {
      handle(channel: string, listener: (...args: unknown[]) => Promise<unknown> | unknown) {
        handlers.set(channel, listener);
      },
    } as unknown as IpcMain;
    const cleanup = registerAppIpcHandlers(fakeIpc, core, () => null);

    try {
      const account = await core.addAccount('sayan@example.com');
      const task = await core.createTask({
        accountId: account.id,
        title: 'Switch model & attach file',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        projectFolder: folderDir,
        folders: [{ folderPath: folderDir, mode: 'editable' }],
      });

      const listFilesHandler = handlers.get(IPC_CHANNELS.FOLDERS_LIST_FILES)!;
      const listed = (await listFilesHandler(null, [folderDir])) as Array<{
        relativePath: string;
      }>;
      expect(listed.map((f) => f.relativePath)).toEqual(['src/index.ts']);

      const sendPromptHandler = handlers.get(IPC_CHANNELS.TASKS_SEND_PROMPT)!;
      await sendPromptHandler(null, task.id, 'Check attached file', [
        {
          id: 'att-1',
          name: 'index.ts',
          filePath: path.join(folderDir, 'src', 'index.ts'),
          mimeType: 'text/plain',
          size: 24,
          kind: 'text',
        },
      ]);

      expect(adapter.lastAttachmentsByAccount.get(account.id)?.map((a) => a.name)).toEqual([
        'index.ts',
      ]);
      const userMsg = core.listMessages(task.id).find((m) => m.role === 'user');
      expect(userMsg?.metadata?.['attachments']).toHaveLength(1);

      const updateConfigHandler = handlers.get(IPC_CHANNELS.TASKS_UPDATE_CONFIG)!;
      const updatedTask = (await updateConfigHandler(
        null,
        task.id,
        'gemini-3.8-flash',
        'xhigh'
      )) as { model: string; effort: string };

      expect(updatedTask.model).toBe('gemini-3.8-flash');
      expect(updatedTask.effort).toBe('xhigh');
      expect(core.tasks.getById(task.id)?.model).toBe('gemini-3.8-flash');
      expect(core.tasks.getById(task.id)?.effort).toBe('xhigh');
      expect(adapter.lastModelByAccount.get(account.id)).toEqual({
        model: 'gemini-3.8-flash',
        effort: 'xhigh',
      });

      const addAccountHandler = handlers.get(IPC_CHANNELS.ACCOUNTS_ADD)!;
      await expect(
        addAccountHandler(null, undefined, { authMethod: 'invalid-method' })
      ).rejects.toThrow(/Invalid account auth method/i);
      const autoBusiness = (await addAccountHandler(null, undefined, {
        authMethod: 'oauth-business',
      })) as { authMethod: string; label: string };
      expect(autoBusiness.authMethod).toBe('oauth-business');
      expect(autoBusiness.label).toBe('Enterprise User');

      const cancelAuthHandler = handlers.get(IPC_CHANNELS.ACCOUNTS_CANCEL_AUTH)!;
      expect(await cancelAuthHandler(null)).toEqual({ ok: false });
    } finally {
      cleanup();
      await core.shutdown();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
