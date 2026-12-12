import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { MarketplacePlugin } from '@multigravity/shared';

const execFileAsync = promisify(execFile);

const ALLOWED_ARCHIVE_HOSTS = new Set(['www.gstatic.com']);
const MAX_ARCHIVE_BYTES = 60 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60_000;

interface RawEntry {
  name?: unknown;
  displayName?: unknown;
  version?: unknown;
  description?: unknown;
  logo?: unknown;
  author?: { name?: unknown } | unknown;
  homepage?: unknown;
  keywords?: unknown;
  suggestedPrompts?: unknown;
  source?: { type?: unknown; url?: unknown; sha256?: unknown };
}

export interface CatalogArchive {
  url: string;
  sha256: string;
}

interface CatalogRecord {
  plugin: MarketplacePlugin;
  archive: CatalogArchive | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

/** Logos are fetched by the renderer, so only the allow-listed Google static host is kept. */
function safeLogo(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && ALLOWED_ARCHIVE_HOSTS.has(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Groups a plugin under a marketplace section (heuristic — the catalog has no categories). */
export function categorize(marketplace: string, name: string, keywords: string[]): string {
  const hay = [name, ...keywords].join(' ').toLowerCase();
  if (
    /^(g(docs|drive|mail|sheets|slides|calendar)|google[-_ ]?(docs|drive|sheets|slides|calendar|workspace))/.test(
      name
    )
  )
    return 'Google Workspace';
  if (/(chemistry|genomic|biolog|scien|spectrom|protein|literature)/.test(hay))
    return 'Science & Research';
  if (marketplace.includes('partners')) return 'Partners';
  if (/(google|gemini|firebase|flutter|android|chrome|cloud|looker|antigravity|maps)/.test(hay))
    return 'Build with Google';
  return 'More plugins';
}

/** Parses one marketplace.json into catalog records; tolerant of malformed entries. */
export function parseMarketplaceFile(raw: string, fallbackName: string): CatalogRecord[] {
  let doc: { name?: unknown; plugins?: unknown };
  try {
    doc = JSON.parse(raw) as typeof doc;
  } catch {
    return [];
  }
  const marketplace = str(doc.name) ?? fallbackName;
  if (!Array.isArray(doc.plugins)) return [];
  const out: CatalogRecord[] = [];
  for (const entry of doc.plugins as RawEntry[]) {
    const name = str(entry?.name);
    if (!name || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(name)) continue;
    const keywords = strList(entry.keywords);
    const author =
      entry.author && typeof entry.author === 'object'
        ? str((entry.author as { name?: unknown }).name)
        : null;
    const url = str(entry.source?.url);
    const sha256 = str(entry.source?.sha256);
    out.push({
      plugin: {
        id: `${marketplace}/${name}`,
        name,
        displayName: str(entry.displayName) ?? name,
        version: str(entry.version) ?? '',
        description: str(entry.description) ?? '',
        logo: safeLogo(str(entry.logo)),
        marketplace,
        author,
        homepage: str(entry.homepage),
        keywords,
        suggestedPrompts: strList(entry.suggestedPrompts).slice(0, 3),
        category: categorize(marketplace, name, keywords),
      },
      archive:
        entry.source?.type === 'archive' && url && sha256 && /^[a-f0-9]{64}$/i.test(sha256)
          ? { url, sha256: sha256.toLowerCase() }
          : null,
    });
  }
  return out;
}

export function assertAllowedArchiveUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Plugin download link is invalid.');
  }
  if (url.protocol !== 'https:' || !ALLOWED_ARCHIVE_HOSTS.has(url.hostname)) {
    throw new Error(`Refusing to download a plugin from ${url.hostname || 'an unknown host'}.`);
  }
  return url;
}

/** The downloaded package does not match the catalog hash (usually a stale cached catalog). */
export class PluginIntegrityError extends Error {
  constructor(readonly plugin: MarketplacePlugin) {
    super('Downloaded plugin failed its integrity check and was discarded.');
    this.name = 'PluginIntegrityError';
  }
}

export type ArchiveDownloader = (url: URL) => Promise<Buffer>;

const defaultDownloader: ArchiveDownloader = async (url) => {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_ARCHIVE_BYTES) throw new Error('Plugin archive is too large.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_ARCHIVE_BYTES) throw new Error('Plugin archive is too large.');
  return buf;
};

async function extractZip(zipPath: string, destDir: string): Promise<void> {
  if (process.platform === 'win32') {
    await execFileAsync('tar', ['-xf', zipPath, '-C', destDir], { timeout: 60_000 });
    return;
  }
  const { stdout } = await execFileAsync('unzip', ['-Z1', zipPath], {
    timeout: 30_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  for (const entry of stdout.split('\n').filter(Boolean)) {
    if (path.isAbsolute(entry) || entry.split('/').includes('..')) {
      throw new Error('Plugin archive contains unsafe paths.');
    }
  }
  await execFileAsync('unzip', ['-q', '-o', zipPath, '-d', destDir], { timeout: 60_000 });
}

export class PluginCatalog {
  private cache: { at: number; records: CatalogRecord[] } | null = null;

  constructor(
    private readonly catalogDirs: () => string[] = () => [
      path.join(os.homedir(), '.gemini', 'antigravity', 'cache', 'marketplaces'),
    ],
    private readonly download: ArchiveDownloader = defaultDownloader
  ) {}

  private load(): CatalogRecord[] {
    if (this.cache && Date.now() - this.cache.at < 30_000) return this.cache.records;
    const seen = new Map<string, CatalogRecord>();
    for (const dir of this.catalogDirs()) {
      let markets: string[];
      try {
        markets = fs.readdirSync(dir);
      } catch {
        continue;
      }
      for (const market of markets) {
        try {
          const raw = fs.readFileSync(path.join(dir, market, 'marketplace.json'), 'utf8');
          for (const rec of parseMarketplaceFile(raw, market)) {
            if (!seen.has(rec.plugin.id)) seen.set(rec.plugin.id, rec);
          }
        } catch {
          /* marketplace folder without a catalog — skip */
        }
      }
    }
    const records = [...seen.values()].sort((a, b) =>
      a.plugin.displayName.localeCompare(b.plugin.displayName)
    );
    this.cache = { at: Date.now(), records };
    return records;
  }

  list(): MarketplacePlugin[] {
    return this.load().map((r) => r.plugin);
  }

  /**
   * Downloads, verifies (SHA-256) and unpacks a catalog plugin into a temp folder.
   * Caller installs `dir` with `agy plugin install <dir>` and then calls `cleanup`.
   */
  async fetchToTemp(
    id: string
  ): Promise<{ dir: string; plugin: MarketplacePlugin; cleanup: () => void }> {
    const record = this.load().find((r) => r.plugin.id === id);
    if (!record) throw new Error('That plugin is not in the marketplace catalog.');
    if (!record.archive) throw new Error('This plugin has no downloadable package.');
    const url = assertAllowedArchiveUrl(record.archive.url);
    const bytes = await this.download(url);
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== record.archive.sha256) {
      throw new PluginIntegrityError(record.plugin);
    }
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-plugin-'));
    const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
    try {
      const zipPath = path.join(root, 'plugin.zip');
      fs.writeFileSync(zipPath, bytes);
      const dir = path.join(root, record.plugin.name);
      fs.mkdirSync(dir);
      await extractZip(zipPath, dir);
      fs.rmSync(zipPath);
      return { dir, plugin: record.plugin, cleanup };
    } catch (err) {
      cleanup();
      throw err;
    }
  }
}
