import { CryptoError } from './cipher.js';
import { utf8Encode } from './encoding.js';
import { hmacSha256, signMessage, verifyHmacSha256, verifySignature } from './keys.js';

export interface PairingBundle {
  version: 1;
  relayUrl: string;
  roomId: string;
  desktopId: string;
  desktopX25519Pub: string;
  desktopEd25519Pub: string;
  pairToken: string;
  expiresAt: number;
}

export interface PairingProofPayload {
  roomId: string;
  desktopId: string;
  mobileId: string;
  deviceLabel: string;
  mobileX25519Pub: string;
  mobileEd25519Pub: string;
  signature: string;
  hmac: string;
}

export function buildPairingUrl(
  pwaBaseUrl: string,
  bundle: Omit<PairingBundle, 'version'>
): string {
  const base = pwaBaseUrl.replace(/\/$/, '');
  const params = new URLSearchParams({
    v: '1',
    relay: bundle.relayUrl,
    room: bundle.roomId,
    did: bundle.desktopId,
    dk: bundle.desktopX25519Pub,
    dsk: bundle.desktopEd25519Pub,
    pt: bundle.pairToken,
    exp: String(bundle.expiresAt),
  });
  return `${base}/pair#${params.toString()}`;
}

/**
 * Validates that a host/IP belongs to Tailscale CGNAT (100.64.0.0/10),
 * private RFC1918 subnets, loopback, or a `.ts.net` / `.local` hostname,
 * while rejecting wildcard (`0.0.0.0`, `::`) and public routable addresses.
 */
export function isPrivateOrTailscaleHost(hostname: string): boolean {
  const host = hostname
    .replace(/^\[|\]$/g, '')
    .trim()
    .toLowerCase();
  if (!host || host === '0.0.0.0' || host === '::') return false;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host.endsWith('.ts.net') || host.endsWith('.local')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const octets = host.split('.').map(Number);
    if (octets.some((o) => o < 0 || o > 255)) return false;
    const a = octets[0] ?? -1;
    const b = octets[1] ?? -1;
    if (a === 10 || a === 127) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (host.includes(':')) {
    return host.startsWith('fd') || host.startsWith('fc') || host.startsWith('fe80:');
  }
  return false;
}

export function validateRelayEndpointUrl(relayUrl: string): void {
  let endpoint: URL;
  try {
    endpoint = new URL(relayUrl);
  } catch {
    throw new CryptoError('INVALID_RELAY_URL', 'Malformed relay WebSocket URL.');
  }
  if (endpoint.protocol === 'wss:') return;
  if (endpoint.protocol === 'ws:' && isPrivateOrTailscaleHost(endpoint.hostname)) return;
  throw new CryptoError(
    'INSECURE_RELAY_URL',
    'Unencrypted ws:// relay URLs are permitted only on localhost, RFC1918 private subnets, or Tailscale addresses.'
  );
}

export function parsePairingUrl(urlString: string, now = Date.now()): PairingBundle {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new CryptoError('INVALID_PAIRING_URL', 'Malformed pairing URL.');
  }

  const fragment = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  if (!fragment) {
    throw new CryptoError('INVALID_PAIRING_URL', 'Pairing secrets missing from URL fragment.');
  }

  const params = new URLSearchParams(fragment);
  const v = params.get('v');
  const relayUrl = params.get('relay');
  const roomId = params.get('room');
  const desktopId = params.get('did');
  const desktopX25519Pub = params.get('dk');
  const desktopEd25519Pub = params.get('dsk');
  const pairToken = params.get('pt');
  const expStr = params.get('exp');

  if (
    v !== '1' ||
    !relayUrl ||
    !roomId ||
    !desktopId ||
    !desktopX25519Pub ||
    !desktopEd25519Pub ||
    !pairToken ||
    !expStr
  ) {
    throw new CryptoError('INVALID_PAIRING_URL', 'Incomplete pairing fragment parameters.');
  }

  validateRelayEndpointUrl(relayUrl);

  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt < now) {
    throw new CryptoError('PAIRING_EXPIRED', 'QR pairing bundle has expired.');
  }

  return {
    version: 1,
    relayUrl,
    roomId,
    desktopId,
    desktopX25519Pub,
    desktopEd25519Pub,
    pairToken,
    expiresAt,
  };
}

function buildPairingClaimBytes(params: {
  roomId: string;
  desktopId: string;
  mobileId: string;
  mobileX25519Pub: string;
  mobileEd25519Pub: string;
}): Uint8Array {
  return utf8Encode(
    `pair|${params.roomId}|${params.desktopId}|${params.mobileId}|${params.mobileX25519Pub}|${params.mobileEd25519Pub}`
  );
}

export async function createPairingProof(params: {
  roomId: string;
  desktopId: string;
  mobileId: string;
  deviceLabel: string;
  mobileX25519Pub: string;
  mobileEd25519Pub: string;
  mobileEd25519Priv: string;
  pairToken: string;
}): Promise<PairingProofPayload> {
  const claim = buildPairingClaimBytes(params);
  const [signature, hmac] = await Promise.all([
    signMessage(params.mobileEd25519Priv, claim),
    hmacSha256(params.pairToken, claim),
  ]);

  return {
    roomId: params.roomId,
    desktopId: params.desktopId,
    mobileId: params.mobileId,
    deviceLabel: params.deviceLabel,
    mobileX25519Pub: params.mobileX25519Pub,
    mobileEd25519Pub: params.mobileEd25519Pub,
    signature,
    hmac,
  };
}

export async function verifyPairingProof(
  proof: PairingProofPayload,
  expectedPairToken: string
): Promise<boolean> {
  const claim = buildPairingClaimBytes(proof);
  const [sigOk, hmacOk] = await Promise.all([
    verifySignature(proof.mobileEd25519Pub, proof.signature, claim),
    verifyHmacSha256(expectedPairToken, claim, proof.hmac),
  ]);
  return sigOk && hmacOk;
}
