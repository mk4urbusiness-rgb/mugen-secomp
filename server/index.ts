// Secomp demo server: Bun.serve with the React app (HTML import), the JSON API, module raw routes and jobs.
// Run: bun run dev  (PORT env, default 3000; SECOMP_DB env, default data/secomp.sqlite)
import index from '../web/index.html'
import { aiLive } from './core/ai'
import { handleApi } from './core/api'
import { loadCatalog } from './core/catalog'
import { makeCtx } from './core/ctx'
import { getModules, setModules } from './core/registry'
import { actorScope, DB_PATH, store } from './core/store'
import type { Org } from './core/types'
import { loadModules, MODULE_IDS } from './modules/index'

await loadCatalog()
setModules(await loadModules())

// First start (or a wiped database): fill it with the demo clients.
if (store.count('org', null) === 0) {
  try {
    const { seedAll } = await import('./seed/index.ts')
    const r = await seedAll()
    console.log(`[seed] demo data created in ${r.ms} ms (${r.total} records${r.errors.length ? `, ${r.errors.length} module seed errors` : ''})`)
  } catch (e: any) {
    console.error('[seed] failed:', e?.message || e)
  }
}

// Module raw routes, e.g. '/p/:orgSlug/consent.js'. A failing handler returns a 500, never crashes the server.
const rawRoutes: Record<string, (req: any) => Response | Promise<Response>> = {}
for (const m of getModules()) {
  for (const [pattern, fn] of Object.entries(m.rawRoutes || {})) {
    rawRoutes[pattern] = async (req: any) => {
      try {
        return await fn(req, req.params || {})
      } catch (e: any) {
        console.error(`[raw] ${m.id} ${pattern} failed:`, e?.message || e)
        return new Response(`/* ${m.id}: ${String(e?.message || e).replace(/\*\//g, '')} */`, { status: 500, headers: { 'content-type': 'text/plain' } })
      }
    }
  }
}

// Module jobs run on intervals, once per client org (ctx.org set). Old timers are cleared on hot reload.
const g = globalThis as any
for (const t of g.__secompTimers || []) clearInterval(t)
g.__secompTimers = []
for (const m of getModules()) {
  for (const job of m.jobs || []) {
    const every = Math.max(5, Number(job.everySeconds) || 60) * 1000
    const t = setInterval(async () => {
      for (const org of store.list<Org>('org', null)) {
        try {
          const ctx = makeCtx({ role: 'firm_admin', org, actor: 'Secomp scheduler' })
          await actorScope.run({ actor: 'Secomp scheduler' }, () => job.run(ctx))
        } catch (e: any) {
          console.error(`[job] ${m.id}/${job.id} failed for ${org.id}:`, e?.message || e)
        }
      }
    }, every)
    g.__secompTimers.push(t)
  }
}

const port = Number(process.env.PORT) || 3000
const dev = process.env.NODE_ENV !== 'production'

const server = Bun.serve({
  port,
  idleTimeout: 60,
  development: dev ? { hmr: true, console: true } : false,
  routes: {
    ...rawRoutes,
    '/api/*': (req: Request) => handleApi(req),
    '/*': index,
  },
  fetch(req) {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api')) return handleApi(req)
    return new Response('Not found', { status: 404 })
  },
})

console.log(
  `Secomp demo running at http://localhost:${server.port}  ·  db ${DB_PATH}  ·  modules ${getModules().length}/${MODULE_IDS.length}  ·  AI ${aiLive() ? 'live' : 'mock'}`,
)
