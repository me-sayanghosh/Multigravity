#!/usr/bin/env node
/**
 * Milestone 0 (Step 006) — Profile Isolation Spike
 *
 * Verifies that running `agy` with separate HOME directories produces completely
 * isolated `.gemini/antigravity-cli` and `.gemini/config` state, distinct
 * installation IDs, and zero cross-contamination.
 *
 * Usage:
 *   node scripts/spike-profile-isolation.mjs
 *   node scripts/spike-profile-isolation.mjs --check-dir <profileDir>
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const AGY_BIN = process.env.AGY_BIN || path.join(os.homedir(), '.local', 'bin', 'agy');

function runAgy(args, homeDir) {
  return new Promise((resolve) => {
    const child = spawn(AGY_BIN, args, {
      env: {
        ...process.env,
        HOME: homeDir,
        XDG_CONFIG_HOME: path.join(homeDir, '.config'),
        XDG_DATA_HOME: path.join(homeDir, '.local', 'share'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function readInstallId(homeDir) {
  const idPath = path.join(homeDir, '.gemini', 'antigravity-cli', 'installation_id');
  const content = await fs.readFile(idPath, 'utf8');
  return content.trim();
}

async function main() {
  const checkArgIdx = process.argv.indexOf('--check-dir');
  if (checkArgIdx !== -1 && process.argv[checkArgIdx + 1]) {
    const dir = path.resolve(process.argv[checkArgIdx + 1]);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const res = await runAgy(['models'], dir);
    console.log(
      JSON.stringify(
        { dir, exitCode: res.code, stdout: res.stdout.trim(), stderr: res.stderr.trim() },
        null,
        2
      )
    );
    return;
  }

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-isolation-spike-'));
  const profileA = path.join(tmpRoot, 'profile-a');
  const profileB = path.join(tmpRoot, 'profile-b');

  try {
    await fs.mkdir(profileA, { recursive: true, mode: 0o700 });
    await fs.mkdir(profileB, { recursive: true, mode: 0o700 });

    const [resA, resB] = await Promise.all([
      runAgy(['models'], profileA),
      runAgy(['models'], profileB),
    ]);

    const [idA, idB] = await Promise.all([readInstallId(profileA), readInstallId(profileB)]);

    const filesA = await fs.readdir(path.join(profileA, '.gemini', 'antigravity-cli'));
    const filesB = await fs.readdir(path.join(profileB, '.gemini', 'antigravity-cli'));

    if (!idA || !idB || idA === idB) {
      throw new Error(`Expected distinct installation IDs, got A=${idA}, B=${idB}`);
    }
    if (
      !filesA.includes('conversation_summaries.db') ||
      !filesB.includes('conversation_summaries.db')
    ) {
      throw new Error('Expected independent conversation_summaries.db per profile');
    }

    console.log('PASS: Isolated HOME profiles verified.');
    console.log(
      JSON.stringify(
        {
          agyBin: AGY_BIN,
          profileA: {
            installId: idA,
            exitCode: resA.code,
            authRequired: /sign in/i.test(resA.stdout + resA.stderr),
          },
          profileB: {
            installId: idB,
            exitCode: resB.code,
            authRequired: /sign in/i.test(resB.stdout + resB.stderr),
          },
        },
        null,
        2
      )
    );
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
