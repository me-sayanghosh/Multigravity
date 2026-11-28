import {
  concatBytes,
  fromBase64Url,
  randomBytes,
  toArrayBuffer,
  toBase64Url,
  utf8Decode,
  utf8Encode,
} from './encoding.js';

export type Direction = 'd2m' | 'm2d';

export interface EncryptedEnvelope {
  type: 'relay_frame';
  roomId: string;
  fromDeviceId: string;
  toDeviceId: string;
  direction: Direction;
  seq: number;
  nonce: string;
  ciphertext: string;
  tag: string;
}

export type CryptoErrorCode =
  | 'INVALID_SEQUENCE'
  | 'REPLAY_DETECTED'
  | 'STALE_SEQUENCE'
  | 'DECRYPTION_FAILED'
  | 'PAIRING_EXPIRED'
  | 'INVALID_PAIRING_URL'
  | 'INVALID_PAIRING_PROOF'
  | 'INVALID_RELAY_URL'
  | 'INSECURE_RELAY_URL';

export class CryptoError extends Error {
  readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.name = 'CryptoError';
    this.code = code;
  }
}

export function buildDeterministicNonce(
  direction: Direction,
  epochPrefix: Uint8Array,
  seq: number
): Uint8Array {
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new CryptoError('INVALID_SEQUENCE', `Invalid sequence number: ${seq}`);
  }
  const nonce = new Uint8Array(12);
  nonce[0] = direction === 'd2m' ? 0x01 : 0x02;
  nonce[1] = epochPrefix[0] ?? 0;
  nonce[2] = epochPrefix[1] ?? 0;
  nonce[3] = epochPrefix[2] ?? 0;

  const view = new DataView(nonce.buffer);
  view.setBigUint64(4, BigInt(seq), false);
  return nonce;
}

export function buildAad(header: {
  roomId: string;
  fromDeviceId: string;
  toDeviceId: string;
  direction: Direction;
  seq: number;
}): Uint8Array {
  return utf8Encode(
    `mg-e2ee-v1|${header.roomId}|${header.fromDeviceId}|${header.toDeviceId}|${header.direction}|${header.seq}`
  );
}

export async function encryptJson(params: {
  key: CryptoKey;
  roomId: string;
  fromDeviceId: string;
  toDeviceId: string;
  direction: Direction;
  seq: number;
  epochPrefix?: Uint8Array;
  payload: unknown;
}): Promise<EncryptedEnvelope> {
  const epochPrefix = params.epochPrefix ?? randomBytes(3);
  const nonce = buildDeterministicNonce(params.direction, epochPrefix, params.seq);
  const aad = buildAad(params);
  const plaintext = utf8Encode(JSON.stringify(params.payload));

  const encrypted = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(nonce),
        additionalData: toArrayBuffer(aad),
        tagLength: 128,
      },
      params.key,
      toArrayBuffer(plaintext)
    )
  );

  const tagStart = encrypted.byteLength - 16;
  const ciphertext = encrypted.subarray(0, tagStart);
  const tag = encrypted.subarray(tagStart);

  return {
    type: 'relay_frame',
    roomId: params.roomId,
    fromDeviceId: params.fromDeviceId,
    toDeviceId: params.toDeviceId,
    direction: params.direction,
    seq: params.seq,
    nonce: toBase64Url(nonce),
    ciphertext: toBase64Url(ciphertext),
    tag: toBase64Url(tag),
  };
}

export async function decryptJson<T = unknown>(params: {
  key: CryptoKey;
  envelope: EncryptedEnvelope;
}): Promise<T> {
  const { envelope } = params;
  const nonce = fromBase64Url(envelope.nonce);
  const ciphertext = fromBase64Url(envelope.ciphertext);
  const tag = fromBase64Url(envelope.tag);
  if (nonce.byteLength !== 12 || tag.byteLength !== 16) {
    throw new CryptoError('DECRYPTION_FAILED', 'Invalid AES-GCM nonce or tag length.');
  }

  const combined = concatBytes(ciphertext, tag);
  const aad = buildAad(envelope);

  try {
    const plaintext = new Uint8Array(
      await globalThis.crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: toArrayBuffer(nonce),
          additionalData: toArrayBuffer(aad),
          tagLength: 128,
        },
        params.key,
        toArrayBuffer(combined)
      )
    );
    return JSON.parse(utf8Decode(plaintext)) as T;
  } catch {
    throw new CryptoError('DECRYPTION_FAILED', 'Ciphertext authentication failed.');
  }
}

/**
 * Sliding 64-message replay protection bitmap per directional stream.
 */
export class ReplayWindow {
  private highestSeq = 0;
  private bitmap = 0n;
  private readonly windowSize: number;

  constructor(windowSize = 64) {
    this.windowSize = Math.min(Math.max(1, windowSize), 64);
  }

  assertAndMark(seq: number): void {
    if (!Number.isSafeInteger(seq) || seq < 1) {
      throw new CryptoError('INVALID_SEQUENCE', `Sequence must be positive integer, got ${seq}`);
    }

    if (this.highestSeq === 0) {
      this.highestSeq = seq;
      this.bitmap = 1n;
      return;
    }

    if (seq > this.highestSeq) {
      const shift = seq - this.highestSeq;
      if (shift >= this.windowSize) {
        this.bitmap = 1n;
      } else {
        const mask = (1n << BigInt(this.windowSize)) - 1n;
        this.bitmap = ((this.bitmap << BigInt(shift)) | 1n) & mask;
      }
      this.highestSeq = seq;
      return;
    }

    const offset = this.highestSeq - seq;
    if (offset >= this.windowSize) {
      throw new CryptoError(
        'STALE_SEQUENCE',
        `Sequence ${seq} falls outside replay window ending at ${this.highestSeq}`
      );
    }

    const bit = 1n << BigInt(offset);
    if ((this.bitmap & bit) !== 0n) {
      throw new CryptoError('REPLAY_DETECTED', `Duplicate sequence number ${seq}`);
    }

    this.bitmap |= bit;
  }
}
