// Demo sign-in: one-click cards for every demo user, plus an email/password form (every password is "demo").
import { ArrowRight, Building2, FileSearch, Globe, Inbox, Layers, RefreshCw, ShieldCheck, Sparkles, UserRound, Workflow } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, loadMe, signInAs } from '../api'
import { Avatar, Badge, Button, Callout, ConfirmButton, Field, Grid, roleLabel, TextInput, toast } from '../ui'
import { DemoBadge } from '../shell/chrome'

type DemoUser = { id: string; name: string; email: string; title: string; firmRole: string | null; orgs: Array<{ id: string; name: string; role: string }> }

const ROLE_TONE: Record<string, string> = { firm_admin: 'primary', consultant: 'info', privacy_manager: 'success', privacy_analyst: 'info', auditor: 'warning', executive: 'ai' }

export function Login() {
  const [users, setUsers] = useState<DemoUser[] | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = params.get('next') || '/'

  useEffect(() => {
    api
      .get<{ items: DemoUser[] }>('/api/auth/demo-users', { quiet: true })
      .then((r) => setUsers(r.items))
      .catch(() => setUsers([]))
  }, [])

  const groups: Array<{ title: string; icon: any; users: DemoUser[] }> = []
  if (users) {
    const firm = users.filter((u) => u.firmRole)
    if (firm.length) groups.push({ title: 'Secomp Advisory — the firm', icon: Building2, users: firm })
    const byOrg = new Map<string, DemoUser[]>()
    for (const u of users.filter((x) => !x.firmRole)) {
      const o = u.orgs[0]?.name || 'No client yet'
      byOrg.set(o, [...(byOrg.get(o) || []), u])
    }
    for (const [name, list] of byOrg) groups.push({ title: name, icon: UserRound, users: list })
  }

  const submit = async () => {
    await api.post('/api/auth/login', { email, password: password || 'demo' })
    await loadMe(true)
    toast('Signed in', 'success')
    navigate(next)
  }

  return (
    <div className="login">
      <section className="login-hero">
        <div className="row" style={{ gap: 12 }}>
          <span className="sb-logo" style={{ width: 38, height: 38, borderRadius: 10 }}>
            <ShieldCheck size={21} />
          </span>
          <div>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 18 }}>Secomp</div>
            <div style={{ color: '#94a3b8', fontSize: 12.5 }}>Privacy compliance workspace</div>
          </div>
          <div className="grow" />
          <DemoBadge />
        </div>
        <div>
          <h1>GDPR and India's DPDP Act, in one place.</h1>
          <p className="mt-16">A privacy firm and its clients work through five phases together: scope the laws, find the personal data, design the fixes, run privacy day to day, and prove it to auditors.</p>
        </div>
        <div className="login-points">
          <div className="login-point">
            <Layers size={18} />
            <div>
              <strong>Five phases, one checklist</strong>
              Scope · Discover & assess · Design · Operate · Assure
            </div>
          </div>
          <div className="login-point">
            <Workflow size={18} />
            <div>
              <strong>Business people use private links</strong>
              No accounts — they get an email, a code and a short form.
            </div>
          </div>
          <div className="login-point">
            <Sparkles size={18} />
            <div>
              <strong>AI drafts, people decide</strong>
              Every suggestion is a draft you accept or dismiss.
            </div>
          </div>
        </div>
        <div className="grow" />
        <div className="stack-sm small" style={{ color: '#94a3b8' }}>
          <div className="strong" style={{ color: '#e2e8f0' }}>
            Without signing in
          </div>
          <a href="/outbox" style={{ color: '#c7d2fe' }}>
            <Inbox size={13} style={{ verticalAlign: '-2px' }} /> Demo mailbox — every email the app sends
          </a>
          <a href="/p/nirvaya" style={{ color: '#c7d2fe' }}>
            <Globe size={13} style={{ verticalAlign: '-2px' }} /> Nirvaya Health public privacy centre
          </a>
          <a href="/e/nirvaya" style={{ color: '#c7d2fe' }}>
            <FileSearch size={13} style={{ verticalAlign: '-2px' }} /> Nirvaya Health employee portal
          </a>
        </div>
      </section>

      <section className="login-main">
        <div style={{ maxWidth: 860 }}>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em' }}>Sign in as a demo user</h2>
          <div className="muted mt-8 mb-16">One click — no password needed. Each person sees the app through their own role.</div>
          {params.get('error') === 'unknown-user' && (
            <Callout tone="warning" className="mb-16">
              That demo user doesn't exist. Pick one of the cards below.
            </Callout>
          )}
          {!users && <div className="muted">Loading demo users…</div>}
          {users && !users.length && (
            <Callout tone="warning" title="No demo users found">
              The database looks empty. Reset the demo data below.
            </Callout>
          )}
          {groups.map((g) => (
            <div key={g.title} className="login-group">
              <div className="login-group-title">
                <g.icon size={13} /> {g.title}
              </div>
              <Grid min={250} gap={10}>
                {g.users.map((u) => {
                  const role = u.firmRole ? (u.firmRole === 'admin' ? 'firm_admin' : 'consultant') : u.orgs[0]?.role || ''
                  return (
                    <button key={u.id} className="user-card" onClick={() => signInAs(u.email, next)}>
                      <Avatar name={u.name} size={40} />
                      <span className="user-card-text">
                        <span className="user-card-name">{u.name}</span>
                        <span className="user-card-title">{u.title}</span>
                        <span className="row-wrap" style={{ gap: 4, marginTop: 3 }}>
                          <Badge tone={ROLE_TONE[role] || 'neutral'} size="sm">
                            {roleLabel(role)}
                          </Badge>
                          <span className="tiny muted">{u.firmRole ? 'all clients' : u.orgs.map((o) => o.name).join(', ')}</span>
                        </span>
                      </span>
                      <ArrowRight size={18} className="user-card-go" />
                    </button>
                  )
                })}
              </Grid>
            </div>
          ))}

          <div className="card mt-24" style={{ maxWidth: 520 }}>
            <div className="card-head">
              <div className="card-titles">
                <div className="card-title">Or sign in with email</div>
                <div className="card-subtitle">Every demo password is “demo”.</div>
              </div>
            </div>
            <div className="card-body">
              <Field label="Email">
                <TextInput value={email} onChange={setEmail} placeholder="ananya@nirvaya.demo" type="email" onEnter={submit} />
              </Field>
              <Field label="Password">
                <TextInput value={password} onChange={setPassword} placeholder="demo" type="password" onEnter={submit} />
              </Field>
              <div className="row mt-16">
                <Button variant="primary" onClick={submit} disabled={!email}>
                  Sign in
                </Button>
                <div className="grow" />
                <ConfirmButton
                  variant="ghost"
                  icon={RefreshCw}
                  title="Reset the demo data?"
                  confirm="Everything goes back to the starting state: the three clients, their records and the mailbox."
                  confirmLabel="Reset"
                  onConfirm={async () => {
                    await api.post('/api/dev/reset', {})
                    toast('Demo data reset', 'success')
                    const r = await api.get<{ items: DemoUser[] }>('/api/auth/demo-users', { quiet: true })
                    setUsers(r.items)
                  }}
                >
                  Reset demo data
                </ConfirmButton>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
