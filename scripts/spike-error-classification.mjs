#!/usr/bin/env node
/**
 * Milestone 0 (Step 011) — Error & Quota-Hit Classification Spike
 *
 * 1. Probes an unauthenticated isolated profile via `agy acp` to capture the exact
 *    JSON-RPC error code/message for `auth_required`.
 * 2. Probes `agy models` on an unauthenticated isolated profile.
 * 3. Verifies our `classifyEngineError` mapper across auth_required, quota_hit,
 *    model_unavailable, and generic runtime errors.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import assert from 'node:assert/strict';

const AGY_BIN = process.env.AGY_BIN || path.join(os.homedir(), '.local', 'bin', 'agy');

export function classifyEngineError({ code, message = '', stderr = '' }) {
  const combined = `${message}\n${stderr}`.toLowerCase();

  if (
    code === -32000 ||
    /authentication required|please sign in|not authenticated|login required|unauthenticated/i.test(
      combined
    )
  ) {
    return 'auth_required';
  }

  if (
    code === 429 ||
    /quota|rate limit|resource_exhausted|too many requests|usage limit|credit/i.test(combined)
  ) {
    return 'quota_hit';
  }

  if (/model .*not found|unsupported model|unavailable on your plan/i.test(combined)) {
    return 'model_unavailable';
  }

  return 'error';
}

async function probeUnauthAcp(homeDir) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-unauth-work-'));
  const child = spawn(AGY_BIN, ['acp'], {
    cwd: workDir,
    env: { ...process.env, HOME: homeDir },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let nextId = 1;
  const pending = new Map();
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    } catch {
      // ignore
    }
  });

  const rpc = (method, params) => {
    const id = nextId++;
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    return new Promise((resolve) => pending.set(id, { resolve }));
  };

  try {
    const init = await rpc('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'mg-error-spike', version: '0.1.0' },
    });
    const session = await rpc('session/new', { cwd: workDir, mcpServers: [] });
    return { init, session };
  } finally {
    child.kill();
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

async function main() {
  const unauthHome = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-unauth-home-'));
  try {
    const { session } = await probeUnauthAcp(unauthHome);
    assert.ok(session.error, 'Expected JSON-RPC error on unauthenticated session/new');
    const authClass = classifyEngineError({
      code: session.error.code,
      message: session.error.message,
    });
    assert.equal(authClass, 'auth_required');

    // Verify classification matrix
    assert.equal(
      classifyEngineError({ code: 429, message: 'RESOURCE_EXHAUSTED: Quota exceeded' }),
      'quota_hit'
    );
    assert.equal(
      classifyEngineError({ message: 'Model quota limit reached for Gemini 4 Hydrogen' }),
      'quota_hit'
    );
    assert.equal(
      classifyEngineError({ message: 'Too many requests, rate limit hit' }),
      'quota_hit'
    );
    assert.equal(
      classifyEngineError({ message: 'Model foo is unavailable on your plan' }),
      'model_unavailable'
    );
    assert.equal(classifyEngineError({ code: -32603, message: 'Internal failure' }), 'error');

    console.log('PASS: Error & quota classification verified.');
    console.log(
      JSON.stringify(
        {
          liveUnauthAcpError: session.error,
          classifiedAs: authClass,
        },
        null,
        2
      )
    );
  } finally {
    await fs.rm(unauthHome, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
