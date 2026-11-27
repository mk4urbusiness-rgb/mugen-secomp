// API helpers and React hooks (docs/DEMO.md §4.2). Simple fetch wrappers; errors toast automatically.
import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { EmployeeInfo, LinkInfo, Me, PublicOrg, Rec } from './shell/types'
import { toast } from './ui/toast'

export type { Rec } from './shell/types'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// ------------------------------------------------------------------ change events
// Every successful POST/PATCH/DELETE fires 'secomp:mutate'; mounted data hooks refetch.
const MUTATE = 'secomp:mutate'
let mutateTimer: any = null
function emitMutate() {
  if (mutateTimer) return
  mutateTimer = setTimeout(() => {
    mutateTimer = null
    window.dispatchEvent(new Event(MUTATE))
  }, 30)
}
export function onMutate(fn: () => void) {
  window.addEventListener(MUTATE, fn)
  return () => window.removeEventListener(MUTATE, fn)
}
/** Ask every mounted data hook to refetch. */
export const refreshAll = emitMutate

// ------------------------------------------------------------------ fetch
export interface ReqOpts {
  /** Do not toast on error. */
  quiet?: boolean
}

function toUrl(path: string) {
  if (/^https?:\/\//.test(path)) return path
  if (path === '/api' || path.startsWith('/api/')) return path
  return '/api' + (path.startsWith('/') ? path : '/' + path)
}

// Identical GETs that are in flight at the same time share one request.
const inflight = new Map<string, Promise<any>>()

function request<T>(method: string, path: string, body?: any, opts: ReqOpts = {}): Promise<T> {
  if (method !== 'GET') return doRequest<T>(method, path, body, opts)
  const key = toUrl(path)
  const hit = inflight.get(key)
  if (hit) return hit as Promise<T>
  const p = doRequest<T>(method, path, body, opts).finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

async function doRequest<T>(method: string, path: string, body?: any, opts: ReqOpts = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(toUrl(path), {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    const msg = 'Cannot reach the Secomp server — is it running?'
    if (!opts.quiet) toast(msg, 'danger')
    throw new ApiError(0, msg)
  }
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const msg = (data && typeof data === 'object' && data.error) || `Request failed (${res.status})`
    if (!opts.quiet) toast(msg, 'danger')
    throw new ApiError(res.status, msg)
  }
  if (method !== 'GET') emitMutate()
  return data as T
}

/** Paths may be given with or without the /api prefix: api.get('/orgs') === api.get('/api/orgs'). */
export const api = {
  get: <T = any>(path: string, opts?: ReqOpts) => request<T>('GET', path, undefined, opts),
  post: <T = any>(path: string, body?: any, opts?: ReqOpts) => request<T>('POST', path, body ?? {}, opts),
  patch: <T = any>(path: string, body?: any, opts?: ReqOpts) => request<T>('PATCH', path, body ?? {}, opts),
  put: <T = any>(path: string, body?: any, opts?: ReqOpts) => request<T>('PUT', path, body ?? {}, opts),
  del: <T = any>(path: string, opts?: ReqOpts) => request<T>('DELETE', path, undefined, opts),
}

function qs(where?: any) {
  if (!where || (typeof where === 'object' && !Object.keys(where).length)) return ''
  return `?where=${encodeURIComponent(JSON.stringify(where))}`
}

// ------------------------------------------------------------------ generic data hook
const EMPTY: any[] = []

/** GET a path and keep it fresh (refetches after any mutation). path = null → idle. */
export function useApi<T = any>(path: string | null, opts: { quiet?: boolean; live?: boolean } = {}) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null; path: string | null }>({ data: null, loading: !!path, error: null, path })
  const seq = useRef(0)
  const quiet = !!opts.quiet
  const load = useCallback(async () => {
    if (!path) return
    const n = ++seq.current
    try {
      const d = await api.get<T>(path, { quiet })
      if (n === seq.current) setState({ data: d, loading: false, error: null, path })
    } catch (e: any) {
      if (n === seq.current) setState((s) => ({ ...s, loading: false, error: e?.message || 'Failed', path }))
    }
  }, [path, quiet])
  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null, path })
      return
    }
    setState((s) => (s.path === path ? { ...s, loading: true } : { data: null, loading: true, error: null, path }))
    load()
  }, [load, path])
  useEffect(() => {
    if (opts.live === false) return
    return onMutate(() => {
      load()
    })
  }, [load, opts.live])
  const data = state.path === path ? state.data : null
  return { data, loading: state.loading || state.path !== path, error: state.error, reload: load }
}

