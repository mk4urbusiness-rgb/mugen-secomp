// Generic record store (docs/DEMO.md §3.1): one SQLite table, JSON data, automatic audit records.
import { Database } from 'bun:sqlite'
import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { Rec } from './types'
import { ApiError, labelOf, newId, nowIso } from './util'

export type { Rec }

// Default: <project>/data/secomp.sqlite, wherever the server is started from. SECOMP_DB overrides it.
export const DB_PATH = resolve(process.env.SECOMP_DB || resolve(import.meta.dir, '../../data/secomp.sqlite'))
mkdirSync(dirname(DB_PATH), { recursive: true })

export const db = new Database(DB_PATH, { create: true })
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA synchronous = NORMAL;')
db.exec(`CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  org_id TEXT,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`)
db.exec('CREATE INDEX IF NOT EXISTS idx_records_org_type ON records (org_id, type)')
db.exec('CREATE INDEX IF NOT EXISTS idx_records_type ON records (type)')

/** Who is acting in the current request (used as the default audit actor). */
export const actorScope = new AsyncLocalStorage<{ actor: string }>()

const NO_AUDIT = new Set(['audit', 'outbox', 'ai_usage'])
let seeding = false
/** While seeding, automatic audit records are switched off (the seed writes its own history). */
export function setSeeding(on: boolean) {
  seeding = on
}
export function isSeeding() {
  return seeding
}

type Row = { id: string; org_id: string | null; type: string; data: string; created_at: string; updated_at: string }

function toRec<T>(row: Row): Rec<T> {
  let data: any
  try {
    data = JSON.parse(row.data)
  } catch {
    data = {}
  }
  return { id: row.id, orgId: row.org_id, type: row.type, data, createdAt: row.created_at, updatedAt: row.updated_at }
}

function matches(where: any, d: any, r: Rec): boolean {
  if (!where) return true
  if (typeof where === 'function') return !!where(d, r)
  for (const k of Object.keys(where)) {
    const want = where[k]
    const have = k === 'id' ? r.id : d?.[k]
    if (Array.isArray(have) && !Array.isArray(want)) {
      if (!have.includes(want)) return false
    } else if (want === null) {
      if (have !== null && have !== undefined) return false
    } else if (have !== want) return false
  }
  return true
}

