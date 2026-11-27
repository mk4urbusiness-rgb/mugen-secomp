// /e/:orgSlug/* — the employee portal: work email → demo code → tabs from modules' employeePages.
import { Home, KeyRound, LogOut, SearchX, UserRound } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { NavLink, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { api, EmployeeContext, getEmployeeSession, setEmployeeSession } from '../api'
import type { EmployeeInfo, PublicOrg } from './types'
import { Avatar, Button, Callout, Card, EmptyState, Field, Grid, LoadingBlock, Page, renderIcon, Tag, TextInput, toast } from '../ui'
import { ErrorBoundary } from './ErrorBoundary'
import { ExternalShell } from './ExternalShell'
import { employeePages } from './registry'

export function EmployeePortal() {
  const { orgSlug = '' } = useParams()
  const location = useLocation()
  const [org, setOrg] = useState<PublicOrg | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState(() => getEmployeeSession(orgSlug))
  const [params] = useSearchParams()

  // Demo shortcut for walkthroughs and screenshots: /e/<slug>?as=<work email> signs the employee in directly.
  useEffect(() => {
    const as = params.get('as')
    if (!as || (session && session.email === as)) return
    api
      .post<{ person: any }>(`/api/employee/${orgSlug}/start`, { email: as }, { quiet: true })
      .then((r) => {
        const s = { email: r.person.data.email, person: r.person }
        setEmployeeSession(orgSlug, s)
        setSession(s)
      })
      .catch(() => {})
  }, [orgSlug, params])

  useEffect(() => {
    api
      .get<{ org: PublicOrg }>(`/api/public/${orgSlug}`, { quiet: true })
      .then((r) => setOrg(r.org))
      .catch((e) => setError(e?.message || 'Not found'))
  }, [orgSlug])

  const signOut = () => {
    setEmployeeSession(orgSlug, null)
    setSession(null)
  }

  const info: EmployeeInfo | null = useMemo(() => (org && session ? { email: session.email, person: session.person, org, slug: orgSlug, signOut } : null), [org, session, orgSlug])

  if (error)
    return (
      <ExternalShell narrow>
        <Card>
          <EmptyState icon={SearchX} title="We couldn't find this organisation" text={error} />
        </Card>
      </ExternalShell>
    )
  if (!org) return <LoadingBlock height={400} />
  if (!info) return <EmployeeSignIn org={org} onDone={(s) => setSession(s)} />

  const pages = employeePages()
  return (
    <EmployeeContext.Provider value={info}>
      <ExternalShell
        orgName={org.name}
        brand={org.brandColor || undefined}
        subtitle="Employee portal"
        right={
          <span className="row">
            <Avatar name={info.person.data.name} size={26} />
            <Button variant="ghost" size="sm" icon={LogOut} onClick={signOut}>
              Sign out
            </Button>
          </span>
        }
      >
        <nav className="ext-tabs">
          <NavLink to={`/e/${orgSlug}`} end className={({ isActive }) => `ext-tab ${isActive ? 'active' : ''}`}>
            <Home size={15} /> Home
          </NavLink>
          {pages.map((p) => (
            <NavLink key={p.module + p.path} to={`/e/${orgSlug}/${p.path.replace(/^\/+/, '')}`} className={({ isActive }) => `ext-tab ${isActive ? 'active' : ''}`}>
              {renderIcon(p.icon, 15)} {p.label}
            </NavLink>
          ))}
        </nav>
        <Routes>
          <Route index element={<EmployeeHome info={info} pages={pages} />} />
          {pages.map((p) => (
            <Route
              key={p.module + p.path}
              path={`${p.path.replace(/^\/+/, '')}/*`}
              element={
                <ErrorBoundary key={location.pathname} label={`${p.module} employee page`}>
                  {p.element}
                </ErrorBoundary>
              }
            />
          ))}
          <Route path="*" element={<EmptyState icon={SearchX} title="Page not found" action={<Button to={`/e/${orgSlug}`}>Back to the portal</Button>} />} />
        </Routes>
      </ExternalShell>
    </EmployeeContext.Provider>
  )
}

function EmployeeHome({ info, pages }: { info: EmployeeInfo; pages: ReturnType<typeof employeePages> }) {
  const first = info.person.data.name.replace(/^Dr\.\s+/, '').split(' ')[0]
  return (
    <Page title={`Hello, ${first}`} subtitle={`Your privacy tasks at ${info.org.name} — training to finish, policies to read and accept, and a safe way to raise a concern.`}>
      {pages.length ? (
        <Grid min={240}>
          {pages.map((p) => (
            <Card key={p.module + p.path} to={`/e/${info.slug}/${p.path.replace(/^\/+/, '')}`} icon={p.icon || UserRound} title={p.label} subtitle={p.description || 'Open'} />
          ))}
        </Grid>
      ) : (
        <Card>
          <EmptyState icon={UserRound} title="Nothing for you to do right now" text="When the privacy team assigns training or asks you to read a policy, it shows up here." />
        </Card>
      )}
    </Page>
  )
}

function EmployeeSignIn({ org, onDone }: { org: PublicOrg; onDone: (s: { email: string; person: any }) => void }) {
  const [email, setEmail] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [code, setCode] = useState('')
  const [pending, setPending] = useState<{ person: any; demoCode: string } | null>(null)
  const [samples, setSamples] = useState<string[]>([])

  useEffect(() => {
    api
      .get<{ items: any[] }>(`/api/employee/${org.slug}/records/person?where=${encodeURIComponent(JSON.stringify({ isEmployee: true }))}`, { quiet: true })
      .then((r) => setSamples(r.items.slice(0, 40).map((p) => p.data.email).filter((e: string) => e && !/^(ananya|rhea|imran|vikram|lakshmi|neha)@/.test(e)).slice(-4)))
      .catch(() => {})
  }, [org.slug])

  const start = async () => {
    const r = await api.post<{ person: any; demoCode: string }>(`/api/employee/${org.slug}/start`, { email })
    setPending(r)
    setStep('code')
  }
  const verify = () => {
    if (!/^\d{6}$/.test(code)) {
      toast('Enter the 6-digit code', 'warning')
      return
    }
    const s = { email: pending!.person.data.email, person: pending!.person }
    setEmployeeSession(org.slug, s)
    toast(`Welcome, ${s.person.data.name.split(' ')[0]}`, 'success')
    onDone(s)
  }

  return (
    <ExternalShell orgName={org.name} brand={org.brandColor || undefined} subtitle="Employee portal" narrow>
      <Card>
        <div className="stack" style={{ padding: '6px 2px' }}>
          <div>
            <h2 style={{ fontSize: 19 }}>Sign in to the employee portal</h2>
            <div className="muted mt-8">No password needed — we send a one-time code to your work email.</div>
          </div>
          {step === 'email' ? (
            <>
              <Field label="Work email">
                <TextInput value={email} onChange={setEmail} placeholder={`name@${org.slug}.demo`} autoFocus onEnter={start} type="email" />
              </Field>
              {samples.length > 0 && (
                <div className="row-wrap small">
                  <span className="muted">Try:</span>
                  {samples.map((s) => (
                    <Tag key={s} onClick={() => setEmail(s)}>
                      {s}
                    </Tag>
                  ))}
                </div>
              )}
              <Button variant="primary" size="lg" onClick={start} disabled={!email.includes('@')}>
                Send me a code
              </Button>
            </>
          ) : (
            <>
              <Callout tone="warning" icon={KeyRound}>
                We sent a code to {email}. Demo code:{' '}
                <span className="demo-code" onClick={() => setCode(pending?.demoCode || '246810')}>
                  {pending?.demoCode || '246810'}
                </span>
              </Callout>
              <TextInput value={code} onChange={(v) => setCode(v.replace(/[^\d]/g, '').slice(0, 6))} placeholder="••••••" className="code-input" autoFocus onEnter={verify} />
              <div className="row">
                <Button variant="ghost" onClick={() => setStep('email')}>
                  Back
                </Button>
                <div className="grow" />
                <Button variant="primary" size="lg" onClick={verify} disabled={code.length !== 6}>
                  Sign in
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
    </ExternalShell>
  )
}