// ------------------------------------------------------------------ scoped helpers (org / link / public / employee)
export interface ScopedApi {
  base: string
  get<T = any>(sub: string): Promise<T>
  post<T = any>(sub: string, body?: any): Promise<T>
  list<T = any>(type: string, where?: any): Promise<Rec<T>[]>
  getRecord<T = any>(type: string, id: string): Promise<Rec<T>>
  action<T = any>(module: string, action: string, body?: any): Promise<T>
  records: {
    create<T = any>(type: string, data: Partial<T>): Promise<Rec<T>>
    update<T = any>(type: string, id: string, patch: Partial<T>): Promise<Rec<T>>
    remove(type: string, id: string): Promise<any>
  }
  useRecords<T = any>(type: string, where?: any): { items: Rec<T>[]; loading: boolean; reload: () => Promise<void>; error: string | null }
  useRecord<T = any>(type: string, id: string | null | undefined): { rec: Rec<T> | null; loading: boolean; reload: () => Promise<void>; error: string | null }
  useAction<T = any>(module: string, action: string): (body?: any) => Promise<T>
}

function makeScope(base: string, extraBody?: () => Record<string, any>): ScopedApi {
  const withExtra = (body: any) => ({ ...(extraBody ? extraBody() : {}), ...(body || {}) })
  return {
    base,
    get: (sub) => api.get(`${base}${sub.startsWith('/') ? sub : '/' + sub}`),
    post: (sub, body) => api.post(`${base}${sub.startsWith('/') ? sub : '/' + sub}`, withExtra(body)),
    list: async (type, where) => (await api.get<{ items: Rec[] }>(`${base}/records/${type}${qs(where)}`)).items,
    getRecord: (type, id) => api.get(`${base}/records/${type}/${id}`),
    action: (module, action, body) => api.post(`${base}/actions/${module}/${action}`, withExtra(body)),
    records: {
      create: (type, data) => api.post(`${base}/records/${type}`, data),
      update: (type, id, patch) => api.patch(`${base}/records/${type}/${id}`, patch),
      remove: (type, id) => api.del(`${base}/records/${type}/${id}`),
    },
    useRecords<T = any>(type: string, where?: any) {
      const { data, loading, reload, error } = useApi<{ items: Rec<T>[] }>(type ? `${base}/records/${type}${qs(where)}` : null)
      return { items: (data?.items as Rec<T>[]) || EMPTY, loading, reload, error }
    },
    useRecord<T = any>(type: string, id: string | null | undefined) {
      const { data, loading, reload, error } = useApi<Rec<T>>(id ? `${base}/records/${type}/${id}` : null)
      return { rec: data, loading, reload, error }
    },
    useAction<T = any>(module: string, action: string) {
      return useCallback((body?: any) => api.post<T>(`${base}/actions/${module}/${action}`, withExtra(body)), [module, action])
    },
  }
}

/** Records, actions and hooks for link holders (/l/:token pages). */
export function linkApi(token: string) {
  return makeScope(`/api/links/${token}`)
}
/** Records (published documents + module publicTypes) and actions for public pages. */
export function publicApi(slug: string) {
  return makeScope(`/api/public/${slug}`)
}
/** Records and actions for the employee portal. Actions automatically include { email } of the signed-in employee. */
export function employeeApi(slug: string) {
  return makeScope(`/api/employee/${slug}`, () => ({ email: getEmployeeSession(slug)?.email }))
}

// ------------------------------------------------------------------ me
let meCache: Me | null = null
let mePromise: Promise<Me> | null = null
const meSubs = new Set<() => void>()

export async function loadMe(force = false): Promise<Me> {
  if (meCache && !force) return meCache
  if (!mePromise || force) {
    mePromise = api
      .get<Me>('/api/me', { quiet: true })
      .catch(() => ({ user: null, orgs: [], firmRole: null }) as Me)
      .then((m) => {
        meCache = m
        mePromise = null
        for (const s of meSubs) s()
        return m
      })
  }
  return mePromise
}

