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
