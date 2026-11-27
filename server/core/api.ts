// JSON API router (docs/DEMO.md §3.4). Simple and direct — this is a demo, not production.
import { catalog } from './catalog'
import { clearCookie, currentUser, findUserByEmail, orgBySlug, orgsFor, requireOrg, requireUser, roleFor, sessionCookie } from './auth'
import { ctxUser, DEMO_CODE, makeCtx } from './ctx'
import { getModule, getModules } from './registry'
import { actorScope, store } from './store'
import type { Ctx, Gate, Link, Metric, Org, Person, Rec, Role, User, WorkItem } from './types'
import { ApiError, json, newId, nowIso, slugify } from './util'

type C = { req: Request; url: URL; params: Record<string, string>; body: any }
type Handler = (c: C) => any | Promise<any>

const routes: Array<{ method: string; parts: string[]; handler: Handler }> = []
function on(method: string, pattern: string, handler: Handler) {
  routes.push({ method, parts: pattern.split('/').filter(Boolean), handler })
}

function matchRoute(parts: string[], path: string[]): Record<string, string> | null {
  if (parts.length !== path.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(path[i])
    else if (p !== path[i]) return null
  }
  return params
}

function parseWhere(url: URL): any {
  const w = url.searchParams.get('where')
  if (!w) return undefined
  try {
    const v = JSON.parse(w)
    return v && typeof v === 'object' ? v : undefined
  } catch {
    throw new ApiError(400, 'Bad where= filter (must be JSON)')
  }
}

function limitOf(url: URL, def: number) {
  const n = Number(url.searchParams.get('limit'))
  return Number.isFinite(n) && n > 0 ? Math.min(n, 5000) : def
}

function withActor<T>(actor: string, fn: () => T): T {
  return actorScope.run({ actor }, fn)
}

async function runModuleFn(kind: 'actions' | 'linkActions' | 'publicActions' | 'employeeActions', moduleId: string, action: string, ctx: Ctx, body: any) {
  const mod = getModule(moduleId)
  if (!mod) throw new ApiError(404, `Module "${moduleId}" is not loaded`)
  const fn = (mod as any)[kind]?.[action]
  if (typeof fn !== 'function') throw new ApiError(404, `Action "${moduleId}/${action}" not found`)
  const result = await withActor(ctx.actor, () => fn(ctx, body ?? {}))
  return result === undefined ? { ok: true } : result
}

function linkByToken(token: string): Rec<Link> {
  const link = store.listAll<Link>('link', { token } as any)[0]
  if (!link) throw new ApiError(404, 'This link is not valid. Ask the sender for a new one.')
  if (link.data.revoked) throw new ApiError(410, 'This link has been withdrawn. Ask the sender for a new one.')
  if (link.data.expiresAt && new Date(link.data.expiresAt).getTime() < Date.now()) throw new ApiError(410, 'This link has expired. Ask the sender for a new one.')
  return link
}

export function publicOrg(org: Rec<Org>) {
  const d = org.data
  return {
    id: org.id,
    name: d.name,
    slug: d.slug,
    legalName: d.legalName || d.name,
    country: d.country || '',
    city: d.city || '',
    region: d.region || 'in',
    website: d.website || '',
    sector: d.sector || '',
    description: d.description || '',
    dsrPublishedDays: d.dsrPublishedDays ?? 30,
    brandColor: d.brandColor || null,
    frameworks: d.frameworks || [],
    contacts: store.list<any>('contact', org.id).map((c) => ({ id: c.id, ...c.data })),
    entities: store.list<any>('entity', org.id).map((e) => ({ id: e.id, ...e.data })),
  }
}

function orgWithRole(org: Rec<Org>, role: Role | null) {
  return { ...org, role }
}

function personByEmail(orgId: string, email: string): Rec<Person> | null {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return null
  return store.find<Person>('person', orgId, (d) => String(d.email || '').toLowerCase() === e)
}

function publicTypes(): Set<string> {
  const s = new Set<string>()
  for (const m of getModules()) for (const t of m.publicTypes || []) s.add(t)
  return s
}