export function useMe() {
  const [, setN] = useState(0)
  useEffect(() => {
    const fn = () => setN((n) => n + 1)
    meSubs.add(fn)
    if (!meCache) loadMe()
    return () => {
      meSubs.delete(fn)
    }
  }, [])
  return { me: meCache, loading: !meCache, reload: () => loadMe(true) }
}

export async function signOut() {
  await api.post('/api/auth/logout', {}, { quiet: true }).catch(() => {})
  await loadMe(true)
}

/** One-click demo sign-in (full page load so the cookie is set). */
export function signInAs(email: string, next = '/') {
  window.location.href = `/api/auth/as?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`
}

// ------------------------------------------------------------------ org context
export interface OrgCtx {
  org: (Rec<any> & { role: string }) | null
  orgId: string
  role: string
  reload: () => Promise<void>
}

export const OrgContext = createContext<OrgCtx | null>(null)

/** Set by OrgShell while rendering — used by the non-hook helpers (records.*, orgPath). */
export let currentOrgId = ''
export function setCurrentOrgId(id: string) {
  currentOrgId = id
}

export function useOrg(): OrgCtx {
  const c = useContext(OrgContext)
  return c || { org: null, orgId: currentOrgId, role: '', reload: async () => {} }
}

/** Absolute client path inside the current org: orgPath('ropa/act_nv01') → /o/org_nirvaya/ropa/act_nv01 */
export function orgPath(rel = '', orgId = currentOrgId) {
  const r = rel.replace(/^\/+/, '')
  return r ? `/o/${orgId}/${r}` : `/o/${orgId}`
}
export function useOrgPath() {
  const { orgId } = useOrg()
  return useCallback((rel = '') => orgPath(rel, orgId), [orgId])
}

function orgBase(orgId: string) {
  return `/api/orgs/${orgId}`
}

/** Records of a type for the current org: { items, loading, reload }. where = exact-match filter on data fields. */
export function useRecords<T = any>(type: string, where?: any) {
  const { orgId } = useOrg()
  const { data, loading, reload, error } = useApi<{ items: Rec<T>[] }>(orgId && type ? `${orgBase(orgId)}/records/${type}${qs(where)}` : null)
  return { items: (data?.items as Rec<T>[]) || (EMPTY as Rec<T>[]), loading, reload, error }
}

export function useRecord<T = any>(type: string, id: string | null | undefined) {
  const { orgId } = useOrg()
  const { data, loading, reload, error } = useApi<Rec<T>>(orgId && id ? `${orgBase(orgId)}/records/${type}/${id}` : null)
  return { rec: data, loading, reload, error }
}

/** const run = useAction('ropa', 'submit'); await run({ id }) → the action's return value. */
export function useAction<T = any>(module: string, action: string) {
  const { orgId } = useOrg()
  return useCallback((body?: any) => api.post<T>(`${orgBase(orgId || currentOrgId)}/actions/${module}/${action}`, body ?? {}), [orgId, module, action])
}

/** Call a module action without the hook (current org). */
export function runAction<T = any>(module: string, action: string, body?: any) {
  return api.post<T>(`${orgBase(currentOrgId)}/actions/${module}/${action}`, body ?? {})
}

/** Generic CRUD for the current org (body = data; update merges). */
export const records = {
  list: async <T = any>(type: string, where?: any) => (await api.get<{ items: Rec<T>[] }>(`${orgBase(currentOrgId)}/records/${type}${qs(where)}`)).items,
  get: <T = any>(type: string, id: string) => api.get<Rec<T>>(`${orgBase(currentOrgId)}/records/${type}/${id}`),
  create: <T = any>(type: string, data: Partial<T> | any) => api.post<Rec<T>>(`${orgBase(currentOrgId)}/records/${type}`, data),
  update: <T = any>(type: string, id: string, patch: Partial<T> | any) => api.patch<Rec<T>>(`${orgBase(currentOrgId)}/records/${type}/${id}`, patch),
  remove: (type: string, id: string) => api.del(`${orgBase(currentOrgId)}/records/${type}/${id}`),
}

