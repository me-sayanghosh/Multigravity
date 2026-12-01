import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_IGNORE_PATTERNS } from '../db/repositories.js';

export interface IgnoreRule {
  raw: string;
  dirOnly: boolean;
  regex: RegExp;
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '___DOUBLE_STAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/___DOUBLE_STAR___/g, '.*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}$`);
}

export function compileIgnorePatterns(patterns: readonly string[]): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const rawEntry of patterns) {
    const trimmed = rawEntry.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const dirOnly = trimmed.endsWith('/');
    const normalized = trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!normalized) continue;

    const regex = normalized.includes('/') ? globToRegex(normalized) : globToRegex(normalized);

    rules.push({ raw: trimmed, dirOnly, regex });
  }
  return rules;
}

export const DEFAULT_SCAN_CACHE_IGNORES: readonly string[] = [
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  '.svelte-kit',
  '.parcel-cache',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'target',
];

export function loadFolderIgnoreRules(
  folderPath: string,
  taskPatterns: readonly string[] = DEFAULT_IGNORE_PATTERNS
): IgnoreRule[] {
  const combined = [...DEFAULT_IGNORE_PATTERNS, ...DEFAULT_SCAN_CACHE_IGNORES, ...taskPatterns];
  const gitignorePath = path.join(folderPath, '.gitignore');
  try {
    if (fs.existsSync(gitignorePath)) {
      const stat = fs.statSync(gitignorePath);
      if (stat.isFile()) {
        const lines = fs.readFileSync(gitignorePath, 'utf8').split(/\r?\n/);
        combined.push(...lines);
      }
    }
  } catch {
    // Ignore unreadable .gitignore or permission-restricted entries so any folder can open
  }
  return compileIgnorePatterns(Array.from(new Set(combined)));
}

export function isPathIgnored(
  relativePosixPath: string,
  isDirectory: boolean,
  rules: readonly IgnoreRule[]
): boolean {
  const clean = relativePosixPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!clean) return false;
  const segments = clean.split('/');

  for (const rule of rules) {
    if (rule.raw.includes('/')) {
      if (rule.regex.test(clean)) return true;
      // Check if any parent directory prefix matches a path rule
      let prefix = '';
      for (let i = 0; i < segments.length - 1; i++) {
        prefix = prefix ? `${prefix}/${segments[i]}` : (segments[i] ?? '');
        if (rule.regex.test(prefix)) return true;
      }
      continue;
    }

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]!;
      const segIsDir = i < segments.length - 1 || isDirectory;
      if (rule.dirOnly && !segIsDir) continue;
      if (rule.regex.test(seg)) return true;
    }
  }

  return false;
}

export function isPathWithinRoots(targetPath: string, allowedRoots: readonly string[]): boolean {
  const resolvedTarget = path.resolve(targetPath);
  return allowedRoots.some((root) => {
    const resolvedRoot = path.resolve(root);
    const rel = path.relative(resolvedRoot, resolvedTarget);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  });
}
