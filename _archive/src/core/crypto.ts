/**
 * Small crypto toolkit used across core and modules.
 *
 *  - sha256Hex / hmacSha256Hex: fingerprints, token hashes, webhook signatures.
 *  - randomToken: session, link and invitation tokens (store only their sha256Hex).
 *  - randomDigits: one-time codes.
 *  - canonicalJson: the deterministic serialisation behind seals and hash chains.
 *  - secretBox: AES-256-GCM encryption of secrets at rest (MFA secrets, connector credentials,
 *    webhook secrets), keyed from SECOMP_SECRET via HKDF-SHA-256 with a per-purpose label.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export type BytesLike = string | Uint8Array;

/** SHA-256 as lowercase hex. Strings are hashed as UTF-8. */
export function sha256Hex(data: BytesLike): string {
  return new Bun.CryptoHasher('sha256').update(data).digest('hex');
}

/** HMAC-SHA-256 as lowercase hex (e.g. outbound webhook signatures). */
export function hmacSha256Hex(key: BytesLike, data: BytesLike): string {
  return createHmac('sha256', key).update(data).digest('hex');
}

/** Constant-time string comparison (both sides are hashed first so lengths do not leak). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(sha256Hex(a), 'hex'), Buffer.from(sha256Hex(b), 'hex'));
}

export function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export function fromBase64Url(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'base64url'));
}

/** A random URL-safe token (default 32 bytes = 256 bits → 43 chars). */
export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** `n` uniformly random decimal digits (rejection sampling, no modulo bias). */
export function randomDigits(n: number): string {
  let out = '';
  while (out.length < n) {
    const buf = crypto.getRandomValues(new Uint8Array(n * 2));
    for (const b of buf) {
      if (b < 250 && out.length < n) out += String(b % 10);
    }
  }
  return out;
}

/**
 * Canonical JSON: object keys sorted (by UTF-16 code unit), no whitespace, `undefined` object
 * members dropped, `undefined` array items written as null, Dates as ISO strings. Throws on
 * values JSON cannot represent faithfully (NaN, Infinity, BigInt, functions, symbols, cycles).
 */
export function canonicalJson(value: unknown): string {
  return write(value, new Set());
}

function write(value: unknown, seen: Set<object>): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError('canonicalJson: non-finite number');
      return JSON.stringify(value);
    case 'undefined':
      return 'null';
    case 'object':
      break;
    default:
      throw new TypeError(`canonicalJson: cannot serialise ${typeof value}`);
  }
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  const obj = value as object;
  if (seen.has(obj)) throw new TypeError('canonicalJson: circular structure');
  seen.add(obj);
  try {
    if (Array.isArray(obj)) return `[${obj.map((item) => write(item, seen)).join(',')}]`;
    const record = obj as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${write(record[k], seen)}`).join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}

// ─── Secret box (AES-256-GCM, HKDF-derived keys) ───────────────────────────

export interface SecretBox {
  /**
   * Encrypts `plain` for one purpose (e.g. 'mfa', 'connector', 'consent.webhook'). The result is a
   * self-describing string `v1.<iv>.<ciphertext>`; the purpose is bound as additional data, so a
   * value encrypted for one purpose cannot be decrypted as another.
   */
  encrypt(plain: string, purpose: string): Promise<string>;
  /** Throws if the value was tampered with, encrypted for another purpose, or with another secret. */
  decrypt(sealed: string, purpose: string): Promise<string>;
}

const HKDF_SALT = new TextEncoder().encode('secomp.secretbox.v1');

export function secretBox(secret: string): SecretBox {
  if (!secret || secret.length < 16) throw new Error('secretBox needs a secret of at least 16 characters');
  const keys = new Map<string, Promise<CryptoKey>>();

  const keyFor = (purpose: string): Promise<CryptoKey> => {
    let key = keys.get(purpose);
    if (!key) {
      key = (async () => {
        const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'HKDF', false, ['deriveKey']);
        return crypto.subtle.deriveKey(
          { name: 'HKDF', hash: 'SHA-256', salt: HKDF_SALT, info: new TextEncoder().encode(`purpose:${purpose}`) },
          base,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt'],
        );
      })();
      keys.set(purpose, key);
    }
    return key;
  };

  return {
    async encrypt(plain, purpose) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(purpose) },
        await keyFor(purpose),
        new TextEncoder().encode(plain),
      );
      return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
    },
    async decrypt(sealed, purpose) {
      const [version, ivText, ctText] = sealed.split('.');
      if (version !== 'v1' || !ivText || !ctText) throw new Error('secretBox: unrecognised format');
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(ivText), additionalData: new TextEncoder().encode(purpose) },
        await keyFor(purpose),
        fromBase64Url(ctText),
      );
      return new TextDecoder().decode(plain);
    },
  };
}
