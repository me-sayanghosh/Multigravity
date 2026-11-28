import fs from 'node:fs';
import path from 'node:path';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

const SECRET_PATTERNS: readonly RegExp[] = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /ya29\.[A-Za-z0-9\-._]+/g,
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /4\/0[A-Za-z0-9\-_]{20,}/g,
  /([?&](?:code|state|access_token|refresh_token|id_token|api_key|key)=)[^&\s]+/gi,
  /(GEMINI_API_KEY\s*=\s*)[^\s"']+/gi,
];

export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, (...args) => {
      const full = args[0] as string;
      const prefix = typeof args[1] === 'string' && args.length > 3 ? args[1] : '';
      if (prefix) return `${prefix}[REDACTED]`;
      return full.toLowerCase().startsWith('bearer ') ? 'Bearer [REDACTED]' : '[REDACTED]';
    });
  }
  return output;
}

export class ProfileDirectoryManager {
  readonly profilesRoot: string;

  constructor(baseDataDir: string) {
    this.profilesRoot = path.resolve(baseDataDir, 'profiles');
    fs.mkdirSync(this.profilesRoot, { recursive: true, mode: 0o700 });
  }

  resolveProfilePath(accountId: string): string {
    if (!SAFE_ID_RE.test(accountId)) {
      throw new Error(`Invalid accountId for profile directory: ${accountId}`);
    }
    const target = path.resolve(this.profilesRoot, accountId);
    const relative = path.relative(this.profilesRoot, target);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Unsafe profile path resolved for ${accountId}`);
    }
    return target;
  }

  ensureProfileDirectory(accountId: string): string {
    const dir = this.resolveProfilePath(accountId);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (process.platform !== 'win32') {
      fs.chmodSync(dir, 0o700);
    }
    return dir;
  }

  removeProfileDirectory(accountId: string): void {
    const dir = this.resolveProfilePath(accountId);
    fs.rmSync(dir, { recursive: true, force: true });
  }

  listProfileIds(): string[] {
    if (!fs.existsSync(this.profilesRoot)) return [];
    return fs
      .readdirSync(this.profilesRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && SAFE_ID_RE.test(entry.name))
      .map((entry) => entry.name);
  }
}
