import fs from 'node:fs/promises';
import path from 'node:path';
import type { FolderScanResult } from '@multigravity/shared';
import { isPathIgnored, loadFolderIgnoreRules } from './ignore-policy.js';

export const DEFAULT_MAX_FILES_WARN = 25000;
export const DEFAULT_MAX_BYTES_WARN = 500 * 1024 * 1024;
export const DEFAULT_SCAN_CAP_FILES = 50000;

export interface FolderScannerOptions {
  maxFilesWarn?: number;
  maxBytesWarn?: number;
  scanCapFiles?: number;
}

export async function scanFolderStats(
  folderPath: string,
  ignorePatterns: readonly string[] = [],
  options: FolderScannerOptions = {}
): Promise<FolderScanResult> {
  const maxFilesWarn = options.maxFilesWarn ?? DEFAULT_MAX_FILES_WARN;
  const maxBytesWarn = options.maxBytesWarn ?? DEFAULT_MAX_BYTES_WARN;
  const scanCapFiles = options.scanCapFiles ?? DEFAULT_SCAN_CAP_FILES;

  const resolvedRoot = path.resolve(folderPath);
  const rules = loadFolderIgnoreRules(resolvedRoot, ignorePatterns);

  let fileCount = 0;
  let totalBytes = 0;
  let truncated = false;

  const queue: string[] = [resolvedRoot];
  while (queue.length > 0 && !truncated) {
    const currentDir = queue.shift()!;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');
      const isDir = entry.isDirectory();

      if (isPathIgnored(relPosix, isDir, rules)) {
        continue;
      }

      if (isDir) {
        queue.push(fullPath);
      } else if (entry.isFile()) {
        fileCount += 1;
        try {
          const st = await fs.stat(fullPath);
          totalBytes += st.size;
        } catch {
          // ignore transient unreadable file
        }
        if (fileCount >= scanCapFiles) {
          truncated = true;
          break;
        }
      }
    }
  }

  const reasons: string[] = [];
  if (fileCount >= maxFilesWarn) {
    reasons.push(
      `${fileCount.toLocaleString()} files (threshold ${maxFilesWarn.toLocaleString()})`
    );
  }
  if (totalBytes >= maxBytesWarn) {
    const mb = (totalBytes / (1024 * 1024)).toFixed(1);
    const limitMb = (maxBytesWarn / (1024 * 1024)).toFixed(0);
    reasons.push(`${mb} MB (threshold ${limitMb} MB)`);
  }

  return {
    folderPath: resolvedRoot,
    fileCount,
    totalBytes,
    truncated,
    exceedsWarningThreshold: reasons.length > 0,
    warningReason: reasons.length > 0 ? `Large folder: ${reasons.join(', ')}` : undefined,
  };
}
