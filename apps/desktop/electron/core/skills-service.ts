import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { InstalledSkill } from '@multigravity/shared';

const execFileAsync = promisify(execFile);

const SKILL_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_SKILLS_PER_INSTALL = 50;
const MAX_SKILL_BYTES = 25 * 1024 * 1024;
const MAX_SCAN_DEPTH = 4;
const SKIP_DIRS = new Set(['.git', 'node_modules', '.github']);

export interface GithubSource {
  repoUrl: string;
  /** Branch or tag taken from /tree/<ref>/ or /blob/<ref>/ (first path segment). */
  ref?: string;
  /** Sub-folder inside the repository that holds the skill(s). */
  subPath: string;
}

/** Accepts github.com repo, /tree/ and /blob/ links (with or without scheme). */
export function parseGithubSkillUrl(input: string): GithubSource {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('Paste a GitHub link to a skill or skills repository.');
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error('That does not look like a valid link.');
  }
  if (url.protocol !== 'https:' || !/^(www\.)?github\.com$/i.test(url.hostname)) {
    throw new Error('Only https://github.com links are supported.');
  }
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const [owner, rawRepo, kind, ref, ...rest] = parts;
  const repo = rawRepo?.replace(/\.git$/i, '');
  const safe = /^[A-Za-z0-9_.-]+$/;
  if (!owner || !repo || !safe.test(owner) || !safe.test(repo)) {
    throw new Error('Use a link like https://github.com/owner/repo.');
  }
  const base: GithubSource = { repoUrl: `https://github.com/${owner}/${repo}.git`, subPath: '' };
  if ((kind === 'tree' || kind === 'blob') && ref) {
    let subPath = rest.join('/');
    if (kind === 'blob' && /(^|\/)SKILL\.md$/i.test(subPath)) {
      subPath = subPath.split('/').slice(0, -1).join('/');
    }
    if (subPath.split('/').includes('..')) throw new Error('Invalid path in link.');
    return { ...base, ref, subPath };
  }
  return base;
}

/** Reads `name` / `description` from the YAML frontmatter of a SKILL.md. */
export function parseSkillFrontmatter(markdown: string): { name?: string; description?: string } {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match?.[1]) return {};
  const lines = match[1].split(/\r?\n/);
  const out: { name?: string; description?: string } = {};
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i]!.match(/^(name|description):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1] as 'name' | 'description';
    let value = (kv[2] ?? '').trim();
    if (/^[>|][+-]?$/.test(value)) {
      const block: string[] = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) {
        block.push(lines[++i]!.trim());
      }
      value = block.join(' ');
    }
    out[key] = value.replace(/^["']|["']$/g, '').trim();
  }
  return out;
}

function directorySize(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? directorySize(full) : fs.statSync(full).size;
  }
  return total;
}

function findSkillDirs(root: string, depth = 0): string[] {
  if (fs.existsSync(path.join(root, 'SKILL.md'))) return [root];
  if (depth >= MAX_SCAN_DEPTH) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue;
    found.push(...findSkillDirs(path.join(root, entry.name), depth + 1));
  }
  return found;
}

export type RepoCloner = (source: GithubSource, destDir: string) => Promise<void>;

