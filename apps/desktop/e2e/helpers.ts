import type { ElectronApplication, Page } from '@playwright/test';

/**
 * Opens the first window with the sidebar grouped by account, the layout most specs drive.
 * (The default sidebar groups chats by project; it has its own spec.)
 */
export async function firstWindowAccountView(app: ElectronApplication): Promise<Page> {
  const page = await app.firstWindow();
  await page.evaluate(() => window.localStorage.setItem('mg.rail.groupBy', 'account'));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  return page;
}
