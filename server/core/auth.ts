// Demo auth: cookie secomp_user=<userId>. No real security — this is a demo.
import { store } from './store'
import type { Org, Rec, Role, User } from './types'
import { ApiError } from './util'

export const COOKIE = 'secomp_user'

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get('cookie') || ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

export function sessionCookie(userId: string) {
  return `${COOKIE}=${encodeURIComponent(userId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`
}

export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}

export function currentUser(req: Request): Rec<User> | null {
  const id = readCookie(req, COOKIE)
  if (!id) return null
  const u = store.get<User>(id)
  return u && u.type === 'user' ? u : null
}

export function findUserByEmail(email: string): Rec<User> | null {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return null
  return store.find<User>('user', null, (d) => String(d.email).toLowerCase() === e)
}

/** Role of a user inside an org: firm admin / consultant can open every org; others need a membership. */
export function roleFor(user: Rec<User> | null, orgId: string): Role | null {
  if (!user) return null
  if (user.data.firmRole === 'admin') return 'firm_admin'
  if (user.data.firmRole === 'consultant') return 'consultant'
  const m = store.find<any>('membership', orgId, { userId: user.id })
  return (m?.data?.role as Role) || null
}

export function orgsFor(user: Rec<User> | null): Array<{ id: string; name: string; slug: string; role: Role }> {
  if (!user) return []
  const orgs = store.list<Org>('org', null).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const out: Array<{ id: string; name: string; slug: string; role: Role }> = []
  for (const o of orgs) {
    const role = roleFor(user, o.id)
    if (role) out.push({ id: o.id, name: o.data.name, slug: o.data.slug, role })
  }
  return out
}

export function requireUser(req: Request): Rec<User> {
  const u = currentUser(req)
  if (!u) throw new ApiError(401, 'Please sign in')
  return u
}

export function requireOrg(req: Request, orgId: string): { user: Rec<User>; org: Rec<Org>; role: Role } {
  const user = requireUser(req)
  const org = store.get<Org>(orgId)
  if (!org || org.type !== 'org') throw new ApiError(404, 'Client not found')
  const role = roleFor(user, orgId)
  if (!role) throw new ApiError(403, 'You do not have access to this client')
  return { user, org, role }
}

export function orgBySlug(slug: string): Rec<Org> {
  const org = store.find<Org>('org', null, { slug } as any)
  if (!org) throw new ApiError(404, 'Organisation not found')
  return org
}
