import {
  concatBytes,
  constantTimeEqual,
  fromBase64Url,
  randomBytes,
  toArrayBuffer,
  toBase64Url,
  utf8Encode,
} from '@multigravity/crypto';
import {
  createBrowserStorage,
  type KeyValueStorage,
  type StoredPairingRecord,
} from './pairingStore';

export type AuthGateStatus = 'unpaired' | 'expired' | 'needs_setup' | 'locked' | 'unlocked';

export interface StoredAuthConfig {
  pinSaltB64: string;
  pinHashB64: string;
  passkeyCredentialIdB64: string | null;
  idleLockMs: number;
}

export interface WebAuthnDriver {
  isSupported(): boolean;
  createPasskey(mobileId: string, label: string): Promise<string>;
  verifyPasskey(credentialIdB64: string): Promise<boolean>;
}

const AUTH_STORAGE_KEY = 'mg_pwa_auth_v1';
export const DEFAULT_IDLE_LOCK_MS = 5 * 60_000;

async function hashPin(pin: string, saltB64: string): Promise<string> {
  const input = concatBytes(fromBase64Url(saltB64), utf8Encode(pin));
  const digest = new Uint8Array(
    await globalThis.crypto.subtle.digest('SHA-256', toArrayBuffer(input))
  );
  return toBase64Url(digest);
}

export function createBrowserWebAuthnDriver(): WebAuthnDriver {
  return {
    isSupported() {
      return (
        typeof window !== 'undefined' &&
        typeof window.PublicKeyCredential !== 'undefined' &&
        Boolean(navigator.credentials?.create) &&
        Boolean(navigator.credentials?.get)
      );
    },
    async createPasskey(mobileId: string, label: string): Promise<string> {
      const challenge = randomBytes(32);
      const userId = utf8Encode(mobileId);
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: toArrayBuffer(challenge),
          rp: { name: 'Multi-Gravity Remote' },
          user: {
            id: toArrayBuffer(userId),
            name: label,
            displayName: label,
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { userVerification: 'required' },
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;

      if (!cred) {
        throw new Error('Passkey enrollment cancelled.');
      }
      return toBase64Url(new Uint8Array(cred.rawId));
    },
    async verifyPasskey(credentialIdB64: string): Promise<boolean> {
      const challenge = randomBytes(32);
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: toArrayBuffer(challenge),
          allowCredentials: [
            {
              type: 'public-key',
              id: toArrayBuffer(fromBase64Url(credentialIdB64)),
            },
          ],
          userVerification: 'required',
          timeout: 60_000,
        },
      });
      return Boolean(assertion);
    },
  };
}

export function isSessionExpired(
  record: Pick<StoredPairingRecord, 'sessionExpiresAt'> | null,
  now = Date.now()
): boolean {
  if (!record) return false;
  return now > record.sessionExpiresAt;
}

export class PwaAuthManager {
  private readonly storage: KeyValueStorage;
  private readonly webAuthn: WebAuthnDriver;
  private config: StoredAuthConfig | null = null;
  private unlocked = false;
  private lastActivityAt = Date.now();
  private failedPinAttempts = 0;

  constructor(options?: { storage?: KeyValueStorage; webAuthn?: WebAuthnDriver }) {
    this.storage = options?.storage ?? createBrowserStorage();
    this.webAuthn = options?.webAuthn ?? createBrowserWebAuthnDriver();
  }

  async init(): Promise<void> {
    const raw = await this.storage.get(AUTH_STORAGE_KEY);
    this.config = raw ? (JSON.parse(raw) as StoredAuthConfig) : null;
    this.unlocked = false;
  }

  getStatus(record: StoredPairingRecord | null, now = Date.now()): AuthGateStatus {
    if (!record) return 'unpaired';
    if (isSessionExpired(record, now)) {
      this.unlocked = false;
      return 'expired';
    }
    if (!this.config) return 'needs_setup';
    if (this.unlocked && now - this.lastActivityAt > this.config.idleLockMs) {
      this.unlocked = false;
    }
    return this.unlocked ? 'unlocked' : 'locked';
  }

  hasPasskey(): boolean {
    return Boolean(this.config?.passkeyCredentialIdB64);
  }

  canEnrollPasskey(): boolean {
    return this.webAuthn.isSupported();
  }

  getFailedAttempts(): number {
    return this.failedPinAttempts;
  }

  recordActivity(now = Date.now()): void {
    this.lastActivityAt = now;
  }

  lock(): void {
    this.unlocked = false;
  }

  async configurePin(
    pin: string,
    idleLockMs = DEFAULT_IDLE_LOCK_MS,
    now = Date.now()
  ): Promise<void> {
    if (!/^\d{4,12}$/.test(pin)) {
      throw new Error('PIN must be 4 to 12 digits.');
    }
    const saltB64 = toBase64Url(randomBytes(16));
    const pinHashB64 = await hashPin(pin, saltB64);
    this.config = {
      pinSaltB64: saltB64,
      pinHashB64,
      passkeyCredentialIdB64: this.config?.passkeyCredentialIdB64 ?? null,
      idleLockMs,
    };
    await this.storage.set(AUTH_STORAGE_KEY, JSON.stringify(this.config));
    this.unlocked = true;
    this.lastActivityAt = now;
    this.failedPinAttempts = 0;
  }

  async enrollPasskey(record: StoredPairingRecord): Promise<void> {
    if (!this.config) {
      throw new Error('Set up a backup PIN before enrolling a Passkey.');
    }
    const credId = await this.webAuthn.createPasskey(record.mobileId, record.deviceLabel);
    this.config = {
      ...this.config,
      passkeyCredentialIdB64: credId,
    };
    await this.storage.set(AUTH_STORAGE_KEY, JSON.stringify(this.config));
  }

  async unlockWithPin(
    pin: string,
    record: StoredPairingRecord | null,
    now = Date.now()
  ): Promise<boolean> {
    if (!record || isSessionExpired(record, now) || !this.config) {
      this.unlocked = false;
      return false;
    }
    const candidateHash = await hashPin(pin, this.config.pinSaltB64);
    const ok = constantTimeEqual(
      fromBase64Url(candidateHash),
      fromBase64Url(this.config.pinHashB64)
    );
    if (!ok) {
      this.failedPinAttempts += 1;
      return false;
    }
    this.failedPinAttempts = 0;
    this.unlocked = true;
    this.lastActivityAt = now;
    return true;
  }

  async unlockWithPasskey(record: StoredPairingRecord | null, now = Date.now()): Promise<boolean> {
    if (
      !record ||
      isSessionExpired(record, now) ||
      !this.config?.passkeyCredentialIdB64 ||
      !this.webAuthn.isSupported()
    ) {
      return false;
    }
    const ok = await this.webAuthn.verifyPasskey(this.config.passkeyCredentialIdB64);
    if (ok) {
      this.unlocked = true;
      this.lastActivityAt = now;
      this.failedPinAttempts = 0;
    }
    return ok;
  }

  assertDataAccessAllowed(record: StoredPairingRecord | null, now = Date.now()): void {
    const status = this.getStatus(record, now);
    if (status !== 'unlocked') {
      throw new Error(`Remote data access blocked while auth state is "${status}".`);
    }
  }

  async clearAuth(): Promise<void> {
    this.config = null;
    this.unlocked = false;
    this.failedPinAttempts = 0;
    await this.storage.remove(AUTH_STORAGE_KEY);
  }
}
