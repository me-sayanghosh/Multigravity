import { execFile } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * electron-builder afterSign hook for macOS notarization via `xcrun notarytool`.
 * Skips cleanly on unsigned dry-runs or non-macOS hosts.
 */
export default async function notarizeApp(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.env['SKIP_NOTARIZE'] === '1') {
    console.log('[notarize] Skipping notarization (SKIP_NOTARIZE=1).');
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  const appleId = process.env['APPLE_ID'];
  const password = process.env['APPLE_APP_SPECIFIC_PASSWORD'];
  const teamId = process.env['APPLE_TEAM_ID'];

  if (!appleId || !password || !teamId) {
    console.log('[notarize] Apple notarization credentials not set; skipping notarization.');
    return;
  }

  const zipPath = path.join(context.appOutDir, `${appName}-notarize.zip`);
  try {
    await execFileAsync('ditto', ['-c', '-k', '--keepParent', appPath, zipPath]);
    await execFileAsync('xcrun', [
      'notarytool',
      'submit',
      zipPath,
      '--apple-id',
      appleId,
      '--password',
      password,
      '--team-id',
      teamId,
      '--wait',
    ]);
    await execFileAsync('xcrun', ['stapler', 'staple', appPath]);
    console.log(`[notarize] Successfully notarized and stapled ${appPath}`);
  } finally {
    if (fs.existsSync(zipPath)) {
      fs.rmSync(zipPath, { force: true });
    }
  }
}
