// Collects what the 20 web modules contribute (nav, routes, link/public/employee pages, firm pages).
import { matchPath } from 'react-router-dom'
import { modules } from '../modules'
import type { EmployeePage, NavItem, PublicOrg, RouteDef, WebModule } from './types'

export { modules }

export type NavEntry = NavItem & { module: string }

export const GROUPS: Array<{ key: string; title: string; phase?: number }> = [
  { key: 'home', title: 'Home' },
  { key: 'phase1', title: '1 · Scope', phase: 1 },
  { key: 'phase2', title: '2 · Discover & assess', phase: 2 },
  { key: 'phase3', title: '3 · Design', phase: 3 },
  { key: 'phase4', title: '4 · Operate', phase: 4 },
  { key: 'phase5', title: '5 · Assure', phase: 5 },
  { key: 'settings', title: 'Settings' },
]

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch (e) {
    console.error('[modules]', e)
    return fallback
  }
}

export function moduleNav(): NavEntry[] {
  return safe(() => modules.flatMap((m: WebModule) => (m?.nav || []).map((n) => ({ ...n, module: m.id }))), [])
}

export function moduleRoutes(): Array<RouteDef & { module: string }> {
  return safe(() => modules.flatMap((m: WebModule) => (m?.routes || []).filter((r) => r && typeof r.path === 'string').map((r) => ({ ...r, module: m.id }))), [])
}

export function firmRoutes(): Array<RouteDef & { module: string }> {
  return safe(() => modules.flatMap((m: WebModule) => (m?.firmRoutes || []).filter((r) => r && typeof r.path === 'string').map((r) => ({ ...r, module: m.id }))), [])
}

export function firmNav(): NavEntry[] {
  return safe(() => modules.flatMap((m: WebModule) => (m?.firmNav || []).map((n) => ({ ...n, module: m.id }))), [])
}

export function linkPageFor(kind: string) {
  for (const m of modules) {
    const C = m?.linkPages?.[kind]
    if (C) return { Component: C, module: m.id }
  }
  return null
}

export function publicPageFor(page: string) {
  for (const m of modules) {
    const C = m?.publicPages?.[page]
    if (C) return { Component: C as React.ComponentType<{ org: PublicOrg }>, module: m.id }
  }
  return null
}

export function publicPageList(): Array<{ page: string; label: string; description?: string; module: string }> {
  const out: Array<{ page: string; label: string; description?: string; module: string }> = []
  for (const m of modules) {
    for (const key of Object.keys(m?.publicPages || {})) {
      const meta = (m.publicLinks || []).find((l) => l.page === key)
      // A module that labels its public pages lists only those; the others (e.g. a download page that needs a token) stay unlisted.
      if (!meta && (m.publicLinks || []).length) continue
      out.push({ page: key, label: meta?.label || key.replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), description: meta?.description, module: m.id })
    }
  }
  return out
}

export function employeePages(): Array<EmployeePage & { module: string }> {
  return safe(() => modules.flatMap((m: WebModule) => (m?.employeePages || []).map((p) => ({ ...p, module: m.id }))), [])
}

/** Find a client path for a record reference, if a module has a matching route. */
export function hrefFor(orgId: string, refType: string | undefined, refId: string | undefined): string | null {
  if (!refType) return null
  const candidates: Record<string, string[]> = {
    activity: [`ropa/${refId}`, 'ropa'],
    vendor: [`vendors/${refId}`, 'vendors'],
    flow: [`flows/${refId}`, 'flows'],
    finding: [`assurance/findings/${refId}`, `assurance/${refId}`, 'assurance'],
    risk: [`governance/risks/${refId}`, 'governance/risks', `dpia/risks/${refId}`, 'dpia/risks', 'risks'],
    system: [`discovery/systems/${refId}`, `discovery/${refId}`, 'discovery'],
    document: [`policies/${refId}`, 'policies'],
    org: ['', 'settings/profile'],
    'dpia.assessment': [`dpia/${refId}`, 'dpia'],
    'rights.request': [`rights/${refId}`, 'rights'],
    'incidents.incident': [`incidents/${refId}`, 'incidents'],
  }
  const list = candidates[refType] || [`${refType.split('.')[0]}/${refId}`, refType.split('.')[0]]
  const routes = moduleRoutes()
  for (const c of list) {
    if (c === '') return `/o/${orgId}`
    if (c.startsWith('settings/')) return `/o/${orgId}/${c}`
    if (routes.some((r) => r.path && matchPath({ path: r.path, end: true }, c))) return `/o/${orgId}/${c}`
  }
  return null
}
