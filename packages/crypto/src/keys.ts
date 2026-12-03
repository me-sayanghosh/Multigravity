import {
  compareBytesLex,
  concatBytes,
  constantTimeEqual,
  fromBase64Url,
  toArrayBuffer,
  toBase64Url,
  utf8Encode,
} from './encoding.js';

export interface ExportedKeyPair {
  publicKeyB64: string;
  privateKeyPkcs8B64: string;
}

export interface DirectionalSessionKeys {
  d2mKey: CryptoKey;
  m2dKey: CryptoKey;
}

function getSubtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('WebCrypto subtle API is unavailable in this runtime.');
  }
  return globalThis.crypto.subtle;
}

function webCryptoAlg(name: 'X25519' | 'Ed25519'): AlgorithmIdentifier {
  return { name } as AlgorithmIdentifier;
}

async function generateExportedKeyPair(
  alg: 'X25519' | 'Ed25519',
  usages: KeyUsage[]
): Promise<ExportedKeyPair> {
  const subtle = getSubtle();
  const pair = (await subtle.generateKey(webCryptoAlg(alg), true, usages)) as CryptoKeyPair;
  const [rawPub, pkcs8Priv] = await Promise.all([
    subtle.exportKey('raw', pair.publicKey),
    subtle.exportKey('pkcs8', pair.privateKey),
  ]);
  return {
    publicKeyB64: toBase64Url(new Uint8Array(rawPub)),
    privateKeyPkcs8B64: toBase64Url(new Uint8Array(pkcs8Priv)),
  };
}

function importKeyBytes(
  format: 'raw' | 'pkcs8',
  keyB64: string,
  alg: 'X25519' | 'Ed25519',
  extractable: boolean,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  return getSubtle().importKey(
    format,
    toArrayBuffer(fromBase64Url(keyB64)),
    webCryptoAlg(alg),
    extractable,
    usages
  );
}

export function generateEcdhKeyPair(): Promise<ExportedKeyPair> {
  return generateExportedKeyPair('X25519', ['deriveBits']);
}

export function importX25519PublicKey(publicKeyB64: string): Promise<CryptoKey> {
  return importKeyBytes('raw', publicKeyB64, 'X25519', true, []);
}

export function importX25519PrivateKey(privateKeyPkcs8B64: string): Promise<CryptoKey> {
  return importKeyBytes('pkcs8', privateKeyPkcs8B64, 'X25519', false, ['deriveBits']);
}

export function generateSigningKeyPair(): Promise<ExportedKeyPair> {
  return generateExportedKeyPair('Ed25519', ['sign', 'verify']);
}

export function importEd25519PublicKey(publicKeyB64: string): Promise<CryptoKey> {
  return importKeyBytes('raw', publicKeyB64, 'Ed25519', true, ['verify']);
}

export function importEd25519PrivateKey(privateKeyPkcs8B64: string): Promise<CryptoKey> {
  return importKeyBytes('pkcs8', privateKeyPkcs8B64, 'Ed25519', false, ['sign']);
}

export async function signMessage(
  privateKeyPkcs8B64: string,
  message: Uint8Array
): Promise<string> {
  const key = await importEd25519PrivateKey(privateKeyPkcs8B64);
  const sig = new Uint8Array(
    await getSubtle().sign(webCryptoAlg('Ed25519'), key, toArrayBuffer(message))
  );
  return toBase64Url(sig);
}

export async function verifySignature(
  publicKeyB64: string,
  signatureB64: string,
  message: Uint8Array
): Promise<boolean> {
  try {
    const key = await importEd25519PublicKey(publicKeyB64);
    const sig = fromBase64Url(signatureB64);
    return await getSubtle().verify(
      webCryptoAlg('Ed25519'),
      key,
      toArrayBuffer(sig),
      toArrayBuffer(message)
    );
  } catch {
    return false;
  }
}

export async function hmacSha256(secretB64: string, message: Uint8Array): Promise<string> {
  const subtle = getSubtle();
  const keyBytes = fromBase64Url(secretB64);
  const key = await subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await subtle.sign('HMAC', key, toArrayBuffer(message)));
  return toBase64Url(mac);
}

export async function verifyHmacSha256(
  secretB64: string,
  message: Uint8Array,
  expectedMacB64: string
): Promise<boolean> {
  try {
    const actualMacB64 = await hmacSha256(secretB64, message);
    return constantTimeEqual(fromBase64Url(actualMacB64), fromBase64Url(expectedMacB64));
  } catch {
    return false;
  }
}

export async function deriveDirectionalKeys(params: {
  roomId: string;
  myPrivateKeyPkcs8B64: string;
  myPublicKeyB64: string;
  peerPublicKeyB64: string;
}): Promise<DirectionalSessionKeys> {
  const subtle = getSubtle();
  const myPriv = await importX25519PrivateKey(params.myPrivateKeyPkcs8B64);
  const peerPub = await importX25519PublicKey(params.peerPublicKeyB64);

  const sharedBits = await subtle.deriveBits(
    { name: 'X25519', public: peerPub } as EcdhKeyDeriveParams,
    myPriv,
    256
  );

  const pubA = fromBase64Url(params.myPublicKeyB64);
  const pubB = fromBase64Url(params.peerPublicKeyB64);
  const [firstPub, secondPub] = compareBytesLex(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];

  const saltInput = concatBytes(utf8Encode(params.roomId), firstPub, secondPub);
  const saltDigest = new Uint8Array(await subtle.digest('SHA-256', toArrayBuffer(saltInput)));

  const ikm = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);

  const deriveAesKey = (infoLabel: string) =>
    subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(saltDigest),
        info: toArrayBuffer(utf8Encode(infoLabel)),
      },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

  const [d2mKey, m2dKey] = await Promise.all([
    deriveAesKey('mg-e2ee-v1:desktop->mobile'),
    deriveAesKey('mg-e2ee-v1:mobile->desktop'),
  ]);

  return { d2mKey, m2dKey };
}
