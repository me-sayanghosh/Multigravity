import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron, expect, test } from '@playwright/test';
import { firstWindowAccountView } from './helpers';

function createTempGitRepo(baseDir: string, name: string, files: Record<string, string>): string {
  const repoDir = path.join(baseDir, name);
  fs.mkdirSync(repoDir, { recursive: true });
  execFileSync('git', ['init'], { cwd: repoDir });
  execFileSync('git', ['config', 'user.name', 'Parity Test'], { cwd: repoDir });
  execFileSync('git', ['config', 'user.email', 'parity@example.com'], { cwd: repoDir });

  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(repoDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }

  execFileSync('git', ['add', '.'], { cwd: repoDir });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir });
  return repoDir;
}

test.describe('Antigravity Parity E2E Workflows', () => {
  test('TC-11/12/16/17/29/30/31/39: @ mentions, / slash commands, queue, overview presets, sidebar filter & shortcuts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-parity-ui-'));
    const dataDir = path.join(tmpDir, 'appdata');
    const repoDir = createTempGitRepo(tmpDir, 'payments-api', {
      'src/auth.ts': 'export function refreshAuth() { return true; }\n',
      'src/billing.ts': 'export function chargeCard() { return 200; }\n',
      'README.md': '# Payments API\n',
    });

    const app = await electron.launch({
      args: [path.resolve(process.cwd(), 'apps/desktop/dist-electron/main.cjs')],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_LOAD_FILE: '1',
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
        MG_E2E_PERMISSION: '1',
        MG_E2E_PICKED_FOLDER: repoDir,
      },
    });

    try {
      const page = await firstWindowAccountView(app);
      await page
        .getByTestId('welcome-signin-screen')
        .getByRole('button', { name: 'Continue with Google' })
        .click();
      await expect(page.getByTestId('ipc-status')).toContainText('agy 1.5.19');

      // Onboard Work Pro & Personal accounts
      await page.getByRole('button', { name: 'Accounts' }).click();
      await page.getByRole('button', { name: 'Rename' }).first().click();
      await page.getByLabel('Rename Mock User').fill('Work Pro');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByLabel('New account label').fill('Personal');
      await page.getByRole('button', { name: 'Add & Sign In' }).click();

      // Switch to Work Pro and connect repo folder
      await page.locator('.mg-account-item', { hasText: 'Work Pro' }).click();
      await page.getByRole('button', { name: 'Connect folder for Work Pro' }).click();
      await expect(page.getByText('Trust Workspace Folder?')).toBeVisible();
      await page.getByRole('button', { name: 'Trust & Attach' }).click();

      // TC-12: Slash command autocomplete (/plan)
      const promptInput = page.getByLabel('Prompt input');
      await promptInput.fill('/pl');
      const slashOption = page.getByRole('option', { name: /\/plan/i });
      await expect(slashOption).toBeVisible();
      await promptInput.press('Enter');
      await expect(promptInput).toHaveValue('/plan ');

      // TC-11: @ workspace file mention autocomplete
      await promptInput.fill('/plan Audit @auth');
      const mentionOption = page.getByRole('option', { name: /@src\/auth\.ts/i });
      await expect(mentionOption).toBeVisible();
      await promptInput.press('Enter');
      await expect(promptInput).toHaveValue('/plan Audit @src/auth.ts ');
      await expect(page.locator('.mg-file-attachment-chip')).toContainText('auth.ts');

      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.locator('.mg-chat-context-pill')).toContainText('payments-api');
      await expect(page.locator('.mg-chat-user-bubble')).toContainText('/plan Audit @src/auth.ts');
      await expect(page.locator('.mg-chat-avatar')).toHaveText('WP');
      await expect(page.getByText('Approval needed')).toBeVisible();
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText(/Echo: \/plan Audit @src\/auth\.ts/)).toBeVisible();

      // TC-16: New Task draft mode
      await page.getByRole('button', { name: 'New Conversation', exact: true }).click();
      await expect(page.locator('.mg-task-view--centered')).toBeVisible();

      // Start a task that pauses on approval so we can queue follow-ups while busy
      await promptInput.fill('Hold task for queue');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText('Approval needed')).toBeVisible();

      // TC-29: Task Queue drawer enqueue + reorder + remove + auto-dispatch
      await page.getByRole('button', { name: 'Add attachments or context' }).click();
      await page.getByRole('menuitem', { name: /Task Queue/i }).click();
      const queueInput = page.getByLabel('Queue prompt for Work Pro');
      await queueInput.fill('Fix lint warnings');
      await queueInput.press('Enter');
      await queueInput.fill('Update release notes');
      await queueInput.press('Enter');
      await expect(page.getByText('Queued Tasks (2)')).toBeVisible();

      await page.getByRole('button', { name: 'Move Update release notes up' }).click();
      await page.getByRole('button', { name: 'Cancel queued task Fix lint warnings' }).click();
      await expect(page.getByText('Queued Tasks (1)')).toBeVisible();

      // Approve held task -> queued item auto-dispatches without hijacking active task focus
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText(/Echo: Hold task for queue/)).toBeVisible();
      await expect(page.getByText('Approval needed')).toBeVisible();
      await page.getByRole('button', { name: 'Approve' }).click();
      await page.locator('.mg-rail-subtask', { hasText: 'Update release notes' }).click();
      await expect(page.getByText(/Echo: Update release notes/)).toBeVisible();

      // TC-17: Cross-level sidebar filter
      await page.getByRole('button', { name: 'Filter conversations' }).click();
      const filterInput = page.getByLabel('Filter sidebar conversations');
      await filterInput.fill('payments-api');
      await expect(
        page.locator('.mg-rail-project-name', { hasText: 'payments-api' })
      ).toBeVisible();
      await filterInput.fill('');
      await page.getByRole('button', { name: 'Filter conversations' }).click();

      // TC-30 & TC-31: Overview Grid + Workspace Preset save & launch
      await page.getByRole('button', { name: 'Overview' }).click();
      await expect(page.getByText('Overview (2 accounts)')).toBeVisible();
      await page.getByLabel('Workspace preset name').fill('Morning Stack');
      await page.getByRole('button', { name: 'Save Layout' }).click();
      await expect(page.getByText('Saved Workspace Presets (1)')).toBeVisible();
      await expect(page.getByText('Morning Stack')).toBeVisible();
      await page.getByRole('button', { name: 'Launch Preset' }).click();
      await expect(page.getByLabel('Prompt input')).toBeVisible();

      // TC-39: Keyboard Shortcuts modal open & Escape close
      const modKey = process.platform === 'darwin' ? 'Meta' : 'Control';
      await page.keyboard.press(`${modKey}+/`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    } finally {
      await app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('TC-18/25/26: Parallel worktree isolation, Code Editor save/live diff & conflict rollback', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-parity-wt-'));
    const dataDir = path.join(tmpDir, 'appdata');
    const repoDir = createTempGitRepo(tmpDir, 'shared-monorepo', {
      'src/config.ts': 'export const timeoutMs = 1000;\n',
      'src/helper.ts': 'export const version = 1;\n',
    });

    const app = await electron.launch({
      args: [path.resolve(process.cwd(), 'apps/desktop/dist-electron/main.cjs')],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_LOAD_FILE: '1',
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
        MG_E2E_PERMISSION: '0',
        MG_E2E_PICKED_FOLDER: repoDir,
      },
    });

    try {
      const page = await firstWindowAccountView(app);
      await page
        .getByTestId('welcome-signin-screen')
        .getByRole('button', { name: 'Continue with Google' })
        .click();
      await page.getByRole('button', { name: 'Accounts' }).click();
      await page.getByRole('button', { name: 'Rename' }).first().click();
      await page.getByLabel('Rename Mock User').fill('Account One');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.getByLabel('New account label').fill('Account Two');
      await page.getByRole('button', { name: 'Add & Sign In' }).click();

      // TC-18: Attach same repo on both accounts and run parallel tasks
      for (const [idx, label] of ['Account One', 'Account Two'].entries()) {
        await page.locator('.mg-account-item', { hasText: label }).click();
        await page.getByRole('button', { name: `Connect folder for ${label}` }).click();
        if (idx === 0) {
          await expect(page.getByText('Trust Workspace Folder?')).toBeVisible();
          await page.getByRole('button', { name: 'Trust & Attach' }).click();
        }
        await expect(page.locator('.mg-folder-name')).toHaveText('shared-monorepo');
        await page.getByLabel('Prompt input').fill(`Task for ${label}`);
        await page.getByRole('button', { name: 'Send' }).click();
        await expect(page.getByText(new RegExp(`Echo: Task for ${label}`))).toBeVisible();
      }

      const worktreesDir = path.join(dataDir, 'worktrees');
      const wtDirs = fs.readdirSync(worktreesDir);
      expect(wtDirs.length).toBe(2);

      // TC-26: Open Code Editor on Account Two, open src/config.ts tab, edit via Monaco & Save
      await page.getByRole('button', { name: 'Code Editor' }).click();
      await expect(page.getByText('Code Editor: Task for Account Two')).toBeVisible();
      await page.locator('.mg-diff-file-btn', { hasText: 'src/config.ts' }).click();
      await expect(page.getByRole('tab', { name: 'src/config.ts' })).toBeVisible();

      // Edit file in Monaco editor and save
      const monacoEditor = page.locator('.mg-diff-monaco .monaco-editor');
      await expect(monacoEditor).toBeVisible();
      await monacoEditor.click();
      await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+a`);
      await page.keyboard.type('export const timeoutMs = 5000;');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();

      // Return to task and open Diff Review to verify live diff includes Monaco edit
      await page.getByRole('button', { name: 'Back to Task' }).click();
      await page.getByRole('button', { name: 'Review Diff' }).click();
      await expect(
        page.locator('.mg-diff-file-path', { hasText: 'src/config.ts' }).first()
      ).toBeVisible();
      await expect(page.locator('.monaco-diff-editor')).toBeVisible();
      await expect(page.locator('.monaco-diff-editor')).toContainText(/timeoutMs/);
      await expect(page.locator('.monaco-diff-editor')).toContainText(/5000/);

      // TC-25: Mutate base repo src/config.ts externally -> Approve & Apply must reject conflict safely
      fs.writeFileSync(path.join(repoDir, 'src/config.ts'), 'export const timeoutMs = 9999;\n');
      execFileSync('git', ['add', 'src/config.ts'], { cwd: repoDir });
      execFileSync('git', ['commit', '-m', 'external base change'], { cwd: repoDir });

      await page.getByRole('button', { name: 'Approve & Apply' }).click();
      await expect(page.locator('.mg-diff-view')).toContainText(/conflict|cannot apply|failed/i);
      // Base repo remains untouched with external commit content
      expect(fs.readFileSync(path.join(repoDir, 'src/config.ts'), 'utf8')).toContain('9999');
    } finally {
      await app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
