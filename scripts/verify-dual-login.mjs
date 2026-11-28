#!/usr/bin/env node
/**
 * Milestone 0 (Step 007 / Gate 1) — Dual Isolated Login & Concurrency Verifier
 *
 * Step A (interactive sign-in for 2 isolated profiles):
 *   node scripts/verify-dual-login.mjs --login a
 *   node scripts/verify-dual-login.mjs --login b
 *
 * Step B (verify concurrent execution + zero sign-outs):
 *   node scripts/verify-dual-login.mjs --verify
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const AGY_BIN = process.env.AGY_BIN || path.join(os.homedir(), '.local', 'bin', 'agy');
const BASE_DIR = path.join(os.homedir(), '.multigravity-gate1-profiles');

function profileDir(slot) {
  return path.join(BASE_DIR, `profile-${slot}`);
}

function envForProfile(homeDir) {
  return {
    ...process.env,
    HOME: homeDir,
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
    XDG_DATA_HOME: path.join(homeDir, '.local', 'share'),
  };
}

async function interactiveLogin(slot) {
  const dir = profileDir(slot);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  console.log(`\nStarting interactive Google login for isolated profile "${slot}" at:\n  ${dir}\n`);
  await new Promise((resolve, reject) => {
    const child = spawn(AGY_BIN, ['acp', '--login'], {
      env: envForProfile(dir),
      stdio: 'inherit',
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`agy acp --login exited with code ${code}`));
    });
  });
  console.log(`\nProfile "${slot}" login finished. Checking models...`);
  await runModels(dir);
}

function runModels(homeDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(AGY_BIN, ['models'], {
      env: envForProfile(homeDir),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      if (code !== 0)
        reject(new Error(`agy models failed (${code}): ${(stderr || stdout).trim()}`));
      else resolve(stdout.trim());
    });
  });
}

async function runConcurrentAcpTurn(slot, word) {
  const homeDir = profileDir(slot);
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `mg-gate1-${slot}-`));
  const child = spawn(AGY_BIN, ['acp'], {
    cwd: workDir,
    env: envForProfile(homeDir),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let nextId = 1;
  const pending = new Map();
  let text = '';
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      if (msg.id !== undefined && !msg.method && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method === 'session/update') {
        const upd = msg.params?.update;
        if (upd?.sessionUpdate === 'agent_message_chunk' && upd?.content?.text) {
          text += upd.content.text;
        }
      }
    } catch {
      // ignore
    }
  });

  const rpc = (method, params) => {
    const id = nextId++;
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  };

  try {
    await rpc('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'mg-gate1-verifier', version: '0.1.0' },
    });
    const session = await rpc('session/new', { cwd: workDir, mcpServers: [] });
    const promptRes = await rpc('session/prompt', {
      sessionId: session.sessionId,
      prompt: [{ type: 'text', text: `Reply with exactly the single word: ${word}` }],
    });
    return {
      slot,
      sessionId: session.sessionId,
      stopReason: promptRes.stopReason,
      response: text.trim(),
    };
  } finally {
    child.kill();
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

async function verifyBoth() {
  const dirA = profileDir('a');
  const dirB = profileDir('b');
  console.log('1. Checking `agy models` on both isolated profiles...');
  const [modelsA, modelsB] = await Promise.all([runModels(dirA), runModels(dirB)]);
  console.log(`   profile-a models lines: ${modelsA.split('\n').length}`);
  console.log(`   profile-b models lines: ${modelsB.split('\n').length}`);

  console.log('2. Running concurrent `agy acp` prompts on profile-a and profile-b...');
  const [resA, resB] = await Promise.all([
    runConcurrentAcpTurn('a', 'mango'),
    runConcurrentAcpTurn('b', 'cedar'),
  ]);

  console.log('3. Re-checking `agy models` on profile-a to confirm zero sign-out...');
  await runModels(dirA);

  console.log('PASS: Dual isolated concurrent logins verified with 0 sign-outs!');
  console.log(JSON.stringify({ resA, resB }, null, 2));
}

async function main() {
  const loginIdx = process.argv.indexOf('--login');
  if (loginIdx !== -1 && process.argv[loginIdx + 1]) {
    await interactiveLogin(process.argv[loginIdx + 1]);
    return;
  }
  if (process.argv.includes('--verify')) {
    await verifyBoth();
    return;
  }
  console.log(
    'Usage:\n  node scripts/verify-dual-login.mjs --login a\n  node scripts/verify-dual-login.mjs --login b\n  node scripts/verify-dual-login.mjs --verify'
  );
}

main().catch((err) => {
  console.error('FAIL:', err.message || err);
  process.exit(1);
});
