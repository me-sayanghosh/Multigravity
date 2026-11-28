#!/usr/bin/env node
/**
 * Milestone 0 (Step 008) — `agy models` Parser Spike
 *
 * Runs `agy models` (with optional isolated HOME via --home <dir>), strips terminal
 * spinner frames, and normalizes models + effort tiers for Multi-Gravity's catalog.
 */

import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const AGY_BIN = process.env.AGY_BIN || path.join(os.homedir(), '.local', 'bin', 'agy');

export function parseAgyModelsOutput(rawOutput) {
  const cleaned = rawOutput
    // Strip ANSI CSI sequences if attached to a PTY
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\r[^\n]*\r/g, '\n')
    .replace(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s*Fetching available models\.\.\./g, '')
    .replace(/\r/g, '\n');

  const entries = [];
  for (const line of cleaned.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([a-z0-9._-]+)(?:\t+|\s{2,})(.+)$/i);
    if (!match) continue;
    const [, id, label] = match;
    entries.push({ id, label: label.trim() });
  }

  const grouped = new Map();
  const effortSuffixRe = /-(low|medium|high|xhigh|max)$/i;

  for (const entry of entries) {
    const suffixMatch = entry.id.match(effortSuffixRe);
    const effort = suffixMatch ? suffixMatch[1].toLowerCase() : 'fixed';
    const baseId = suffixMatch ? entry.id.replace(effortSuffixRe, '') : entry.id;
    const baseLabel = entry.label
      .replace(/\s*\((Low|Medium|High|XHigh|Extra|Max)\)\s*$/i, '')
      .trim();

    if (!grouped.has(baseId)) {
      grouped.set(baseId, {
        baseId,
        displayName: baseLabel,
        adjustable: effort !== 'fixed',
        efforts: [],
        variantIds: {},
      });
    }
    const group = grouped.get(baseId);
    if (effort !== 'fixed') {
      const uiTier = effort === 'xhigh' ? 'extra' : effort;
      if (!group.efforts.includes(uiTier)) group.efforts.push(uiTier);
      group.variantIds[uiTier] = entry.id;
    } else {
      group.variantIds.fixed = entry.id;
    }
  }

  return { rawCount: entries.length, rawEntries: entries, models: Array.from(grouped.values()) };
}

function runModels(homeDir) {
  return new Promise((resolve, reject) => {
    const env = homeDir ? { ...process.env, HOME: homeDir } : { ...process.env };
    const child = spawn(AGY_BIN, ['models'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`agy models exited ${code}: ${(stderr || stdout).trim()}`));
        return;
      }
      resolve(stdout);
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const homeIdx = process.argv.indexOf('--home');
  const homeDir = homeIdx !== -1 ? process.argv[homeIdx + 1] : undefined;
  runModels(homeDir)
    .then((out) => {
      const parsed = parseAgyModelsOutput(out);
      if (parsed.rawCount === 0) {
        throw new Error('Parsed 0 models from agy models output');
      }
      console.log(JSON.stringify(parsed, null, 2));
    })
    .catch((err) => {
      console.error('FAIL:', err.message);
      process.exit(1);
    });
}