function publicFilter(type: string) {
  if (type === 'document') return (d: any) => d?.status === 'published'
  if (publicTypes().has(type)) return () => true
  throw new ApiError(403, `Records of type "${type}" are not public`)
}

async function collect<T>(ctx: Ctx, key: 'gates' | 'workItems' | 'metrics'): Promise<T[]> {
  const out: T[] = []
  for (const m of getModules()) {
    const fn = (m as any)[key]
    if (typeof fn !== 'function') continue
    try {
      const items = await fn(ctx)
      if (Array.isArray(items)) for (const it of items) out.push({ module: m.id, ...it })
    } catch (e: any) {
      console.error(`[overview] ${m.id}.${key} failed:`, e?.message || e)
    }
  }
  return out
}

export async function orgOverview(org: Rec<Org>, user: Rec<User> | null, role: Role) {
  const ctx = makeCtx({ user, role, org })
  const [gates, workItems, metrics] = await Promise.all([
    collect<Gate>(ctx, 'gates'),
    collect<WorkItem>(ctx, 'workItems'),
    collect<Metric>(ctx, 'metrics'),
  ])
  return { gates, workItems, metrics }
}

function readiness(gates: Gate[]) {
  const out: Record<string, { ok: number; total: number; pct: number }> = {}
  for (const p of [1, 2, 3, 4, 5]) {
    const g = gates.filter((x) => Number(x.phase) === p)
    const ok = g.filter((x) => x.ok).length
    out[p] = { ok, total: g.length, pct: g.length ? Math.round((ok / g.length) * 100) : 0 }
  }
  return out
}

// ---------------------------------------------------------------- auth
on('POST', '/api/auth/login', ({ body }) => {
  const user = findUserByEmail(body?.email)
  if (!user) throw new ApiError(401, 'No demo user with that email. Pick one of the demo cards.')
  const pw = String(body?.password ?? '')
  if (pw !== 'demo' && pw !== (user.data.password || 'demo')) throw new ApiError(401, 'Wrong password — every demo password is "demo".')
  return json({ ok: true, user: ctxUser(user) }, 200, { 'set-cookie': sessionCookie(user.id) })
})

on('POST', '/api/auth/logout', () => json({ ok: true }, 200, { 'set-cookie': clearCookie() }))

on('GET', '/api/auth/as', ({ url }) => {
  const user = findUserByEmail(url.searchParams.get('email') || '')
  let next = url.searchParams.get('next') || '/'
  if (!next.startsWith('/') || next.startsWith('//')) next = '/'
  if (!user) return new Response(null, { status: 302, headers: { location: '/login?error=unknown-user' } })
  return new Response(null, { status: 302, headers: { location: next, 'set-cookie': sessionCookie(user.id) } })
})

on('GET', '/api/auth/demo-users', () => {
  const orgs = store.list<Org>('org', null)
  const users = store.list<User>('user', null).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return {
    items: users.map((u) => ({
      id: u.id,
      name: u.data.name,
      email: u.data.email,
      title: u.data.title || '',
      firmRole: u.data.firmRole ?? null,
      orgs: u.data.firmRole
        ? []
        : store
            .listAll<any>('membership', { userId: u.id })
            .map((m) => {
              const o = orgs.find((x) => x.id === m.orgId)
              return o ? { id: o.id, name: o.data.name, role: m.data.role } : null
            })
            .filter(Boolean),
    })),
  }
})

on('GET', '/api/me', ({ req }) => {
  const user = currentUser(req)
  if (!user) return { user: null, orgs: [], firmRole: null }
  return { user: { ...ctxUser(user), title: user.data.title || '' }, orgs: orgsFor(user), firmRole: user.data.firmRole ?? null }
})

