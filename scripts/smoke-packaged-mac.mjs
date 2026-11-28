import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const appBin = path.resolve(
  process.cwd(),
  'apps/desktop/release/mac-arm64/Multi-Gravity.app/Contents/MacOS/Multi-Gravity'
);

if (!fs.existsSync(appBin)) {
  throw new Error(`Packaged app binary not found at ${appBin}. Run pack:dir first.`);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-packaged-smoke-'));
const smokeOut = path.join(tmpDir, 'smoke.json');

try {
  const start = Date.now();
  const result = spawnSync(appBin, [], {
    encoding: 'utf8',
    timeout: 15000,
    env: {
      HOME: os.homedir(),
      USER: os.userInfo().username,
      // Simulate Finder GUI environment lacking ~/.local/bin and Homebrew in PATH
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
      MG_DATA_DIR: tmpDir,
      MG_SMOKE_BOOT: '1',
      MG_SMOKE_OUT: smokeOut,
    },
  });

  const elapsedMs = Date.now() - start;
  if (result.status !== 0) {
    throw new Error(
      `Packaged app exited with status=${String(result.status)} signal=${String(result.signal)} stdout=${result.stdout} stderr=${result.stderr}`
    );
  }

  let line = '';
  if (fs.existsSync(smokeOut)) {
    line = fs.readFileSync(smokeOut, 'utf8').trim();
  } else {
    line =
      result.stdout
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.startsWith('{') && l.includes('"smokeOk":true')) ?? '';
  }

  assert.ok(
    line,
    `Expected JSON smoke payload, got stdout=${result.stdout} stderr=${result.stderr}`
  );

  const payload = JSON.parse(line);
  assert.equal(payload.smokeOk, true);
  assert.ok(elapsedMs < 5000, `Expected < 5000ms boot, took ${elapsedMs}ms`);
  assert.ok(fs.existsSync(path.join(tmpDir, 'multigravity.sqlite')), 'SQLite DB must initialize');
  assert.equal(payload.engineHealth?.installed, true, 'Expected agy binary detection outside PATH');
  assert.equal(payload.engineHealth?.compatible, true, 'Expected compatible pinned agy version');

  console.log(
    `[smoke-packaged-mac] PASS: elapsedMs=${elapsedMs} bootMs=${payload.bootMs} agy=${payload.engineHealth.version} (${payload.engineHealth.binaryPath})`
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
