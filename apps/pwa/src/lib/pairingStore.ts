import {
  createPairingProof,
  deriveDirectionalKeys,
  generateEcdhKeyPair,
  generateSigningKeyPair,
  parsePairingUrl,
  ReplayWindow,
  type DirectionalSessionKeys,
  type ExportedKeyPair,
  type PairingProofPayload,
} from '@multigravity/crypto';

export interface StoredPairingRecord {
  mobileId: string;
  deviceLabel: string;
  relayUrl: string;
  roomId: string;
  desktopId: string;
  desktopX25519Pub: string;
  desktopEd25519Pub: string;
  mobileX25519: ExportedKeyPair;
  mobileSigning: ExportedKeyPair;
  pairToken: string;
  pairedAt: number;
  sessionExpiresAt: number;
  pairConfirmed?: boolean;
}

export interface KeyValueStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const PAIRING_STORAGE_KEY = 'mg_active_pairing_v1';
const IDB_NAME = 'multigravity-pwa';
const IDB_STORE = 'pairing';

export function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    async get(key) {
      return map.get(key) ?? null;
    },
    async set(key, value) {
      map.set(key, value);
    },
    async remove(key) {
      map.delete(key);
    },
  };
}

export function createBrowserStorage(): KeyValueStorage {
  if (typeof indexedDB !== 'undefined') {
    const openDb = () =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });

    return {
      async get(key) {
        const db = await openDb();
        return new Promise<string | null>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
          req.onerror = () => reject(req.error);
        });
      },
      async set(key, value) {
        const db = await openDb();
        return new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          const req = tx.objectStore(IDB_STORE).put(value, key);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      },
      async remove(key) {
        const db = await openDb();
        return new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          const req = tx.objectStore(IDB_STORE).delete(key);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      },
    };
  }

  if (typeof globalThis.localStorage !== 'undefined') {
    return {
      async get(key) {
        return globalThis.localStorage.getItem(key);
      },
      async set(key, value) {
        globalThis.localStorage.setItem(key, value);
      },
      async remove(key) {
        globalThis.localStorage.removeItem(key);
      },
    };
  }

  return createMemoryStorage();
}

export function clearUrlFragment(): void {
  if (typeof window !== 'undefined' && window.location.hash && window.history?.replaceState) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
}

export async function ingestPairingUrl(params: {
  url: string;
  deviceLabel?: string;
  storage?: KeyValueStorage;
  now?: number;
  sessionTtlMs?: number;
}): Promise<{
  record: StoredPairingRecord;
  proof: PairingProofPayload;
  keys: DirectionalSessionKeys;
}> {
  const now = params.now ?? Date.now();
  const bundle = parsePairingUrl(params.url, now);
  const storage = params.storage ?? createBrowserStorage();

  const [mobileX25519, mobileSigning] = await Promise.all([
    generateEcdhKeyPair(),
    generateSigningKeyPair(),
  ]);
  const mobileId = `mobile-${globalThis.crypto.randomUUID()}`;
  const deviceLabel = (params.deviceLabel ?? 'Mobile Browser').trim() || 'Mobile Browser';

  const keys = await deriveDirectionalKeys({
    roomId: bundle.roomId,
    myPrivateKeyPkcs8B64: mobileX25519.privateKeyPkcs8B64,
    myPublicKeyB64: mobileX25519.publicKeyB64,
    peerPublicKeyB64: bundle.desktopX25519Pub,
  });

  const proof = await createPairingProof({
    roomId: bundle.roomId,
    desktopId: bundle.desktopId,
    mobileId,
    deviceLabel,
    mobileX25519Pub: mobileX25519.publicKeyB64,
    mobileEd25519Pub: mobileSigning.publicKeyB64,
    mobileEd25519Priv: mobileSigning.privateKeyPkcs8B64,
    pairToken: bundle.pairToken,
  });

  const record: StoredPairingRecord = {
    mobileId,
    deviceLabel,
    relayUrl: bundle.relayUrl,
    roomId: bundle.roomId,
    desktopId: bundle.desktopId,
    desktopX25519Pub: bundle.desktopX25519Pub,
    desktopEd25519Pub: bundle.desktopEd25519Pub,
    mobileX25519,
    mobileSigning,
    pairToken: bundle.pairToken,
    pairedAt: now,
    sessionExpiresAt: now + (params.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000),
  };

  await storage.set(PAIRING_STORAGE_KEY, JSON.stringify(record));
  return { record, proof, keys };
}

export async function loadStoredPairingRecord(
  storage: KeyValueStorage = createBrowserStorage()
): Promise<StoredPairingRecord | null> {
  const raw = await storage.get(PAIRING_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredPairingRecord;
  } catch {
    return null;
  }
}

export async function loadPairingSession(
  storage: KeyValueStorage = createBrowserStorage(),
  now = Date.now()
): Promise<{
  record: StoredPairingRecord;
  keys: DirectionalSessionKeys;
  replay: ReplayWindow;
} | null> {
  const record = await loadStoredPairingRecord(storage);
  if (!record) return null;
  // Reject stale sessions — do not expose crypto keys after expiry.
  if (now > record.sessionExpiresAt) return null;
  const keys = await deriveDirectionalKeys({
    roomId: record.roomId,
    myPrivateKeyPkcs8B64: record.mobileX25519.privateKeyPkcs8B64,
    myPublicKeyB64: record.mobileX25519.publicKeyB64,
    peerPublicKeyB64: record.desktopX25519Pub,
  });
  return { record, keys, replay: new ReplayWindow(64) };
}

export async function savePairingRecord(
  record: StoredPairingRecord,
  storage: KeyValueStorage = createBrowserStorage()
): Promise<void> {
  await storage.set(PAIRING_STORAGE_KEY, JSON.stringify(record));
}

export async function clearPairingSession(
  storage: KeyValueStorage = createBrowserStorage()
): Promise<void> {
  // Remove both the pairing record and the auth config so a re-paired
  // device always starts the PIN/passkey setup flow from scratch.
  await Promise.all([storage.remove(PAIRING_STORAGE_KEY), storage.remove('mg_pwa_auth_v1')]);
}
