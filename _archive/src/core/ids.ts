/**
 * Sortable ids: `<prefix>_<26 chars>` where the 26 chars are a ULID (48-bit millisecond time +
 * 80 random bits, Crockford base32). Ids created later sort later, also within one millisecond
 * (the random part is incremented, as the ULID spec's monotonic mode does).
 *
 * Prefixes are short and lowercase: 'org', 'usr', 'act', 'sys'... see docs/CORE-API.md for the list.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32
const TIME_LEN = 10;
const RANDOM_LEN = 16;
const PREFIX_RE = /^[a-z][a-z0-9]{0,11}$/;
const ID_RE = /^[a-z][a-z0-9]{0,11}_[0-9A-HJKMNP-TV-Z]{26}$/;

let lastTime = -1;
let lastRandom: number[] = [];

function encodeTime(ms: number): string {
  let out = '';
  let rest = ms;
  for (let i = 0; i < TIME_LEN; i++) {
    out = ALPHABET[rest % 32] + out;
    rest = Math.floor(rest / 32);
  }
  return out;
}

function freshRandom(): number[] {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_LEN));
  return Array.from(bytes, (b) => b % 32);
}

/** Adds one to a base32 digit array (big-endian). Overflow wraps, which in practice never happens. */
function increment(digits: number[]): number[] {
  const next = digits.slice();
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i]! < 31) {
      next[i]!++;
      return next;
    }
    next[i] = 0;
  }
  return next;
}

/** A bare 26-char ULID (no prefix). */
export function ulid(now: number = Date.now()): string {
  if (now <= lastTime) {
    // Same millisecond, or the system clock stepped back: keep the last time and count up,
    // so ids stay strictly increasing.
    now = lastTime;
    lastRandom = increment(lastRandom);
  } else {
    lastTime = now;
    lastRandom = freshRandom();
  }
  return encodeTime(now) + lastRandom.map((d) => ALPHABET[d]).join('');
}

/** A new prefixed id, e.g. `newId('act')` → `act_01JB3V4F8Q9M2N7XK5T0RZP6WD`. */
export function newId(prefix: string): string {
  if (!PREFIX_RE.test(prefix)) throw new Error(`Invalid id prefix "${prefix}" (lowercase letters/digits, max 12)`);
  return `${prefix}_${ulid()}`;
}

/** True for a well-formed id, optionally with the given prefix. */
export function isId(value: unknown, prefix?: string): value is string {
  if (typeof value !== 'string' || !ID_RE.test(value)) return false;
  return prefix === undefined || value.startsWith(`${prefix}_`);
}

/** The creation time encoded in an id (millisecond precision). */
export function idTime(id: string): Date {
  const body = id.slice(id.indexOf('_') + 1, id.indexOf('_') + 1 + TIME_LEN);
  let ms = 0;
  for (const ch of body) ms = ms * 32 + ALPHABET.indexOf(ch);
  return new Date(ms);
}
