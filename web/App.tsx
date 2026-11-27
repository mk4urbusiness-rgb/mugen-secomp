// Top-level routes (docs/DEMO.md §4).
import { Navigate, Route, Routes } from 'react-router-dom'
import { useMe } from './api'
import { Login } from './pages/Login'
import { NotFound } from './pages/NotFound'
import { Outbox } from './pages/Outbox'
import { EmployeePortal } from './shell/EmployeePortal'
import { ErrorBoundary } from './shell/ErrorBoundary'
import { FirmShell } from './shell/FirmShell'
import { LinkPage } from './shell/LinkPage'
import { OrgShell } from './shell/OrgShell'
import { PublicPage } from './shell/PublicPage'
import { LoadingBlock } from './ui'

function Home() {
  const { me, loading } = useMe()
  if (loading) return <LoadingBlock text="Loading…" height={400} />
  if (!me?.user) return <Navigate to="/login" replace />
  if (me.firmRole) return <Navigate to="/firm" replace />
  if (me.orgs[0]) return <Navigate to={`/o/${me.orgs[0].id}`} replace />
  return <Navigate to="/login" replace />
}

export function App() {
  return (
    <ErrorBoundary label="Secomp">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/firm/*" element={<FirmShell />} />
        <Route path="/o/:orgId/*" element={<OrgShell />} />
        <Route path="/l/:token" element={<LinkPage />} />
        <Route path="/p/:orgSlug" element={<PublicPage />} />
        <Route path="/p/:orgSlug/:page" element={<PublicPage />} />
        <Route path="/e/:orgSlug/*" element={<EmployeePortal />} />
        <Route path="/outbox" element={<Outbox />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  )
}
