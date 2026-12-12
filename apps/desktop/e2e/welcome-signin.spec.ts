import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { firstWindowAccountView } from './helpers';

test.describe('Welcome Sign-In Onboarding & Persistence E2E', () => {
  test('supports troubleshooting drawer, Business Account sign-in, session persistence on restart, and sign-out back to Welcome', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-welcome-e2e-'));
    const dataDir = path.join(tmpDir, 'appdata');
    const mainEntry = path.resolve(process.cwd(), 'apps/desktop/dist-electron/main.cjs');

    const app1 = await electron.launch({
      args: [mainEntry],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
      },
    });

    try {
      const page1 = await firstWindowAccountView(app1);
      const welcome = page1.getByTestId('welcome-signin-screen');
      await expect(welcome).toBeVisible();

      // 1. Toggle "Having trouble signing in?" drawer and check CLI status
      await welcome.getByRole('button', { name: 'Having trouble signing in?' }).click();
      const trouble = page1.getByTestId('welcome-trouble-panel');
      await expect(trouble).toBeVisible();
      await expect(trouble).toContainText('agy 1.5.19');
      await expect(trouble.getByLabel('Custom agy binary path')).toBeVisible();
      await trouble.getByRole('button', { name: 'Re-check CLI' }).click();

      // 2. Sign in with "Use Business Account"
      await welcome.getByRole('button', { name: 'Use Business Account' }).click();
      await expect(page1.locator('.mg-task-view--centered')).toBeVisible();
      await expect(page1.locator('.mg-rail-summary')).toContainText('1 account');
      await expect(page1.locator('.mg-account-item', { hasText: 'Enterprise User' })).toBeVisible();

      // Verify Business badge in Accounts Settings
      await page1.getByRole('button', { name: 'Accounts' }).click();
      await expect(page1.locator('.mg-card', { hasText: 'Enterprise User' })).toContainText(
        'Business'
      );
    } finally {
      await app1.close();
    }

    // 3. Relaunch with same dataDir -> skips Welcome screen and opens workspace directly
    const app2 = await electron.launch({
      args: [mainEntry],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
      },
    });

    try {
      const page2 = await firstWindowAccountView(app2);
      await expect(page2.getByTestId('welcome-signin-screen')).toHaveCount(0);
      await expect(page2.locator('.mg-account-item', { hasText: 'Enterprise User' })).toBeVisible();

      // 4. Removing the last account returns cleanly to the Welcome Sign-In screen
      await page2.getByRole('button', { name: 'Accounts' }).click();
      await page2.getByRole('button', { name: 'Remove' }).first().click();
      await page2.getByRole('button', { name: 'Remove account' }).click();
      await expect(page2.getByTestId('welcome-signin-screen')).toBeVisible();
    } finally {
      await app2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