/** Create a private link (and its email in the demo mailbox) for the current org. */
export function createLink(body: { kind: string; subjectType: string; subjectId: string; personId?: string; email: string; name?: string; label: string; days?: number }) {
  return api.post<{ url: string; token: string; link: Rec<any> }>(`${orgBase(currentOrgId)}/links`, body)
}

/** Aggregated { gates, workItems, metrics } of the current org. */
export function useOverview() {
  const { orgId } = useOrg()
  const { data, loading, reload } = useApi<{ gates: any[]; workItems: any[]; metrics: any[] }>(orgId ? `${orgBase(orgId)}/overview` : null, { quiet: true })
  return { overview: data || { gates: [], workItems: [], metrics: [] }, loading, reload }
}

// ------------------------------------------------------------------ catalog
export const EMPTY_CATALOG: any = {
  version: '',
  frameworks: [],
  domains: [],
  controls: [],
  applicabilityQuestions: [],
  countries: [],
  localisationRules: [],
  dataCategories: [],
  subjectCategories: [],
  lawfulBases: [],
  dpiaCriteria: [],
  notificationRules: [],
  dsrRules: [],
  retentionRules: [],
  languages: [],
  deadlines: [],
  sectors: [],
  policyTemplates: [],
  noticeSections: [],
  vendorQuestionnaires: { tier1: [], tier2: [], tier3: [] },
  dpaClauses: [],
  sccModules: [],
  cookies: [],
  trainingModules: [],
  regulatorySources: [],
  ropaQuestions: [],
  ready: false,
}
let catalogCache: any = null
let catalogPromise: Promise<any> | null = null
const catSubs = new Set<() => void>()

export function loadCatalog(): Promise<any> {
  if (catalogCache) return Promise.resolve(catalogCache)
  if (!catalogPromise)
    catalogPromise = api
      .get('/api/catalog', { quiet: true })
      .then((c) => {
        catalogCache = { ...EMPTY_CATALOG, ...c, ready: true }
        for (const s of catSubs) s()
        return catalogCache
      })
      .catch(() => {
        catalogPromise = null
        return EMPTY_CATALOG
      })
  return catalogPromise
}

/** The law library (cached). Returns an empty catalog (all arrays empty, ready=false) until it has loaded. */
export function useCatalog(): any {
  const [, setN] = useState(0)
  useEffect(() => {
    if (catalogCache) return
    const fn = () => setN((n) => n + 1)
    catSubs.add(fn)
    loadCatalog()
    return () => {
      catSubs.delete(fn)
    }
  }, [])
  return catalogCache || EMPTY_CATALOG
}

/** Label lookups from the catalog, e.g. labelOf(catalog.dataCategories, 'health') → 'Health data'. */
export function labelOf(list: Array<{ key?: string; id?: string; code?: string; label?: string; name?: string; title?: string }>, key: string): string {
  const hit = (list || []).find((x) => x.key === key || x.id === key || x.code === key)
  return (hit && (hit.label || hit.name || hit.title)) || key
}

// ------------------------------------------------------------------ link / public / employee contexts
export const LinkContext = createContext<LinkInfo | null>(null)
export function useLink(): LinkInfo | null {
  return useContext(LinkContext)
}

export const PublicOrgContext = createContext<PublicOrg | null>(null)
export function usePublicOrg(): PublicOrg | null {
  return useContext(PublicOrgContext)
}

export const EmployeeContext = createContext<EmployeeInfo | null>(null)
/** Inside the employee portal: { email, person, org, slug, signOut }. */
export function useEmployee(): EmployeeInfo | null {
  return useContext(EmployeeContext)
}

const EMP_KEY = (slug: string) => `secomp_employee_${slug}`
export function getEmployeeSession(slug: string): { email: string; person: Rec<any> } | null {
  try {
    const raw = sessionStorage.getItem(EMP_KEY(slug))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
export function setEmployeeSession(slug: string, v: { email: string; person: Rec<any> } | null) {
  try {
    if (v) sessionStorage.setItem(EMP_KEY(slug), JSON.stringify(v))
    else sessionStorage.removeItem(EMP_KEY(slug))
  } catch {}
}

/** Small helper so non-JSX files can render providers. */
export function provide<T>(Ctx: React.Context<T>, value: T, children: ReactNode) {
  return createElement(Ctx.Provider, { value }, children)
}
