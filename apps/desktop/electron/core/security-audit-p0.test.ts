import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IpcMain } from 'electron';
import { afterEach, describe, expect, it } from 'vitest';
import { IPC_CHANNELS } from '@multigravity/shared';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { ProfileDirectoryManager, redactSecrets } from '../engine/profile-manager.js';
import { registerAppIpcHandlers } from '../ipc-handlers.js';
import {
  isPathIgnored,
  isPathWithinRoots,
  loadFolderIgnoreRules,
} from '../workspace/ignore-policy.js';
import { AppCore } from './app-core.js';
import { ApprovalManager, assessApprovalRisk } from './approval-manager.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('P0 Security & Privacy Audit Checks (Step 068)', () => {
  it('enforces per-account profile isolation, rejects traversal, and applies 0700 permissions', () => {
    const dir = makeTempDir('mg-sec-prof-');
    const pm = new ProfileDirectoryManager(dir);

    expect(() => pm.resolveProfilePath('../escape')).toThrow();
    expect(() => pm.resolveProfilePath('acc/nested')).toThrow();

    const p1 = pm.ensureProfileDirectory('acc-1');
    const p2 = pm.ensureProfileDirectory('acc-2');
    expect(p1).not.toBe(p2);

    if (process.platform !== 'win32') {
      const mode = fs.statSync(p1).mode & 0o777;
      expect(mode).toBe(0o700);
    }
  });

  it('enforces folder boundary checks and .gitignore + default ignore rules', () => {
    const root = makeTempDir('mg-sec-root-');
    fs.writeFileSync(path.join(root, '.gitignore'), '.env\nsecrets/**\n*.pem\n');
    const rules = loadFolderIgnoreRules(root);

    expect(isPathWithinRoots(path.join(root, 'src', 'index.ts'), [root])).toBe(true);
    expect(isPathWithinRoots(path.join(root, '..', 'outside.txt'), [root])).toBe(false);
    expect(isPathWithinRoots('/etc/passwd', [root])).toBe(false);

    expect(isPathIgnored('.env', false, rules)).toBe(true);
    expect(isPathIgnored('secrets/token.json', false, rules)).toBe(true);
    expect(isPathIgnored('cert/private.pem', false, rules)).toBe(true);
    expect(isPathIgnored('node_modules/pkg/index.js', false, rules)).toBe(true);
    expect(isPathIgnored('src/app.ts', false, rules)).toBe(false);
  });

  it('flags destructive commands and out-of-root paths as high risk requiring approval', () => {
    const root = '/tmp/project-a';
    expect(assessApprovalRisk('execute', 'rm -rf /tmp/project-a/dist', [root])).toMatchObject({
      kind: 'delete',
      riskLevel: 'high',
    });
    expect(assessApprovalRisk('write', '/etc/hosts', [root])).toMatchObject({
      kind: 'outside_root',
      riskLevel: 'high',
    });
    expect(assessApprovalRisk('execute', 'git push --force origin main', [root])).toMatchObject({
      kind: 'execute',
      riskLevel: 'high',
    });

    const mgr = new ApprovalManager();
    const pending = mgr.register(
      {
        id: 'apr-sec',
        title: 'Write outside root',
        kind: 'write',
        riskLevel: 'medium',
        commandOrPath: '/etc/passwd',
        createdAt: 1,
      },
      'acc-1',
      't-1',
      [root]
    );
    expect(pending.kind).toBe('outside_root');
    expect(pending.riskLevel).toBe('high');
    expect(mgr.listPending()).toHaveLength(1);
  });

  it('verifies Electron sandbox, zero unwanted telemetry flag, and secret redaction', () => {
    const mainTs = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/electron/main.ts'),
      'utf8'
    );
    expect(mainTs).toContain('contextIsolation: true');
    expect(mainTs).toContain('nodeIntegration: false');
    expect(mainTs).toContain('sandbox: true');

    const adapterTs = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/electron/engine/agy-adapter.ts'),
      'utf8'
    );
    expect(adapterTs).toContain("'--disable-telemetry'");

    const redacted = redactSecrets(
      'Authorization: Bearer ya29.abc123456789?code=4/0ASecretAuthCode&api_key=AIzaSySecret123456789012345'
    );
    expect(redacted).not.toContain('ya29.abc123456789');
    expect(redacted).not.toContain('4/0ASecretAuthCode');
    expect(redacted).not.toContain('AIzaSySecret123456789012345');
  });

  it('validates account folder connect, disconnect, and task projectFolder IPC inputs', async () => {
    const dir = makeTempDir('mg-sec-ipc-');
    const core = new AppCore({ dataDir: dir, adapter: new MockEngineAdapter() });
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const fakeIpc = {
      handle(channel: string, listener: (...args: unknown[]) => unknown) {
        handlers.set(channel, listener);
      },
    } as unknown as IpcMain;
    const cleanup = registerAppIpcHandlers(fakeIpc, core, () => null);
    try {
      const connectHandler = handlers.get(IPC_CHANNELS.FOLDERS_CONNECT_ACCOUNT)!;
      await expect(connectHandler(null, 'acc-1', '   ')).rejects.toThrow(/Invalid IPC argument/);
      await expect(connectHandler(null, 'acc-1', '/repo', 'sudo_mode')).rejects.toThrow(
        /Invalid workspace folder mode/
      );
      const createHandler = handlers.get(IPC_CHANNELS.TASKS_CREATE)!;
      await expect(
        createHandler(null, {
          accountId: 'acc-1',
          title: 'Test',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          projectFolder: '   ',
          folders: [],
        })
      ).rejects.toThrow(/Invalid IPC argument: projectFolder/);
    } finally {
      cleanup();
      await core.shutdown();
    }
  });
});