const qByOrgType = db.query<Row, [string, string]>('SELECT * FROM records WHERE org_id = ? AND type = ? ORDER BY created_at DESC, rowid DESC')
const qByNullOrgType = db.query<Row, [string]>('SELECT * FROM records WHERE org_id IS NULL AND type = ? ORDER BY created_at DESC, rowid DESC')
const qByType = db.query<Row, [string]>('SELECT * FROM records WHERE type = ? ORDER BY created_at DESC, rowid DESC')
const qGet = db.query<Row, [string]>('SELECT * FROM records WHERE id = ?')
const qInsert = db.query('INSERT INTO records (id, org_id, type, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
const qUpdate = db.query('UPDATE records SET data = ?, updated_at = ? WHERE id = ?')
const qDelete = db.query('DELETE FROM records WHERE id = ?')

function currentActor(opts?: { actor?: string }) {
  return opts?.actor || actorScope.getStore()?.actor || 'System'
}

function audit(action: string, rec: Rec, actor: string, summary: string, at?: string) {
  if (seeding || NO_AUDIT.has(rec.type)) return
  const t = at || nowIso()
  const data = { action, recType: rec.type, recId: rec.id, actor, summary }
  qInsert.run(newId('aud'), rec.orgId, 'audit', JSON.stringify(data), t, t)
}

const VERB: Record<string, string> = { create: 'Created', update: 'Updated', remove: 'Deleted' }

function typeLabel(type: string) {
  return type.replace(/[._]/g, ' ')
}

export const store = {
  /** All records of a type for an org (orgId null = global records like users and orgs). Newest first. */
  list<T = any>(type: string, orgId: string | null, where?: Partial<T> | ((d: T, r: Rec<T>) => boolean)): Rec<T>[] {
    const rows = orgId === null ? qByNullOrgType.all(type) : orgId === '*' ? qByType.all(type) : qByOrgType.all(orgId, type)
    const out: Rec<T>[] = []
    for (const row of rows) {
      const r = toRec<T>(row)
      if (matches(where, r.data, r)) out.push(r)
    }
    return out
  },

  /** Every record of a type across all orgs (newest first). */
  listAll<T = any>(type: string, where?: Partial<T> | ((d: T, r: Rec<T>) => boolean)): Rec<T>[] {
    return store.list<T>(type, '*', where)
  },

  get<T = any>(id: string): Rec<T> | null {
    if (!id) return null
    const row = qGet.get(id)
    return row ? toRec<T>(row) : null
  },

  find<T = any>(type: string, orgId: string | null, where: Partial<T> | ((d: T) => boolean)): Rec<T> | null {
    return store.list<T>(type, orgId, where as any)[0] || null
  },

  count(type: string, orgId: string | null, where?: any): number {
    return store.list(type, orgId, where).length
  },

  create<T = any>(type: string, orgId: string | null, data: T, opts?: { id?: string; actor?: string; at?: string; silent?: boolean }): Rec<T> {
    const id = opts?.id || newId(type.split('.').pop() || 'rec')
    const t = opts?.at || nowIso()
    const clean: any = data && typeof data === 'object' && !Array.isArray(data) ? { ...(data as any) } : (data ?? {})
    if (clean && typeof clean === 'object') delete clean.id
    try {
      qInsert.run(id, orgId, type, JSON.stringify(clean), t, t)
    } catch (e: any) {
      if (String(e?.message || e).includes('UNIQUE')) throw new ApiError(409, `A record with id ${id} already exists`)
      throw e
    }
    const rec: Rec<T> = { id, orgId, type, data: clean, createdAt: t, updatedAt: t }
    if (!opts?.silent) {
      const summary =
        type === 'link'
          ? `Sent a private link to ${clean.name || clean.email}: "${clean.label}"`
          : `${VERB.create} ${typeLabel(type)} "${labelOf(clean, id)}"`
      audit('create', rec, currentActor(opts), summary, t)
    }
    return rec
  },

  update<T = any>(id: string, patch: Partial<T>, opts?: { actor?: string; silent?: boolean; at?: string }): Rec<T> {
    const cur = store.get<T>(id)
    if (!cur) throw new ApiError(404, `Record ${id} not found`)
    const p: any = { ...(patch || {}) }
    delete p.id
    const data = { ...(cur.data as any), ...p }
    const t = opts?.at || nowIso()
    qUpdate.run(JSON.stringify(data), t, id)
    const rec: Rec<T> = { ...cur, data, updatedAt: t }
    if (!opts?.silent) {
      const keys = Object.keys(p).filter((k) => !k.startsWith('_'))
      let what = ''
      if ('status' in p && p.status !== (cur.data as any)?.status) what = ` — status → ${String(p.status).replace(/_/g, ' ')}`
      else if (keys.length) what = ` (${keys.slice(0, 4).join(', ')}${keys.length > 4 ? '…' : ''})`
      audit('update', rec, currentActor(opts), `${VERB.update} ${typeLabel(cur.type)} "${labelOf(data, id)}"${what}`)
    }
    return rec
  },

  remove(id: string, opts?: { actor?: string; silent?: boolean }): void {
    const cur = store.get(id)
    if (!cur) return
    qDelete.run(id)
    if (!opts?.silent) audit('remove', cur, currentActor(opts), `${VERB.remove} ${typeLabel(cur.type)} "${labelOf(cur.data, id)}"`)
  },

  /** Wipe everything (used by the seed). */
  reset(): void {
    db.exec('DELETE FROM records')
  },

  totalCount(): number {
    const row = db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM records').get()
    return row?.n ?? 0
  },

  /** Number of records per type (all orgs). */
  typeCounts(): Array<{ type: string; n: number }> {
    return db.query<{ type: string; n: number }, []>('SELECT type, COUNT(*) AS n FROM records GROUP BY type ORDER BY type').all()
  },

  transaction<T>(fn: () => T): T {
    return db.transaction(fn)()
  },
}

export type Store = typeof store
