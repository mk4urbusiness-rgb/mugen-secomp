// The client workspace frame: dark sidebar (nav grouped by phase), top bar, and all /o/:orgId/* routes.
import { ArrowLeft, Building2, Contact, History, LayoutDashboard, ListChecks, Network, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { api, ApiError, OrgContext, setCurrentOrgId, useApi, useMe } from '../api'
import type { OrgCtx } from '../api'
import { ActivityLog } from '../pages/ActivityLog'
import { ClientProfile } from '../pages/ClientProfile'
import { Departments } from '../pages/Departments'
import { Members } from '../pages/Members'
import { NotFound } from '../pages/NotFound'
import { OrgHome } from '../pages/OrgHome'
import { PeoplePage } from '../pages/People'
import { TasksPage } from '../pages/Tasks'
import { Button, EmptyState, LoadingBlock, renderIcon, roleLabel } from '../ui'
import { BrandMark, DemoBadge, OrgMark, OrgSwitcher, OutboxLink, UserMenu } from './chrome'
import { ErrorBoundary } from './ErrorBoundary'
import { GROUPS, moduleNav, moduleRoutes } from './registry'
import type { NavEntry } from './registry'

const CORE_NAV: NavEntry[] = [
  { label: 'Tasks', path: 'settings/tasks', group: 'home', icon: ListChecks, order: 90, module: 'core' },
  { label: 'Client profile', path: 'settings/profile', group: 'settings', icon: Building2, order: 10, module: 'core' },
  { label: 'Members', path: 'settings/members', group: 'settings', icon: Users, order: 20, module: 'core' },
  { label: 'Departments', path: 'settings/departments', group: 'settings', icon: Network, order: 30, module: 'core' },
  { label: 'People', path: 'settings/people', group: 'settings', icon: Contact, order: 40, module: 'core' },
  { label: 'Activity log', path: 'settings/activity', group: 'settings', icon: History, order: 60, module: 'core' },
]

function clean(path: string) {
  return String(path || '').replace(/^\/+/, '').replace(/\/+$/, '')
}

export function OrgShell() {
  const { orgId = '' } = useParams()
  const { me, loading: meLoading } = useMe()
  const location = useLocation()
  const [org, setOrg] = useState<any>(null)
  const [error, setError] = useState<{ status: number; message: string } | null>(null)
  setCurrentOrgId(orgId)

  const load = useCallback(async () => {
    try {
      const o = await api.get(`/api/orgs/${orgId}`, { quiet: true })
      setOrg(o)
      setError(null)
    } catch (e: any) {
      setError({ status: e instanceof ApiError ? e.status : 0, message: e?.message || 'Could not open this client' })
    }
  }, [orgId])

  useEffect(() => {
    setOrg(null)
    setError(null)
    if (me?.user) load()
  }, [orgId, me?.user?.id])

  const ctx: OrgCtx = useMemo(() => ({ org, orgId, role: org?.role || '', reload: load }), [org, orgId, load])

  if (meLoading) return <LoadingBlock text="Opening the workspace…" height={400} />
  if (!me?.user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (error)
    return (
      <div className="content">
        <div className="card error-card">
          <EmptyState icon={Building2} title={error.status === 403 ? 'You do not have access to this client' : 'Client not found'} text={error.message} action={<Button to="/">Go to my workspace</Button>} />
        </div>
      </div>
    )

  return (
    <OrgContext.Provider value={ctx}>
      <div className="app">
        <Sidebar orgId={orgId} org={org} role={org?.role || ''} firm={!!me.firmRole} />
        <div className="main">
          <header className="topbar">
            <div className="tb-client">
              <OrgSwitcher current={org ? { id: org.id, name: org.data.name } : null} brand={org?.data?.brandColor} />
              <DemoBadge />
            </div>
            <div className="tb-right">
              <OutboxLink />
              <UserMenu role={org?.role} />
            </div>
          </header>
          <main className="content">{org ? <OrgRoutes /> : <LoadingBlock text="Loading client…" height={300} />}</main>
        </div>
      </div>
    </OrgContext.Provider>
  )
}

function OrgRoutes() {
  const location = useLocation()
  const routes = moduleRoutes()
  const home = routes.find((r) => clean(r.path) === '')
  const wrap = (el: ReactNode, label: string) => (
    <ErrorBoundary key={location.pathname} label={label}>
      {el}
    </ErrorBoundary>
  )
  return (
    <Routes>
      <Route index element={home ? wrap(home.element, home.module) : <OrgHome />} />
      {routes
        .filter((r) => clean(r.path) !== '')
        .map((r, i) => (
          <Route key={`${r.module}:${r.path}:${i}`} path={clean(r.path)} element={wrap(r.element, r.module)} />
        ))}
      <Route path="settings" element={<Navigate to="profile" replace />} />
      <Route path="settings/profile" element={wrap(<ClientProfile />, 'Client profile')} />
      <Route path="settings/members" element={wrap(<Members />, 'Members')} />
      <Route path="settings/departments" element={wrap(<Departments />, 'Departments')} />
      <Route path="settings/people" element={wrap(<PeoplePage />, 'People')} />
      <Route path="settings/tasks" element={wrap(<TasksPage />, 'Tasks')} />
      <Route path="settings/activity" element={wrap(<ActivityLog />, 'Activity log')} />
      <Route path="*" element={<NotFound inline />} />
    </Routes>
  )
}

function Sidebar({ orgId, org, role, firm }: { orgId: string; org: any; role: string; firm: boolean }) {
  const { data: overview } = useApi<{ gates: any[] }>(org ? `/api/orgs/${orgId}/overview` : null, { quiet: true })
  const items = useMemo(() => {
    const mods = moduleNav()
    const list: NavEntry[] = [...mods, ...CORE_NAV]
    const hasHome = mods.some((n) => clean(n.path) === '')
    if (!hasHome) list.push({ label: 'Home', path: '', group: 'home', icon: LayoutDashboard, order: 0, module: 'core' })
    return list.filter((n) => !n.roles?.length || (n.roles as string[]).includes(role))
  }, [role])

  const phaseProgress = (phase?: number) => {
    if (!phase || !overview?.gates?.length) return null
    const g = overview.gates.filter((x: any) => Number(x.phase) === phase)
    if (!g.length) return null
    const ok = g.filter((x: any) => x.ok).length
    return (
      <span className={`sb-group-progress ${ok === g.length ? 'is-done' : ''}`} title={`${ok} of ${g.length} checks done`}>
        {ok}/{g.length}
      </span>
    )
  }

  return (
    <aside className="sidebar">
      <BrandMark sub="Privacy compliance" />
      {firm && (
        <NavLink to="/firm" className="sb-back">
          <ArrowLeft size={14} /> <span className="sb-back-label">All clients</span>
        </NavLink>
      )}
      {org && (
        <div className="sb-org" title={org.data.name}>
          <OrgMark name={org.data.name} brand={org.data.brandColor} size={30} />
          <div className="sb-org-text" style={{ minWidth: 0 }}>
            <div className="sb-org-name truncate">{org.data.name}</div>
            <div className="sb-org-sub">{roleLabel(role)}</div>
          </div>
        </div>
      )}
      <nav className="sb-nav">
        {GROUPS.map((g) => {
          const list = items.filter((n) => (n.group || 'home') === g.key).sort((a, b) => (a.order ?? 50) - (b.order ?? 50) || a.label.localeCompare(b.label))
          if (!list.length) return null
          return (
            <div key={g.key} className="sb-group">
              {g.key !== 'home' && (
                <div className="sb-group-title">
                  <span>{g.title}</span>
                  {phaseProgress(g.phase)}
                </div>
              )}
              {list.map((n) => {
                const p = clean(n.path)
                return (
                  <NavLink key={`${n.module}:${n.path}`} to={p ? `/o/${orgId}/${p}` : `/o/${orgId}`} end={!p} className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`} title={n.label}>
                    {renderIcon(n.icon || LayoutDashboard, 17)}
                    <span className="sb-link-label">{n.label}</span>
                    {n.badge !== undefined && n.badge !== '' && <span className="sb-badge">{n.badge}</span>}
                  </NavLink>
                )
              })}
            </div>
          )
        })}
      </nav>
      <div className="sb-foot">Secomp demo · GDPR + DPDP</div>
    </aside>
  )
}
