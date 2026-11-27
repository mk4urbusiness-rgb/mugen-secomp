// The firm workspace frame (/firm/*): firm nav + modules' firmRoutes; default page = Clients.
import { Building2, LayoutDashboard, Mail } from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { useMe } from '../api'
import { Clients } from '../pages/Clients'
import { NotFound } from '../pages/NotFound'
import { LoadingBlock, renderIcon } from '../ui'
import { BrandMark, DemoBadge, OutboxLink, UserMenu } from './chrome'
import { ErrorBoundary } from './ErrorBoundary'
import { firmNav, firmRoutes } from './registry'

function clean(path: string) {
  return String(path || '').replace(/^\/+/, '').replace(/\/+$/, '')
}

export function FirmShell() {
  const { me, loading } = useMe()
  const location = useLocation()
  if (loading) return <LoadingBlock text="Opening the firm workspace…" height={400} />
  if (!me?.user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!me.firmRole) return <Navigate to={me.orgs[0] ? `/o/${me.orgs[0].id}` : '/login'} replace />

  const routes = firmRoutes()
  const home = routes.find((r) => clean(r.path) === '')
  const nav = firmNav()
  const navHasHome = nav.some((n) => clean(n.path) === '')
  const wrap = (el: ReactNode, label: string) => (
    <ErrorBoundary key={location.pathname} label={label}>
      {el}
    </ErrorBoundary>
  )
  const items = [...(home && !navHasHome ? [{ label: 'Overview', path: '', icon: LayoutDashboard, order: 0, module: 'firm' }] : []), ...nav, { label: 'Clients', path: 'clients', icon: Building2, order: 5, module: 'core' }].sort((a, b) => (a.order ?? 50) - (b.order ?? 50))

  return (
    <div className="app">
      <aside className="sidebar">
        <BrandMark sub="Secomp Advisory" />
        <nav className="sb-nav">
          <div className="sb-group">
            <div className="sb-group-title">
              <span>Firm</span>
            </div>
            {items.map((n) => {
              const p = clean(n.path)
              return (
                <NavLink key={`${n.module}:${n.path}`} to={p ? `/firm/${p}` : '/firm'} end={!p} className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`} title={n.label}>
                  {renderIcon(n.icon || LayoutDashboard, 17)}
                  <span className="sb-link-label">{n.label}</span>
                </NavLink>
              )
            })}
          </div>
          <div className="sb-group">
            <div className="sb-group-title">
              <span>Clients</span>
            </div>
            {me.orgs.map((o) => (
              <NavLink key={o.id} to={`/o/${o.id}`} className="sb-link" title={o.name}>
                <Building2 size={17} />
                <span className="sb-link-label">{o.name}</span>
              </NavLink>
            ))}
            <NavLink to="/outbox" className="sb-link" title="Demo mailbox">
              <Mail size={17} />
              <span className="sb-link-label">Demo mailbox</span>
            </NavLink>
          </div>
        </nav>
        <div className="sb-foot">Secomp demo · firm workspace</div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="tb-client">
            <span className="tb-client-name">Secomp Advisory</span>
            <DemoBadge />
          </div>
          <div className="tb-right">
            <OutboxLink />
            <UserMenu />
          </div>
        </header>
        <main className="content">
          <Routes>
            <Route index element={home ? wrap(home.element, home.module) : wrap(<Clients />, 'Clients')} />
            <Route path="clients" element={wrap(<Clients />, 'Clients')} />
            {routes
              .filter((r) => clean(r.path) !== '' && clean(r.path) !== 'clients')
              .map((r, i) => (
                <Route key={`${r.module}:${r.path}:${i}`} path={clean(r.path)} element={wrap(r.element, r.module)} />
              ))}
            <Route path="*" element={<NotFound inline />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
