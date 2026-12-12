import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { firstWindowAccountView } from './helpers';

test.describe('Settings Modal Navigation, Controls & Persistence E2E', () => {
  test('opens Settings from bottom-left rail, configures all sections, and persists across restart', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-settings-e2e-'));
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
      const page = await firstWindowAccountView(app1);
      await page
        .getByTestId('welcome-signin-screen')
        .getByRole('button', { name: 'Continue with Google' })
        .click();
      await expect(page.locator('.mg-task-view--centered')).toBeVisible();

      // Open Settings from bottom-left footer button
      await page.getByTestId('rail-settings-btn').click();
      const modal = page.getByTestId('settings-modal');
      await expect(modal).toBeVisible();

      // General section
      const general = modal.getByTestId('settings-section-general');
      await expect(general).toBeVisible();
      await general.getByRole('radio', { name: /Knowledge Work/i }).click();
      await general.getByRole('radio', { name: 'Cmd+Enter' }).click();

      // Application section + Remote Control QR
      await modal.getByRole('tab', { name: 'Application' }).click();
      const application = modal.getByTestId('settings-section-application');
      await expect(application).toBeVisible();
      await application.getByRole('switch', { name: 'Prevent sleep' }).click();
      await application.getByRole('switch', { name: 'Enable Remote Control' }).click();
      await expect(application.getByTestId('mgs-remote-device-card')).toBeVisible();

      // Appearance section -> switch to Light Theme
      await modal.getByRole('tab', { name: 'Appearance' }).click();
      const appearance = modal.getByTestId('settings-section-appearance');
      await expect(appearance).toBeVisible();
      await appearance.getByRole('radio', { name: 'Verbose' }).click();
      await appearance.getByRole('radio', { name: 'Light theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

      // Shortcuts section
      await modal.getByRole('tab', { name: 'Shortcuts' }).click();
      const shortcuts = modal.getByTestId('settings-section-shortcuts');
      await expect(shortcuts).toBeVisible();
      await shortcuts.getByLabel('Search shortcuts').fill('Palette');
      await expect(shortcuts).toContainText('Open Command Palette');

      // Notifications section
      await modal.getByRole('tab', { name: 'Notifications' }).click();
      const notifications = modal.getByTestId('settings-section-notifications');
      await expect(notifications).toBeVisible();
      await notifications.getByRole('switch', { name: 'Enable sounds for agent' }).click();

      // Models & Browser sections
      await modal.getByRole('tab', { name: 'Models' }).click();
      await expect(modal.getByTestId('settings-section-models')).toBeVisible();
      await modal.getByRole('tab', { name: 'Browser' }).click();
      await expect(modal.getByTestId('settings-section-browser')).toBeVisible();

      // Close modal via Close button
      await modal.getByRole('button', { name: 'Close settings' }).click();
      await expect(modal).toHaveCount(0);
    } finally {
      await app1.close();
    }

    // Restart and verify persisted settings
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
      await expect(page2.locator('html')).toHaveAttribute('data-theme', 'light');

      await page2.getByTestId('rail-settings-btn').click();
      const modal2 = page2.getByTestId('settings-modal');
      await expect(
        modal2
          .getByTestId('settings-section-general')
          .getByRole('radio', { name: /Knowledge Work/i })
      ).toHaveAttribute('aria-checked', 'true');
      await modal2.getByRole('tab', { name: 'Notifications' }).click();
      await expect(
        modal2
          .getByTestId('settings-section-notifications')
          .getByRole('switch', { name: 'Enable sounds for agent' })
      ).toHaveAttribute('aria-checked', 'true');
    } finally {
      await app2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