export const cloneWithGit: RepoCloner = async (source, destDir) => {
  const args = ['clone', '--depth', '1', '--single-branch', '--no-tags'];
  if (source.ref) args.push('--branch', source.ref);
  args.push('--', source.repoUrl, destDir);
  try {
    await execFileAsync('git', args, {
      timeout: 120_000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/not found|Repository not found|could not read Username/i.test(msg)) {
      throw new Error('Could not access that repository. Is it public and is the link correct?');
    }
    if (/Remote branch .* not found/i.test(msg)) {
      throw new Error(`Branch "${source.ref}" was not found in that repository.`);
    }
    throw new Error(`Could not download the repository: ${msg.split('\n')[0]}`);
  }
};

interface SkillIndexEntry {
  sourceUrl: string;
  installedAt: number;
}

/**
 * Account-independent skill library. Skills live once under `<dataDir>/skills` and every account
 * profile is pointed at that directory through its own `~/.gemini/config/skills.json`, so a skill
 * installed once is usable by every signed-in account (present and future).
 */
export class SkillsService {
  readonly skillsDir: string;
  private readonly indexPath: string;

  constructor(
    dataDir: string,
    private readonly clone: RepoCloner = cloneWithGit
  ) {
    this.skillsDir = path.join(dataDir, 'skills');
    this.indexPath = path.join(dataDir, 'skills-index.json');
    fs.mkdirSync(this.skillsDir, { recursive: true });
  }

  private readIndex(): Record<string, SkillIndexEntry> {
    try {
      return JSON.parse(fs.readFileSync(this.indexPath, 'utf8')) as Record<string, SkillIndexEntry>;
    } catch {
      return {};
    }
  }

  private writeIndex(index: Record<string, SkillIndexEntry>): void {
    fs.writeFileSync(this.indexPath, JSON.stringify(index, null, 2));
  }

  list(): InstalledSkill[] {
    const index = this.readIndex();
    const skills: InstalledSkill[] = [];
    for (const entry of fs.readdirSync(this.skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillFile = path.join(this.skillsDir, entry.name, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;
      const meta = parseSkillFrontmatter(fs.readFileSync(skillFile, 'utf8'));
      const known = index[entry.name];
      skills.push({
        name: entry.name,
        description: meta.description ?? '',
        sourceUrl: known?.sourceUrl ?? null,
        installedAt: known?.installedAt ?? fs.statSync(skillFile).mtimeMs,
        path: path.join(this.skillsDir, entry.name),
      });
    }
    return skills.sort((a, b) => a.name.localeCompare(b.name));
  }

  async installFromGithub(link: string): Promise<InstalledSkill[]> {
    const source = parseGithubSkillUrl(link);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-skill-'));
    const repoDir = path.join(tmp, 'repo');
    try {
      await this.clone(source, repoDir);
      const scanRoot = path.resolve(repoDir, source.subPath);
      if (!scanRoot.startsWith(path.resolve(repoDir)) || !fs.existsSync(scanRoot)) {
        throw new Error('The folder in that link was not found in the repository.');
      }
      const dirs = findSkillDirs(scanRoot);
      if (dirs.length === 0) {
        throw new Error('No SKILL.md found in that link. A skill is a folder containing SKILL.md.');
      }
      if (dirs.length > MAX_SKILLS_PER_INSTALL) {
        throw new Error(
          `Found ${dirs.length} skills; link to a smaller folder (max ${MAX_SKILLS_PER_INSTALL}).`
        );
      }

      const index = this.readIndex();
      const installed: string[] = [];
      for (const dir of dirs) {
        const meta = parseSkillFrontmatter(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
        const name = (meta.name || path.basename(dir)).trim().toLowerCase();
        if (!SKILL_NAME_RE.test(name)) {
          throw new Error(`Skill name "${name}" is invalid (use letters, digits, - . _).`);
        }
        if (directorySize(dir) > MAX_SKILL_BYTES) {
          throw new Error(`Skill "${name}" is larger than 25 MB.`);
        }
        const dest = path.join(this.skillsDir, name);
        fs.rmSync(dest, { recursive: true, force: true });
        fs.cpSync(dir, dest, {
          recursive: true,
          filter: (src) => {
            const base = path.basename(src);
            return base !== '.git' && !fs.lstatSync(src).isSymbolicLink();
          },
        });
        index[name] = { sourceUrl: link.trim(), installedAt: Date.now() };
        installed.push(name);
      }
      this.writeIndex(index);
      return this.list().filter((s) => installed.includes(s.name));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  remove(name: string): void {
    if (!SKILL_NAME_RE.test(name)) throw new Error('Invalid skill name.');
    fs.rmSync(path.join(this.skillsDir, name), { recursive: true, force: true });
    const index = this.readIndex();
    delete index[name];
    this.writeIndex(index);
  }

  /** Points one account profile at the shared library (idempotent, cheap). */
  syncProfile(profileFolder: string): void {
    const configDir = path.join(profileFolder, '.gemini', 'config');
    fs.mkdirSync(configDir, { recursive: true });
    const target = path.join(configDir, 'skills.json');
    const next = JSON.stringify({ entries: [{ path: this.skillsDir }] }, null, 2);
    try {
      if (fs.readFileSync(target, 'utf8') === next) return;
    } catch {
      // missing file: write below
    }
    fs.writeFileSync(target, next);
  }
}
