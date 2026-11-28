#!/usr/bin/env node
/**
 * Milestone 0 (Step 010) — `agy acp` JSON-RPC Lifecycle, Multi-Root & Permission Spike
 *
 * Tests:
 * 1. `initialize` handshake & agentCapabilities
 * 2. `session/new` with cwd + additionalDirectories
 * 3. `session/prompt` triggering a shell command (`echo acp_perm_test`)
 * 4. Handling server->client `session/request_permission` (`Allow` roundtrip)
 * 5. Collecting `session/update` notifications until `session/prompt` completes
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const AGY_BIN = process.env.AGY_BIN || path.join(os.homedir(), '.local', 'bin', 'agy');

async function main() {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-acp-work-'));
  const extraDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-acp-extra-'));
  await fs.writeFile(path.join(extraDir, 'ref.txt'), 'acp_extra_dir_ok\n');

  const child = spawn(AGY_BIN, ['acp'], {
    cwd: workDir,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const stderrLogs = [];
  child.stderr.on('data', (d) => {
    const s = d.toString().trim();
    if (s) stderrLogs.push(s);
  });

  let nextId = 1;
  const pending = new Map();
  const updates = [];
  const permissionRequests = [];

  const sendRequest = (method, params) => {
    const id = nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };
    child.stdin.write(JSON.stringify(payload) + '\n');
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, method });
    });
  };

  const sendResponse = (id, result) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
  };

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }

    // Response to our client->server request
    if (msg.id !== undefined && !msg.method && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
      return;
    }

    // Server->client notification
    if (msg.method === 'session/update') {
      updates.push(msg.params);
      return;
    }

    // Server->client permission request
    if (msg.method === 'session/request_permission' && msg.id !== undefined) {
      permissionRequests.push(msg.params);
      const options = msg.params?.options || [];
      const allowOpt =
        options.find((o) => o.kind === 'allow_once' || /allow/i.test(o.name || o.optionId || '')) ||
        options[0];
      sendResponse(msg.id, {
        outcome: allowOpt
          ? { outcome: 'selected', optionId: allowOpt.optionId }
          : { outcome: 'cancelled' },
      });
    }
  });

  try {
    const initRes = await sendRequest('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'multi-gravity-acp-spike', version: '0.1.0' },
    });

    const sessionRes = await sendRequest('session/new', {
      cwd: workDir,
      mcpServers: [],
      additionalDirectories: [extraDir],
    });

    const promptRes = await sendRequest('session/prompt', {
      sessionId: sessionRes.sessionId,
      prompt: [
        {
          type: 'text',
          text: `Run the shell command \`echo acp_perm_ok\` and tell me its output in one short line.`,
        },
      ],
    });

    console.log('PASS: agy acp lifecycle verified.');
    console.log(
      JSON.stringify(
        {
          agentInfo: initRes.agentInfo,
          sessionId: sessionRes.sessionId,
          sessionModels: sessionRes.models || null,
          sessionConfigOptions: sessionRes.configOptions || null,
          sessionModes: sessionRes.modes || null,
          updateCount: updates.length,
          updateTypes: [...new Set(updates.map((u) => u.update?.sessionUpdate).filter(Boolean))],
          permissionRequestsCount: permissionRequests.length,
          permissionSample: permissionRequests[0]
            ? {
                title: permissionRequests[0].toolCall?.title,
                kind: permissionRequests[0].toolCall?.kind,
                options: permissionRequests[0].options?.map((o) => ({
                  optionId: o.optionId,
                  kind: o.kind,
                  name: o.name,
                })),
              }
            : null,
          promptResult: promptRes,
          stderrCount: stderrLogs.length,
        },
        null,
        2
      )
    );
  } finally {
    child.kill();
    await fs.rm(workDir, { recursive: true, force: true });
    await fs.rm(extraDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
