import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

test.describe('Antigravity Desktop App Startup E2E', () => {
  test('opens Antigravity Desktop App interface on launch with centered composer, worktree drawer, history, scheduled tasks, and Back/Forward nav', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ag-startup-'));
    const dataDir = path.join(tmpDir, 'appdata');

    const app = await electron.launch({
      args: [path.resolve(process.cwd(), 'apps/desktop/dist-electron/main.cjs')],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
      },
    });

    try {
      const page = await app.firstWindow();
      await expect(page.getByTestId('ipc-status')).toContainText('agy 1.5.19');
      expect(page.url()).toMatch(/^file:\/\//);
      expect(page.url()).not.toContain('localhost');

      // 1. Immediately shows Antigravity App desktop startup stage (not web page)
      const startup = page.getByTestId('antigravity-app-startup');
      await expect(startup).toBeVisible();
      await expect(page.getByTestId('antigravity-home-screen')).toHaveCount(0);
      await expect(startup.getByLabel('Prompt input')).toHaveAttribute(
        'placeholder',
        'Ask anything, @ to mention, / for actions'
      );
      await expect(
        startup.getByRole('button', { name: /Project folder: new-project/i })
      ).toBeVisible();

      // 2. Worktree mode popover switches between New Worktree and Local
      await startup.getByRole('button', { name: /Execution target: New Worktree/i }).click();
      await expect(page.getByRole('menu', { name: 'Execution target' })).toBeVisible();
      await page.getByRole('menuitemradio', { name: 'Local' }).click();
      await expect(startup.getByRole('button', { name: /Execution target: Local/i })).toBeVisible();

      // 3. Navigate to Conversation History and Scheduled Tasks, and verify Back/Forward arrows
      await page.getByRole('button', { name: 'Conversation History' }).click();
      await expect(page.getByRole('heading', { name: 'Conversation History' })).toBeVisible();

      await page.getByRole('button', { name: 'Scheduled Tasks' }).click();
      await expect(page.getByRole('heading', { name: 'Scheduled Tasks' })).toBeVisible();
      const firstSwitch = page.getByRole('switch').first();
      const initialChecked = await firstSwitch.getAttribute('aria-checked');
      await firstSwitch.click();
      await expect(firstSwitch).toHaveAttribute(
        'aria-checked',
        initialChecked === 'true' ? 'false' : 'true'
      );

      await page.getByRole('button', { name: 'Go back' }).click();
      await expect(page.getByRole('heading', { name: 'Conversation History' })).toBeVisible();
      await page.getByRole('button', { name: 'Go forward' }).click();
      await expect(page.getByRole('heading', { name: 'Scheduled Tasks' })).toBeVisible();

      // 4. Add a Google AI Pro account and confirm centered New Conversation stage renders
      await page.getByRole('button', { name: 'Accounts' }).click();
      await page.getByLabel('New account label').fill('Desktop Pro');
      await page.getByRole('button', { name: 'Add & Sign In' }).click();
      await page.locator('.mg-account-item', { hasText: 'Desktop Pro' }).click();
      await expect(page.locator('.mg-task-view--centered')).toBeVisible();
      await expect(page.getByLabel('Prompt input')).toHaveAttribute(
        'placeholder',
        'Ask anything, @ to mention, / for actions'
      );
    } finally {
      await app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