// ---------------------------------------------------------------- orgs
on('GET', '/api/orgs', ({ req }) => {
  const user = requireUser(req)
  const ids = new Set(orgsFor(user).map((o) => o.id))
  return { items: store.list<Org>('org', null).filter((o) => ids.has(o.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((o) => orgWithRole(o, roleFor(user, o.id))) }
})

on('POST', '/api/orgs', async ({ req, body }) => {
  const user = requireUser(req)
  const name = String(body?.name || '').trim()
  if (!name) throw new ApiError(400, 'Give the client a name')
  let slug = slugify(body?.slug || name)
  while (store.find('org', null, { slug } as any)) slug = `${slug}-${Math.floor(Math.random() * 90 + 10)}`
  const id = store.get(`org_${slug.replace(/-/g, '_')}`) ? newId('org') : `org_${slug.replace(/-/g, '_')}`
  const region = body?.region === 'eu' ? 'eu' : 'in'
  const data: Org = {
    legalName: name,
    country: region === 'eu' ? 'DE' : 'IN',
    sector: 'technology',
    size: '50-250',
    website: '',
    description: '',
    serviceLevel: user.data.firmRole ? 'managed' : 'self_serve',
    primaryConsultantId: user.data.firmRole === 'consultant' ? user.id : null,
    dsrPublishedDays: 30,
    catalogVersion: catalog.version || '2026.10',
    setupComplete: false,
    frameworks: [],
    ...body,
    name,
    slug,
    region,
  }
  const org = withActor(user.data.name, () => store.create<Org>('org', null, data, { id }))
  if (!user.data.firmRole) withActor(user.data.name, () => store.create('membership', org.id, { userId: user.id, role: 'privacy_manager' }))
  const ctx = makeCtx({ user, role: roleFor(user, org.id) || 'firm_admin', org })
  for (const m of getModules()) {
    if (!m.onOrgCreated) continue
    try {
      await withActor(user.data.name, () => m.onOrgCreated!(ctx))
    } catch (e: any) {
      console.error(`[orgs] ${m.id}.onOrgCreated failed:`, e?.message || e)
    }
  }
  return orgWithRole(store.get<Org>(org.id)!, roleFor(user, org.id))
})

on('GET', '/api/orgs/:orgId', ({ req, params }) => {
  const { org, role } = requireOrg(req, params.orgId)
  return orgWithRole(org, role)
})

on('PATCH', '/api/orgs/:orgId', ({ req, params, body }) => {
  const { user, role } = requireOrg(req, params.orgId)
  const patch = { ...(body || {}) }
  delete patch.slug
  const rec = withActor(user.data.name, () => store.update<Org>(params.orgId, patch))
  return orgWithRole(rec, role)
})

on('GET', '/api/orgs/:orgId/members', ({ req, params }) => {
  requireOrg(req, params.orgId)
  const users = store.list<User>('user', null)
  const members = store.list<any>('membership', params.orgId).map((m) => {
    const u = users.find((x) => x.id === m.data.userId)
    return { id: m.id, userId: m.data.userId, role: m.data.role, name: u?.data.name || 'Unknown', email: u?.data.email || '', title: u?.data.title || '', createdAt: m.createdAt, kind: 'client' }
  })
  const firm = users
    .filter((u) => u.data.firmRole)
    .map((u) => ({ id: `firm_${u.id}`, userId: u.id, role: u.data.firmRole === 'admin' ? 'firm_admin' : 'consultant', name: u.data.name, email: u.data.email, title: u.data.title || '', createdAt: u.createdAt, kind: 'firm' }))
  return { items: [...members.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), ...firm] }
})

on('POST', '/api/orgs/:orgId/members', ({ req, params, body }) => {
  const { user, org } = requireOrg(req, params.orgId)
  const email = String(body?.email || '').trim().toLowerCase()
  const name = String(body?.name || '').trim() || email.split('@')[0]
  const role = body?.role || 'privacy_analyst'
  if (!email) throw new ApiError(400, 'Enter an email address')
  return withActor(user.data.name, () => {
    let u = findUserByEmail(email)
    if (!u) u = store.create<User>('user', null, { name, email, password: 'demo', firmRole: null, title: body?.title || '' })
    const existing = store.find('membership', params.orgId, { userId: u.id })
    if (existing) return store.update(existing.id, { role })
    const m = store.create('membership', params.orgId, { userId: u.id, role })
    makeCtx({ user, role: 'firm_admin', org }).mail(email, `You've been added to ${org.data.name} on Secomp`, `Hi ${name.split(' ')[0]},\n\n${user.data.name} added you to **${org.data.name}** as ${String(role).replace(/_/g, ' ')}.\n\nSign in at [the Secomp demo](/login) with your email and the password **demo**.`, { kind: 'invite', link: '/login' })
    return m
  })
})

on('PATCH', '/api/orgs/:orgId/members/:id', ({ req, params, body }) => {
  const { user } = requireOrg(req, params.orgId)
  return withActor(user.data.name, () => store.update(params.id, { role: body?.role }))
})

on('DELETE', '/api/orgs/:orgId/members/:id', ({ req, params }) => {
  const { user } = requireOrg(req, params.orgId)
  withActor(user.data.name, () => store.remove(params.id))
  return { ok: true }
})

on('POST', '/api/orgs/:orgId/links', ({ req, params, body }) => {
  const { user, org, role } = requireOrg(req, params.orgId)
  const b = body || {}
  if (!b.email) throw new ApiError(400, 'This person has no email address')
  const ctx = makeCtx({ user, role, org })
  const r = withActor(ctx.actor, () =>
    ctx.createLink({ kind: b.kind || 'generic', subjectType: b.subjectType || 'org', subjectId: b.subjectId || org.id, personId: b.personId, email: b.email, name: b.name, label: b.label || 'Your input is needed', days: b.days }),
  )
  return r
})

on('GET', '/api/orgs/:orgId/overview', async ({ req, params }) => {
  const { user, org, role } = requireOrg(req, params.orgId)
  return orgOverview(org, user, role)
})

on('POST', '/api/orgs/:orgId/actions/:module/:action', async ({ req, params, body }) => {
  const { user, org, role } = requireOrg(req, params.orgId)
  const ctx = makeCtx({ user, role, org })
  return runModuleFn('actions', params.module, params.action, ctx, body)
})

on('POST', '/api/orgs/:orgId/import/:type', ({ req, params, body }) => {
  const { user } = requireOrg(req, params.orgId)
  const items: any[] = Array.isArray(body?.items) ? body.items : []
  return withActor(user.data.name, () => ({ items: store.transaction(() => items.map((d) => store.create(params.type, params.orgId, d))) }))
})

// generic records
on('GET', '/api/orgs/:orgId/records/:type', ({ req, url, params }) => {
  requireOrg(req, params.orgId)
  const items = store.list(params.type, params.orgId, parseWhere(url))
  return { items: items.slice(0, limitOf(url, 5000)) }
})

on('POST', '/api/orgs/:orgId/records/:type', ({ req, params, body }) => {
  const { user } = requireOrg(req, params.orgId)
  return withActor(user.data.name, () => store.create(params.type, params.orgId, body || {}))
})

function orgRecord(orgId: string, type: string, id: string) {
  const rec = store.get(id)
  if (!rec || rec.orgId !== orgId || rec.type !== type) throw new ApiError(404, `${type} ${id} not found`)
  return rec
}

on('GET', '/api/orgs/:orgId/records/:type/:id', ({ req, params }) => {
  requireOrg(req, params.orgId)
  return orgRecord(params.orgId, params.type, params.id)
})

on('PATCH', '/api/orgs/:orgId/records/:type/:id', ({ req, params, body }) => {
  const { user } = requireOrg(req, params.orgId)
  orgRecord(params.orgId, params.type, params.id)
  return withActor(user.data.name, () => store.update(params.id, body || {}))
})

on('DELETE', '/api/orgs/:orgId/records/:type/:id', ({ req, params }) => {
  const { user } = requireOrg(req, params.orgId)
  orgRecord(params.orgId, params.type, params.id)
  withActor(user.data.name, () => store.remove(params.id))
  return { ok: true }
})

// ---------------------------------------------------------------- firm
on('GET', '/api/firm/overview', async ({ req }) => {
  const user = requireUser(req)
  const visible = orgsFor(user)
  const users = store.list<User>('user', null)
  const out: any[] = []
  for (const o of visible) {
    const org = store.get<Org>(o.id)!
    const ov = await orgOverview(org, user, o.role)
    const consultant = users.find((u) => u.id === org.data.primaryConsultantId)
    out.push({
      id: org.id,
      name: org.data.name,
      slug: org.data.slug,
      sector: org.data.sector || '',
      region: org.data.region || 'in',
      serviceLevel: org.data.serviceLevel || 'managed',
      consultant: consultant ? { id: consultant.id, name: consultant.data.name } : null,
      readiness: readiness(ov.gates),
      gates: ov.gates,
      metrics: ov.metrics,
      workItems: {
        total: ov.workItems.length,
        high: ov.workItems.filter((w) => w.severity === 'high').length,
        medium: ov.workItems.filter((w) => w.severity === 'medium').length,
        low: ov.workItems.filter((w) => w.severity === 'low').length,
        top: ov.workItems.slice(0, 5),
      },
      counts: {
        people: store.count('person', org.id),
        activities: store.count('activity', org.id),
        openTasks: store.count('task', org.id, { status: 'open' }),
        vendors: store.count('vendor', org.id),
      },
    })
  }
  return { orgs: out }
})

// ---------------------------------------------------------------- links
on('GET', '/api/links/:token', ({ params }) => {
  const link = linkByToken(params.token)
  const org = link.orgId ? store.get<Org>(link.orgId) : null
  const person = link.data.personId ? store.get<Person>(link.data.personId) : null
  const subject = link.data.subjectId ? store.get(link.data.subjectId) : null
  return { link, org: org ? { ...org, public: publicOrg(org) } : null, person, subject, demoCode: DEMO_CODE }
})

on('POST', '/api/links/:token/verify', ({ params, body }) => {
  const link = linkByToken(params.token)
  const code = String(body?.code || '').replace(/\s+/g, '')
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'Enter the 6-digit code from the email')
  store.update(link.id, { verifiedAt: nowIso() }, { actor: link.data.name || link.data.email, silent: true })
  return { ok: true }
})

