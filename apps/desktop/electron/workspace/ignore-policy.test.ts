import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPathIgnored, isPathWithinRoots, loadFolderIgnoreRules } from './ignore-policy.js';

describe('Workspace ignore policy and boundary guardrails (FR7)', () => {
  it('merges .gitignore with per-task ignore patterns and excludes matched files/dirs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ignore-'));
    try {
      fs.writeFileSync(path.join(root, '.gitignore'), '*.log\ncoverage/\n# comment\n');
      const rules = loadFolderIgnoreRules(root, ['dist', '*.pdf']);

      expect(isPathIgnored('node_modules/react/index.js', false, rules)).toBe(true);
      expect(isPathIgnored('dist/main.js', false, rules)).toBe(true);
      expect(isPathIgnored('debug.log', false, rules)).toBe(true);
      expect(isPathIgnored('coverage/lcov.info', false, rules)).toBe(true);
      expect(isPathIgnored('spec.pdf', false, rules)).toBe(true);
      expect(isPathIgnored('src/index.ts', false, rules)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('enforces allowed workspace root boundaries against path traversal', () => {
    const roots = ['/workspace/repo-a', '/workspace/docs'];
    expect(isPathWithinRoots('/workspace/repo-a/src/app.ts', roots)).toBe(true);
    expect(isPathWithinRoots('/workspace/docs/spec.md', roots)).toBe(true);
    expect(isPathWithinRoots('/workspace/repo-a/../secret.txt', roots)).toBe(false);
    expect(isPathWithinRoots('/etc/passwd', roots)).toBe(false);
  });

  it('safely handles directory named .gitignore or missing folders without throwing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ignore-dir-'));
    try {
      fs.mkdirSync(path.join(root, '.gitignore'));
      const rules = loadFolderIgnoreRules(root, ['node_modules']);
      expect(isPathIgnored('.next/static/chunk.js', false, rules)).toBe(true);
      expect(isPathIgnored('src/main.tsx', false, rules)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
