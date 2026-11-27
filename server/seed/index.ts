// Wipes the database, writes the base demo data (server/seed/base.ts), then runs every module's seed(ctx)
// once per client org. A failing module seed is logged and skipped — it never stops the others.
import { makeCtx } from '../core/ctx'
import { getModules } from '../core/registry'
import { actorScope, setSeeding, store } from '../core/store'
import type { Org, User } from '../core/types'
import { ORG_ACTORS, seedBase } from './base'

let running: Promise<SeedSummary> | null = null

export interface SeedSummary {
  ms: number
  total: number
  counts: Record<string, number>
  modules: string[]
  errors: Array<{ module: string; org: string; error: string }>
}

export function seedAll(): Promise<SeedSummary> {
  if (!running) running = doSeed().finally(() => (running = null))
  return running
}

async function doSeed(): Promise<SeedSummary> {
  const started = Date.now()
  const errors: SeedSummary['errors'] = []
  const seeded = new Set<string>()
  setSeeding(true)
  try {
    store.reset()
    store.transaction(() => seedBase())
    const orgs = store.list<Org>('org', null).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    for (const org of orgs) {
      const who = ORG_ACTORS[org.id]
      const user = (who && store.get<User>(who.userId)) || store.get<User>('usr_midhun')
      const actor = user?.data?.name || 'Secomp'
      for (const m of getModules()) {
        if (typeof m.seed !== 'function') continue
        try {
          const ctx = makeCtx({ user, role: (who?.role as any) || 'firm_admin', org, actor })
          await actorScope.run({ actor }, () => m.seed!(ctx))
          seeded.add(m.id)
        } catch (e: any) {
          console.error(`[seed] module ${m.id} failed for ${org.id}:`, e?.stack || e?.message || e)
          errors.push({ module: m.id, org: org.id, error: String(e?.message || e) })
        }
      }
    }
  } finally {
    setSeeding(false)
  }
  const counts: Record<string, number> = {}
  for (const row of store.typeCounts()) counts[row.type] = row.n
  return { ms: Date.now() - started, total: store.totalCount(), counts, modules: [...seeded], errors }
}