function linkCtx(link: Rec<Link>) {
  const org = link.orgId ? store.get<Org>(link.orgId) : null
  const person = link.data.personId ? store.get<Person>(link.data.personId) : null
  return makeCtx({ role: 'link', org, link, person, actor: link.data.name || person?.data?.name || link.data.email })
}

on('POST', '/api/links/:token/actions/:module/:action', async ({ params, body }) => {
  const link = linkByToken(params.token)
  return runModuleFn('linkActions', params.module, params.action, linkCtx(link), body)
})

on('GET', '/api/links/:token/records/:type', ({ url, params }) => {
  const link = linkByToken(params.token)
  return { items: store.list(params.type, link.orgId, parseWhere(url)).slice(0, limitOf(url, 5000)) }
})

on('GET', '/api/links/:token/records/:type/:id', ({ params }) => {
  const link = linkByToken(params.token)
  return orgRecord(link.orgId!, params.type, params.id)
})

on('POST', '/api/links/:token/records/:type', ({ params, body }) => {
  const link = linkByToken(params.token)
  return withActor(link.data.name || link.data.email, () => store.create(params.type, link.orgId, body || {}))
})

on('PATCH', '/api/links/:token/records/:type/:id', ({ params, body }) => {
  const link = linkByToken(params.token)
  orgRecord(link.orgId!, params.type, params.id)
  return withActor(link.data.name || link.data.email, () => store.update(params.id, body || {}))
})

