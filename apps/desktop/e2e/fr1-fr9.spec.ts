import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron, expect, test } from '@playwright/test';
import { firstWindowAccountView } from './helpers';

test.describe('MultiGravity Desktop E2E (FR1–FR9)', () => {
  test('onboards 2 accounts, attaches git folder, handles approval & diff review end-to-end', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-e2e-'));
    const dataDir = path.join(tmpDir, 'appdata');
    const repoDir = path.join(tmpDir, 'repo');
    fs.mkdirSync(repoDir, { recursive: true });

    execFileSync('git', ['init'], { cwd: repoDir });
    execFileSync('git', ['config', 'user.name', 'E2E User'], { cwd: repoDir });
    execFileSync('git', ['config', 'user.email', 'e2e@example.com'], { cwd: repoDir });
    fs.writeFileSync(path.join(repoDir, 'index.ts'), 'export const value = 1;\n');
    execFileSync('git', ['add', 'index.ts'], { cwd: repoDir });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir });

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
        MG_E2E_PICKED_FILES: path.join(repoDir, 'index.ts'),
      },
    });

    try {
      const page = await firstWindowAccountView(app);

      // FR1: Complete first-run Welcome sign-in via browser OAuth mock, then add a 2nd account
      await page
        .getByTestId('welcome-signin-screen')
        .getByRole('button', { name: 'Continue with Google' })
        .click();
      await expect(page.getByTestId('ipc-status')).toContainText('agy 1.5.19');
      await expect(page.locator('.mg-rail-summary')).toContainText('1 account');

      await page.getByRole('button', { name: 'Accounts' }).click();
      await page.getByRole('button', { name: 'Rename' }).first().click();
      await page.getByLabel('Rename Mock User').fill('Work Pro');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.locator('.mg-account-item', { hasText: 'Work Pro' })).toBeVisible();

      await page.getByLabel('New account label').fill('Client A');
      await page.getByRole('button', { name: 'Add & Sign In' }).click();
      await expect(page.locator('.mg-rail-summary')).toContainText('2 accounts');

      // Switch to Work Pro from rail
      await page.locator('.mg-account-item', { hasText: 'Work Pro' }).click();

      // FR4/FR9: Connect folder directly from account row in sidebar + confirm Workspace Trust dialog
      await page.getByRole('button', { name: 'Connect folder for Work Pro' }).click();
      await expect(page.getByText('Trust Workspace Folder?')).toBeVisible();
      await page.getByRole('button', { name: 'Trust & Attach' }).click();
      await expect(page.locator('.mg-rail-project-name').first()).toHaveText('repo');
      await expect(page.locator('.mg-folder-name')).toHaveText('repo');
      await expect(
        page.getByRole('button', { name: /Toggle mode for repo, currently editable/i })
      ).toBeVisible();

      // FR3/FR5: Select model/effort and send prompt scoped inside connected project folder
      await page.getByLabel('Prompt input').fill('Implement feature flag');
      await page.getByRole('button', { name: 'Send' }).click();

      // FR6: Risky action approval banner appears -> Approve
      await expect(page.getByText('Approval needed')).toBeVisible();
      await page.getByRole('button', { name: 'Approve' }).click();

      // Assistant stream renders response and session stays nested inside repo project
      await expect(page.getByText(/Echo: Implement feature flag/)).toBeVisible();
      await expect(page.locator('.mg-topbar-folder')).toHaveText('repo');
      await expect(
        page
          .locator('.mg-rail-project-group', { hasText: 'repo' })
          .locator('.mg-rail-subtask-title')
      ).toContainText('Implement feature flag');

      // Switch reasoning intensity (Extra High) via cascading Model menu and attach files via + menu
      await page.getByRole('button', { name: 'Model and thinking effort' }).click();
      await page.getByRole('menuitemradio', { name: 'Extra High' }).click();
      await expect(page.getByRole('button', { name: 'Model and thinking effort' })).toContainText(
        'Extra'
      );
      await page.getByRole('button', { name: 'Add attachments or context' }).click();
      await page.getByRole('menuitem', { name: /Attach Files/i }).click();
      await expect(page.locator('.mg-file-attachment-chip')).toContainText('index.ts');

      // Simulate an agent edit inside the task worktree & verify FR7/FR8 Diff Review + Apply
      const worktreesDir = path.join(dataDir, 'worktrees');
      const entries = fs.readdirSync(worktreesDir);
      expect(entries.length).toBe(1);
      const wtFile = path.join(worktreesDir, entries[0]!, 'root-0', 'index.ts');
      fs.writeFileSync(wtFile, 'export const value = 2;\n');

      await page.getByRole('button', { name: 'Review Diff' }).click();
      await expect(page.getByText('Diff Review: Implement feature flag')).toBeVisible();
      await expect(
        page.locator('.mg-diff-file-path', { hasText: 'index.ts' }).first()
      ).toBeVisible();
      await expect(page.locator('.monaco-diff-editor')).toBeVisible();
      await page.getByRole('button', { name: 'Inline' }).click();
      await expect(page.locator('.mg-diff-pane')).toHaveAttribute('data-diff-mode', 'inline');
      await page.getByRole('button', { name: 'Side-by-Side' }).click();
      await expect(page.locator('.mg-diff-pane')).toHaveAttribute('data-diff-mode', 'side-by-side');
      await expect(page.getByText(/value\s*=\s*2/)).toBeVisible();

      await page.getByRole('button', { name: 'Approve & Apply' }).click();
      await expect(page.locator('.mg-diff-view')).toContainText('approved');
      expect(fs.readFileSync(path.join(repoDir, 'index.ts'), 'utf8')).toContain('value = 2');
    } finally {
      await app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
