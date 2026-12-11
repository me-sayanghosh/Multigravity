import console from 'node:console';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronBinary = String(require('electron'));
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const mainBundle = path.join(desktopDir, 'dist-electron', 'main.cjs');
const rendererHtml = path.join(desktopDir, 'dist', 'index.html');

if (!fs.existsSync(mainBundle) || !fs.existsSync(rendererHtml)) {
  console.error('[start-electron] Missing build artifacts. Run `npm run build` first.');
  process.exit(1);
}

const child = spawn(electronBinary, ['.'], {
  cwd: desktopDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    MG_LOAD_FILE: '1',
  },
});

child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