// ---------------------------------------------------------------- public
on('GET', '/api/public/:orgSlug', ({ params }) => ({ org: publicOrg(orgBySlug(params.orgSlug)) }))

on('POST', '/api/public/:orgSlug/actions/:module/:action', async ({ params, body }) => {
  const org = orgBySlug(params.orgSlug)
  const ctx = makeCtx({ role: 'public', org, actor: body?.name || body?.email || 'Website visitor' })
  return runModuleFn('publicActions', params.module, params.action, ctx, body)
})

on('GET', '/api/public/:orgSlug/records/:type', ({ url, params }) => {
  const org = orgBySlug(params.orgSlug)
  const allow = publicFilter(params.type)
  const where = parseWhere(url)
  const items = store.list(params.type, org.id, where).filter((r) => allow(r.data))
  return { items: items.slice(0, limitOf(url, 5000)) }
})

on('GET', '/api/public/:orgSlug/records/:type/:id', ({ params }) => {
  const org = orgBySlug(params.orgSlug)
  const allow = publicFilter(params.type)
  const rec = orgRecord(org.id, params.type, params.id)
  if (!allow(rec.data)) throw new ApiError(404, 'Not found')
  return rec
})

// ---------------------------------------------------------------- employee portal
on('POST', '/api/employee/:orgSlug/start', ({ params, body }) => {
  const org = orgBySlug(params.orgSlug)
  const person = personByEmail(org.id, body?.email)
  if (!person) throw new ApiError(404, `We couldn't find an employee of ${org.data.name} with that email`)
  return { ok: true, person, demoCode: DEMO_CODE }
})

