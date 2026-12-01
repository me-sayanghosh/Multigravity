import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanFolderStats } from './folder-scanner.js';

describe('Folder size & file-count scanner', () => {
  it('excludes ignored folders and triggers large-folder warning when threshold crossed', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-scan-'));
    try {
      fs.mkdirSync(path.join(root, 'src'));
      fs.mkdirSync(path.join(root, 'node_modules', 'pkg'), { recursive: true });
      fs.writeFileSync(path.join(root, 'src', 'a.ts'), 'const a = 1;\n');
      fs.writeFileSync(path.join(root, 'src', 'b.ts'), 'const b = 2;\n');
      fs.writeFileSync(path.join(root, 'node_modules', 'pkg', 'big.js'), 'x'.repeat(2000));

      const normal = await scanFolderStats(root, [], { maxFilesWarn: 10, maxBytesWarn: 1024 });
      expect(normal.fileCount).toBe(2);
      expect(normal.exceedsWarningThreshold).toBe(false);

      const warned = await scanFolderStats(root, [], { maxFilesWarn: 2, maxBytesWarn: 1024 });
      expect(warned.exceedsWarningThreshold).toBe(true);
      expect(warned.warningReason).toContain('Large folder');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('ignores Next/Turbo/Python build caches and does not warn for normal 55MB projects', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-scan-55mb-'));
    try {
      fs.mkdirSync(path.join(root, '.next', 'cache'), { recursive: true });
      fs.mkdirSync(path.join(root, '.venv', 'lib'), { recursive: true });
      fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(root, '.next', 'cache', 'bundle.js'), 'x'.repeat(4096));
      fs.writeFileSync(path.join(root, '.venv', 'lib', 'mod.py'), 'x'.repeat(4096));

      // Create a sparse 55 MB asset file to simulate real projects without allocating 55 MB on disk
      const fd = fs.openSync(path.join(root, 'assets', 'hero.bin'), 'w');
      fs.ftruncateSync(fd, 55 * 1024 * 1024);
      fs.closeSync(fd);

      const res = await scanFolderStats(root);
      expect(res.fileCount).toBe(1);
      expect(res.exceedsWarningThreshold).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
