import console from 'node:console';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const electronBinary = String(require('electron'));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const electronSrcDir = path.join(desktopDir, 'electron');
const rendererDistDir = path.join(desktopDir, 'dist');
const sharedDistDir = path.resolve(desktopDir, '..', '..', 'packages', 'shared', 'dist');

const sharedBuildOptions = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: true,
  external: ['electron', 'better-sqlite3'],
};

async function buildElectronBundles() {
  await Promise.all([
    esbuild.build({
      ...sharedBuildOptions,
      entryPoints: [path.join(electronSrcDir, 'main.ts')],
      outfile: path.join(desktopDir, 'dist-electron', 'main.cjs'),
    }),
    esbuild.build({
      ...sharedBuildOptions,
      entryPoints: [path.join(electronSrcDir, 'preload.ts')],
      outfile: path.join(desktopDir, 'dist-electron', 'preload.cjs'),
    }),
  ]);
}

let child = null;
let isShuttingDown = false;
let restartInFlight = false;
let pendingRestart = false;
let debounceTimer = null;
const watchers = [];

function spawnElectron() {
  const proc = spawn(electronBinary, ['.'], {
    cwd: desktopDir,
    stdio: 'inherit',
  });
  child = proc;

  proc.on('exit', (code, signal) => {
    if (child === proc) {
      child = null;
    }
    if (!isShuttingDown && !restartInFlight) {
      // User or fatal exit terminated Electron directly; propagate exit so concurrently cleans up.
      shutdown(code ?? (signal ? 1 : 0));
    }
  });
}

async function stopCurrentElectron() {
  const running = child;
  if (!running || running.exitCode !== null || running.signalCode !== null) {
    return;
  }

  await new Promise((resolve) => {
    const forceKillTimer = setTimeout(() => {
      try {
        running.kill('SIGKILL');
      } catch {
        // Ignore if already dead.
      }
      resolve();
    }, 3000);

    running.once('exit', () => {
      clearTimeout(forceKillTimer);
      resolve();
    });

    try {
      running.kill('SIGTERM');
    } catch {
      clearTimeout(forceKillTimer);
      resolve();
    }
  });
}

async function rebuildAndRestart() {
  if (isShuttingDown) return;
  if (restartInFlight) {
    pendingRestart = true;
    return;
  }

  restartInFlight = true;
  try {
    console.log('[dev-electron] Change detected; rebuilding Electron main/preload...');
    await buildElectronBundles();
    await stopCurrentElectron();
    if (!isShuttingDown) {
      spawnElectron();
      console.log('[dev-electron] Electron restarted with updated main process.');
    }
  } catch (err) {
    console.error('[dev-electron] Rebuild failed:', err);
  } finally {
    restartInFlight = false;
    if (pendingRestart && !isShuttingDown) {
      pendingRestart = false;
      void rebuildAndRestart();
    }
  }
}

function scheduleRestart(filename) {
  if (filename && (filename.includes('.test.') || filename.endsWith('.map'))) {
    return;
  }
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void rebuildAndRestart();
  }, 150);
}

function attachWatcher(targetDir) {
  if (!fs.existsSync(targetDir)) return;
  try {
    const watcher = fs.watch(targetDir, { recursive: true }, (_eventType, filename) => {
      scheduleRestart(typeof filename === 'string' ? filename : '');
    });
    watchers.push(watcher);
  } catch (err) {
    console.warn(`[dev-electron] Could not watch ${targetDir}:`, err);
  }
}

function shutdown(exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  for (const watcher of watchers) {
    watcher.close();
  }

  if (child && child.exitCode === null && child.signalCode === null) {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore if already exited.
    }
  }

  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

await buildElectronBundles();
attachWatcher(electronSrcDir);
attachWatcher(rendererDistDir);
attachWatcher(sharedDistDir);
spawnElectron();