on('POST', '/api/employee/:orgSlug/actions/:module/:action', async ({ params, body }) => {
  const org = orgBySlug(params.orgSlug)
  const person = personByEmail(org.id, body?.email)
  if (!person) throw new ApiError(401, 'Please sign in to the employee portal again')
  const ctx = makeCtx({ role: 'employee', org, person, actor: person.data.name })
  return runModuleFn('employeeActions', params.module, params.action, ctx, body)
})

on('GET', '/api/employee/:orgSlug/records/:type', ({ url, params }) => {
  const org = orgBySlug(params.orgSlug)
  return { items: store.list(params.type, org.id, parseWhere(url)).slice(0, limitOf(url, 5000)) }
})

on('GET', '/api/employee/:orgSlug/records/:type/:id', ({ params }) => {
  const org = orgBySlug(params.orgSlug)
  return orgRecord(org.id, params.type, params.id)
})

// ---------------------------------------------------------------- misc
on('GET', '/api/catalog', () => catalog)

on('GET', '/api/outbox', ({ url }) => {
  const orgId = url.searchParams.get('orgId')
  const items = orgId ? store.list('outbox', orgId) : store.listAll('outbox')
  return { items: items.slice(0, limitOf(url, 300)) }
})

on('GET', '/api/activity', ({ req, url }) => {
  requireUser(req)
  const orgId = url.searchParams.get('orgId')
  const recType = url.searchParams.get('type')
  const actor = url.searchParams.get('actor')
  let items = orgId ? store.list<any>('audit', orgId) : store.listAll<any>('audit')
  if (recType) items = items.filter((a) => a.data.recType === recType)
  if (actor) items = items.filter((a) => a.data.actor === actor)
  return { items: items.slice(0, limitOf(url, 500)) }
})

on('POST', '/api/dev/reset', async () => {
  const { seedAll } = await import('../seed/index.ts')
  const summary = await seedAll()
  return { ok: true, ...summary }
})

on('GET', '/api/health', () => ({ ok: true, modules: getModules().map((m) => m.id), catalogVersion: catalog.version }))

// ---------------------------------------------------------------- entry
export async function handleApi(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const path = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  const method = req.method.toUpperCase()
  let found: { handler: Handler; params: Record<string, string> } | null = null
  let pathMatched = false
  for (const r of routes) {
    const params = matchRoute(r.parts, path)
    if (!params) continue
    pathMatched = true
    if (r.method === method) {
      found = { handler: r.handler, params }
      break
    }
  }
  if (!found) return json({ error: pathMatched ? 'Method not allowed' : `No API route for ${method} ${url.pathname}` }, pathMatched ? 405 : 404)
  let body: any = undefined
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      const text = await req.text()
      body = text ? JSON.parse(text) : {}
    } catch {
      body = {}
    }
  }
  try {
    const user = currentUser(req)
    const result = await withActor(user?.data?.name || 'System', () => found!.handler({ req, url, params: found!.params, body }))
    if (result instanceof Response) return result
    return json(result === undefined ? { ok: true } : result)
  } catch (e: any) {
    if (e instanceof ApiError || (typeof e?.status === 'number' && e.status >= 400 && e.status < 600)) return json({ error: e.message }, e.status)
    console.error(`[api] ${method} ${url.pathname} failed:`, e)
    return json({ error: e?.message || 'Something went wrong' }, 500)
  }
}
