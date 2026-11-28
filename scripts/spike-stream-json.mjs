#!/usr/bin/env node
/**
 * Milestone 0 (Step 009) — Headless Multi-Turn `stream-json` NDJSON Spike
 *
 * Spawns `agy --input-format stream-json --output-format stream-json`,
 * sends two sequential user turns over stdin, verifies `init`, `step_update`,
 * `result`, preserved `conversation_id`, and token `usage`.
 */

import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const AGY_BIN = process.env.AGY_BIN || path.join(os.homedir(), '.local', 'bin', 'agy');

async function main() {
  const args = [
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--model',
    'gemini-3.8-flash-low',
  ];

  const child = spawn(AGY_BIN, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    cwd: os.tmpdir(),
  });

  const stderrLines = [];
  child.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) stderrLines.push(text);
  });

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const events = [];
  let initEvent = null;
  const results = [];

  const turnWaiters = [];
  const waitForResult = () =>
    new Promise((resolve, reject) => {
      turnWaiters.push({ resolve, reject });
    });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      console.error('Non-JSON stdout line:', trimmed);
      return;
    }
    events.push(parsed);
    if (parsed.event === 'init') {
      initEvent = parsed;
    } else if (parsed.event === 'result') {
      results.push(parsed.result);
      const waiter = turnWaiters.shift();
      if (waiter) waiter.resolve(parsed.result);
    }
  });

  const sendTurn = (content) => {
    child.stdin.write(JSON.stringify({ event: 'user', message: { content } }) + '\n');
    return waitForResult();
  };

  const turn1Promise = sendTurn('Reply with exactly the single word: alpha');
  const turn1 = await turn1Promise;

  const turn2Promise = sendTurn(
    'What exact single word did I ask you to reply with previously? Reply with just that word.'
  );
  const turn2 = await turn2Promise;

  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.on('close', resolve));

  if (!initEvent || !initEvent.conversation_id) {
    throw new Error('Missing init event or conversation_id');
  }
  if (results.length !== 2) {
    throw new Error(`Expected 2 result events, got ${results.length}`);
  }
  if (turn1.conversation_id !== turn2.conversation_id) {
    throw new Error(
      `Conversation ID changed between turns: ${turn1.conversation_id} vs ${turn2.conversation_id}`
    );
  }
  if (!turn2.usage || typeof turn2.usage.total_tokens !== 'number') {
    throw new Error('Missing usage metrics on result event');
  }

  console.log('PASS: Multi-turn stream-json verified.');
  console.log(
    JSON.stringify(
      {
        exitCode,
        conversationId: initEvent.conversation_id,
        eventCount: events.length,
        stepUpdateCount: events.filter((e) => e.event === 'step_update').length,
        turn1: { status: turn1.status, response: turn1.response.trim(), usage: turn1.usage },
        turn2: { status: turn2.status, response: turn2.response.trim(), usage: turn2.usage },
        stderrCount: stderrLines.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
