import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { firstWindowAccountView } from './helpers';

const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test.describe('Antigravity Composer Design & Capabilities E2E', () => {
  test('supports screenshot paste/drop thumbnails, any-text paste, cascading Model menu, View Usage, and Local Permissions enforcement', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-composer-e2e-'));
    const dataDir = path.join(tmpDir, 'appdata');

    const app = await electron.launch({
      args: [path.resolve(process.cwd(), 'apps/desktop/dist-electron/main.cjs')],
      env: {
        ...process.env,
        MG_DATA_DIR: dataDir,
        MG_LOAD_FILE: '1',
        MG_HEADLESS: '1',
        MG_E2E_MOCK: '1',
        MG_E2E_PERMISSION: '1',
      },
    });

    try {
      const page = await firstWindowAccountView(app);
      await page
        .getByTestId('welcome-signin-screen')
        .getByRole('button', { name: 'Continue with Google' })
        .click();
      await expect(page.getByTestId('ipc-status')).toContainText('agy 1.5.19');

      // Rename initial account to Designer Pro
      await page.getByRole('button', { name: 'Accounts' }).click();
      await page.getByRole('button', { name: 'Rename' }).first().click();
      await page.getByLabel('Rename Mock User').fill('Designer Pro');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.locator('.mg-account-item', { hasText: 'Designer Pro' }).click();

      const promptInput = page.getByLabel('Prompt input');
      await expect(promptInput).toBeVisible();

      // 1. Copy-paste a screenshot -> square thumbnail strip + divider appears
      await promptInput.evaluate((el, b64) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], 'pasted-shot.png', { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'clipboardData', { value: dt });
        el.dispatchEvent(ev);
      }, PNG_1X1_BASE64);

      await expect(page.locator('.mg-thumb-card')).toHaveCount(1);
      await expect(page.locator('.mg-composer-divider')).toBeVisible();
      await expect(page.locator('.mg-send-circle--ready')).toBeVisible();

      // 2. Drag-and-drop a second screenshot onto the composer form
      await page.locator('form.mg-composer').evaluate((form, b64) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], 'dropped-shot.png', { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const ev = new DragEvent('drop', { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'dataTransfer', { value: dt });
        form.dispatchEvent(ev);
      }, PNG_1X1_BASE64);

      await expect(page.locator('.mg-thumb-card')).toHaveCount(2);

      // Preview lightbox opens & closes with Escape, then remove one thumbnail
      await page.getByRole('button', { name: 'Preview pasted-shot.png' }).click();
      await expect(page.getByRole('dialog', { name: 'Preview pasted-shot.png' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Preview pasted-shot.png' })).toBeHidden();

      await page.getByRole('button', { name: 'Remove attachment dropped-shot.png' }).click();
      await expect(page.locator('.mg-thumb-card')).toHaveCount(1);

      // 3. Large text (>12KB) paste attaches as pasted-text.txt chip
      await promptInput.evaluate((el) => {
        const huge = 'Error line\n'.repeat(1300);
        const dt = new DataTransfer();
        dt.setData('text/plain', huge);
        const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'clipboardData', { value: dt });
        el.dispatchEvent(ev);
      });
      await expect(
        page.locator('.mg-file-attachment-chip', { hasText: 'pasted-text.txt' })
      ).toBeVisible();

      // 4. Cascading Model + Thinking effort menu & View Usage
      await page.getByRole('button', { name: 'Model and thinking effort' }).click();
      await expect(page.getByRole('menu', { name: 'Model selection' })).toBeVisible();
      await expect(page.getByRole('menu', { name: 'Thinking effort' })).toBeVisible();
      await expect(page.getByText('Paid Pro').first()).toBeVisible();
      await page.getByRole('menuitemradio', { name: 'Extra High' }).click();
      await expect(page.getByRole('button', { name: 'Model and thinking effort' })).toContainText(
        'Extra'
      );

      await page.getByRole('button', { name: 'Model and thinking effort' }).click();
      await page.getByRole('menuitem', { name: /View Usage/i }).click();
      await expect(page.getByRole('group', { name: 'Token breakdown' })).toBeVisible();
      await page.keyboard.press('Escape');

      // 5. Local Permissions: Request Review pauses on approval
      await page.getByRole('button', { name: /Local permissions:/i }).click();
      await expect(page.getByRole('menu', { name: 'Local Permissions' })).toBeVisible();
      await page.getByRole('menuitemradio', { name: /Request Review/i }).click();

      await promptInput.fill('Inspect screenshot and logs');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText('Approval needed')).toBeVisible();
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText(/Echo: Inspect screenshot and logs/)).toBeVisible();
      await expect(page.locator('.mg-msg-image-thumb')).toBeVisible();

      // 6. Switch Local Permissions -> Turbo -> executes without pausing on approval
      await page.getByRole('button', { name: /Local permissions:/i }).click();
      await page.getByRole('menuitemradio', { name: /Turbo/i }).click();
      await expect(page.getByRole('button', { name: 'Local permissions: Turbo' })).toBeVisible();

      await promptInput.fill('Run fast check in turbo');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText(/Echo: Run fast check in turbo/)).toBeVisible();
      await expect(page.getByText('Approval needed')).toHaveCount(0);
    } finally {
      await app.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
