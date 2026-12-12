import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { firstWindowAccountView } from './helpers';

test.describe('Antigravity Desktop App Startup E2E', () => {
  test('opens full-screen Welcome Sign-In on fresh launch, signs in via Google, and enters centered workspace', async () => {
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
      const page = await firstWindowAccountView(app);
      expect(page.url()).toMatch(/^file:\/\//);
      expect(page.url()).not.toContain('localhost');

      // 1. Fresh launch with 0 accounts starts on full-screen Welcome Sign-In screen (no sidebar rail)
      const welcome = page.getByTestId('welcome-signin-screen');
      await expect(welcome).toBeVisible();
      await expect(
        welcome.getByRole('heading', { name: /Welcome to MultiGravity!/i })
      ).toBeVisible();
      await expect(welcome.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
      await expect(welcome.getByRole('button', { name: 'Use Business Account' })).toBeVisible();
      await expect(
        welcome.getByRole('button', { name: 'Having trouble signing in?' })
      ).toBeVisible();
      await expect(page.getByLabel('Account rail')).toHaveCount(0);

      // 2. Clicking Continue with Google authenticates and enters centered workspace
      await welcome.getByRole('button', { name: 'Continue with Google' }).click();
      await expect(page.getByTestId('ipc-status')).toContainText('agy 1.5.19');
      await expect(page.locator('.mg-task-view--centered')).toBeVisible();
      await expect(page.getByLabel('Prompt input')).toHaveAttribute(
        'placeholder',
        'Ask anything, @ to mention, / for actions'
      );
      await expect(
        page.getByRole('button', { name: /Project folder: new-project/i })
      ).toBeVisible();

      // 3. Worktree mode popover switches between New Worktree and Local
      await page.getByRole('button', { name: /Execution target: New Worktree/i }).click();
      await expect(page.getByRole('menu', { name: 'Execution target' })).toBeVisible();
      await page.getByRole('menuitemradio', { name: 'Local' }).click();
      await expect(page.getByRole('button', { name: /Execution target: Local/i })).toBeVisible();

      // 4. Navigate to Conversation History and Automations, and verify Back/Forward arrows
      await page.getByRole('button', { name: 'Conversation History' }).click();
      await expect(page.getByRole('heading', { name: 'Conversation History' })).toBeVisible();

      await page.getByRole('button', { name: 'Automations' }).click();
      await expect(page.getByRole('heading', { name: 'Automations' })).toBeVisible();
      await expect(page.getByText('No automations yet')).toBeVisible();
      await page.getByRole('button', { name: 'Create with Prompt' }).click();
      await page.getByLabel('Automation prompt').fill('Summarize yesterday’s commits');
      await page.getByRole('button', { name: 'Create automation' }).click();
      await expect(page.getByText('Summarize yesterday’s commits').first()).toBeVisible();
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
      await expect(page.getByRole('heading', { name: 'Automations' })).toBeVisible();

      // 5. Add a second account via Accounts Settings and verify centered stage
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
