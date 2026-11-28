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

export async function generateEcdhKeyPair(): Promise<ExportedKeyPair> {
  const subtle = getSubtle();
  const pair = (await subtle.generateKey(
    { name: 'X25519' } as unknown as AlgorithmIdentifier,
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const rawPub = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const pkcs8Priv = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  return {
    publicKeyB64: toBase64Url(rawPub),
    privateKeyPkcs8B64: toBase64Url(pkcs8Priv),
  };
}

export async function importX25519PublicKey(publicKeyB64: string): Promise<CryptoKey> {
  const bytes = fromBase64Url(publicKeyB64);
  return getSubtle().importKey(
    'raw',
    toArrayBuffer(bytes),
    { name: 'X25519' } as unknown as AlgorithmIdentifier,
    true,
    []
  );
}

export async function importX25519PrivateKey(privateKeyPkcs8B64: string): Promise<CryptoKey> {
  const bytes = fromBase64Url(privateKeyPkcs8B64);
  return getSubtle().importKey(
    'pkcs8',
    toArrayBuffer(bytes),
    { name: 'X25519' } as unknown as AlgorithmIdentifier,
    false,
    ['deriveBits']
  );
}

export async function generateSigningKeyPair(): Promise<ExportedKeyPair> {
  const subtle = getSubtle();
  const pair = (await subtle.generateKey(
    { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;

  const rawPub = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const pkcs8Priv = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  return {
    publicKeyB64: toBase64Url(rawPub),
    privateKeyPkcs8B64: toBase64Url(pkcs8Priv),
  };
}

export async function importEd25519PublicKey(publicKeyB64: string): Promise<CryptoKey> {
  const bytes = fromBase64Url(publicKeyB64);
  return getSubtle().importKey(
    'raw',
    toArrayBuffer(bytes),
    { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
    true,
    ['verify']
  );
}

export async function importEd25519PrivateKey(privateKeyPkcs8B64: string): Promise<CryptoKey> {
  const bytes = fromBase64Url(privateKeyPkcs8B64);
  return getSubtle().importKey(
    'pkcs8',
    toArrayBuffer(bytes),
    { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
    false,
    ['sign']
  );
}

export async function signMessage(
  privateKeyPkcs8B64: string,
  message: Uint8Array
): Promise<string> {
  const subtle = getSubtle();
  const key = await importEd25519PrivateKey(privateKeyPkcs8B64);
  const sig = new Uint8Array(
    await subtle.sign(
      { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
      key,
      toArrayBuffer(message)
    )
  );
  return toBase64Url(sig);
}

export async function verifySignature(
  publicKeyB64: string,
  signatureB64: string,
  message: Uint8Array
): Promise<boolean> {
  try {
    const subtle = getSubtle();
    const key = await importEd25519PublicKey(publicKeyB64);
    const sig = fromBase64Url(signatureB64);
    return await subtle.verify(
      { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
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
    { name: 'X25519', public: peerPub } as unknown as EcdhKeyDeriveParams,
    myPriv,
    256
  );

  const pubA = fromBase64Url(params.myPublicKeyB64);
  const pubB = fromBase64Url(params.peerPublicKeyB64);
  const [firstPub, secondPub] = compareBytesLex(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];

  const saltInput = concatBytes(utf8Encode(params.roomId), firstPub, secondPub);
  const saltDigest = new Uint8Array(await subtle.digest('SHA-256', toArrayBuffer(saltInput)));

  const ikm = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);

  const [d2mKey, m2dKey] = await Promise.all([
    subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(saltDigest),
        info: toArrayBuffer(utf8Encode('mg-e2ee-v1:desktop->mobile')),
      },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    ),
    subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(saltDigest),
        info: toArrayBuffer(utf8Encode('mg-e2ee-v1:mobile->desktop')),
      },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    ),
  ]);

  return { d2mKey, m2dKey };
}
