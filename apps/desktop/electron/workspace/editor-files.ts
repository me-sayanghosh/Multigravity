import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  WorkspaceEditorFileItem,
  WorkspaceFileSuggestion,
  WorkspaceRoot,
} from '@multigravity/shared';
import { isPathIgnored, loadFolderIgnoreRules } from './ignore-policy.js';

const MAX_EDITABLE_FILE_BYTES = 512 * 1024;

function getEffectiveRootDir(root: WorkspaceRoot): string {
  return root.mode === 'editable' && root.worktreePath ? root.worktreePath : root.folderPath;
}

function resolveContainedFile(
  roots: readonly WorkspaceRoot[],
  rootFolderPath: string,
  relativePath: string
): { root: WorkspaceRoot; baseDir: string; targetPath: string } {
  const normalizedTargetRoot = path.resolve(rootFolderPath);
  const root = roots.find(
    (r) =>
      path.resolve(r.folderPath) === normalizedTargetRoot ||
      path.resolve(getEffectiveRootDir(r)) === normalizedTargetRoot
  );
  if (!root) {
    throw new Error(`Folder is not attached to this task: ${rootFolderPath}`);
  }

  const baseDir = path.resolve(getEffectiveRootDir(root));
  const resolved = path.resolve(baseDir, relativePath);
  const rel = path.relative(baseDir, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path escapes attached workspace root boundary: ${relativePath}`);
  }

  return { root, baseDir, targetPath: resolved };
}

export async function listTaskWorkspaceFiles(
  roots: readonly WorkspaceRoot[],
  maxFiles = 500
): Promise<WorkspaceEditorFileItem[]> {
  const results: WorkspaceEditorFileItem[] = [];

  for (const root of roots) {
    const baseDir = path.resolve(getEffectiveRootDir(root));
    const rules = loadFolderIgnoreRules(baseDir, root.ignorePatterns);
    const readOnly = root.mode !== 'editable';

    const walk = async (dir: string): Promise<void> => {
      if (results.length >= maxFiles) return;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (results.length >= maxFiles) break;
        const fullPath = path.join(dir, entry.name);
        const relPosix = path.relative(baseDir, fullPath).replace(/\\/g, '/');
        if (entry.name === '.git' || isPathIgnored(relPosix, entry.isDirectory(), rules)) {
          continue;
        }
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else if (entry.isFile()) {
          results.push({
            id: `${baseDir}::${relPosix}`,
            rootFolderPath: baseDir,
            relativePath: relPosix,
            readOnly,
          });
        }
      }
    };

    await walk(baseDir);
  }

  return results;
}

export async function listFoldersSuggestions(
  folderPaths: readonly string[],
  maxFiles = 400
): Promise<WorkspaceFileSuggestion[]> {
  const results: WorkspaceFileSuggestion[] = [];
  const seenRoots = new Set<string>();

  for (const folderPath of folderPaths) {
    if (!folderPath) continue;
    const baseDir = path.resolve(folderPath);
    if (seenRoots.has(baseDir)) continue;
    seenRoots.add(baseDir);

    const rules = loadFolderIgnoreRules(baseDir, []);
    const walk = async (dir: string): Promise<void> => {
      if (results.length >= maxFiles) return;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (results.length >= maxFiles) break;
        if (entry.isSymbolicLink()) continue;
        const fullPath = path.join(dir, entry.name);
        const relPosix = path.relative(baseDir, fullPath).replace(/\\/g, '/');
        if (entry.name === '.git' || isPathIgnored(relPosix, entry.isDirectory(), rules)) {
          continue;
        }
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else if (entry.isFile()) {
          results.push({
            id: `${baseDir}::${relPosix}`,
            rootFolderPath: baseDir,
            relativePath: relPosix,
            fullPath,
          });
        }
      }
    };

    await walk(baseDir);
  }

  return results;
}

export async function readTaskWorkspaceFile(
  roots: readonly WorkspaceRoot[],
  rootFolderPath: string,
  relativePath: string
): Promise<string> {
  const { targetPath } = resolveContainedFile(roots, rootFolderPath, relativePath);
  const stat = await fs.stat(targetPath);
  if (stat.size > MAX_EDITABLE_FILE_BYTES) {
    throw new Error(`File exceeds ${MAX_EDITABLE_FILE_BYTES} bytes inline editor limit.`);
  }
  return fs.readFile(targetPath, 'utf8');
}

export async function writeTaskWorkspaceFile(
  roots: readonly WorkspaceRoot[],
  rootFolderPath: string,
  relativePath: string,
  content: string
): Promise<void> {
  const { root, targetPath } = resolveContainedFile(roots, rootFolderPath, relativePath);
  if (root.mode !== 'editable') {
    throw new Error(`Read-only lock: cannot modify file in reference folder (${relativePath}).`);
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, content, 'utf8');
}
