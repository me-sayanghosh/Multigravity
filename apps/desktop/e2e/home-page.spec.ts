import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

test.describe('Antigravity Home Page Startup E2E', () => {
  test('opens Antigravity Home Page on launch with verbatim copy, interactive animations/controls, and workspace navigation', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-home-e2e-'));
    const dataDir = path.join(tmpDir, 'appdata');

    const app = await electron.launch({
      args: [path.resolve(process.cwd(), 'apps/desktop/dist-electron/main.cjs')],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_LOAD_FILE: '1',
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
      },
    });

    try {
      const page = await app.firstWindow();
      await expect(page.getByTestId('ipc-status')).toContainText('agy 1.5.19');

      // Startup screen must immediately display the Antigravity Home Page
      const home = page.getByTestId('antigravity-home-screen');
      await expect(home).toBeVisible();
      await expect(
        home.getByText('Experience liftoff with the next-gen agent platform')
      ).toBeVisible();
      await expect(
        home.getByText('Gemini 4 Neon and Orchestrator now in Google Antigravity')
      ).toBeVisible();

      // Mega-menu dropdown interaction
      await home.getByRole('button', { name: 'Products', exact: true }).click();
      await expect(home.getByText('Explore our next generation products')).toBeVisible();
      await page.keyboard.press('Escape');

      // Use-cases carousel pagination
      const nextCaseBtn = home.getByRole('button', { name: 'Next slide' });
      await expect(nextCaseBtn).toBeEnabled();
      await nextCaseBtn.click();
      await expect(home.locator('.ag-use-case-item-title')).toHaveText('Enterprise developer');

      // Newsletter pill toggle
      const cliPill = home.getByRole('checkbox', { name: 'Antigravity CLI' });
      await cliPill.click();
      await expect(cliPill).toHaveAttribute('aria-checked', 'true');
      await expect(home.getByRole('checkbox', { name: 'All updates' })).toHaveAttribute(
        'aria-checked',
        'false'
      );

      // Download survey modal
      await home.getByRole('button', { name: 'Download for Apple Silicon' }).click();
      await expect(page.getByRole('dialog', { name: 'Your download has started' })).toBeVisible();
      await page.getByRole('button', { name: 'Hacker News' }).click();
      await expect(page.getByText('Thanks for letting us know!')).toBeVisible();
      await page.getByRole('button', { name: 'Done' }).click();

      // Navigate into app via "Open web app" and return via sidebar "Home" button
      await home.getByRole('button', { name: 'Open web app' }).first().click();
      await expect(page.getByRole('heading', { name: /Accounts \(0\/6\)/i })).toBeVisible();

      await page.getByRole('button', { name: 'Home' }).click();
      await expect(page.getByTestId('antigravity-home-screen')).toBeVisible();
    } finally {
      await app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
