import { createHash, randomBytes } from 'node:crypto'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** Short random id with a readable prefix, e.g. newId('task') → task_k3j9x0a1b2 */
export function newId(prefix = 'rec'): string {
  const bytes = randomBytes(10)
  let s = ''
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length]
  return `${prefix.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_${s}`
}

export function randomToken(len = 24): string {
  return randomBytes(len).toString('base64url').slice(0, len)
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function daysFromNow(days: number, from: Date = new Date()): string {
  return new Date(from.getTime() + days * 86400000).toISOString()
}

export function daysAgo(days: number, from: Date = new Date()): string {
  return daysFromNow(-days, from)
}

/** JSON with sorted object keys, so the same value always gives the same text. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value))
}

function sortDeep(v: any): any {
  if (Array.isArray(v)) return v.map(sortDeep)
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const out: any = {}
    for (const k of Object.keys(v).sort()) {
      if (v[k] === undefined) continue
      out[k] = sortDeep(v[k])
    }
    return out
  }
  return v
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function hashValue(value: unknown): string {
  return sha256(canonicalJson(value))
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'client'
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data ?? null), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  })
}

/** A readable name for a record, used in audit summaries. */
export function labelOf(data: any, id: string): string {
  if (!data || typeof data !== 'object') return id
  const ref = data.ref ? `${data.ref} ` : ''
  const name = data.name || data.title || data.subject || data.label || data.text
  if (name) return `${ref}${String(name)}`.slice(0, 120)
  return ref.trim() || id
}

export function humanize(s: string): string {
  if (!s) return ''
  const t = String(s).replace(/[._]/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
