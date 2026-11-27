// Fallback client home (used until a module provides the route path ''): spine counts, phase checklist,
// work items and metrics aggregated from every module (GET /api/orgs/:orgId/overview).
import { AlertTriangle, BookOpen, CheckCircle2, Circle, ListChecks, Server, ShieldAlert, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useOrg, useOverview, useRecords } from '../api'
import { Card, EmptyState, Grid, humanize, Page, ProgressBar, Stat, timeAgo } from '../ui'

const PHASES = [
  { n: 1, title: 'Scope', text: 'Which laws apply, who is involved' },
  { n: 2, title: 'Discover & assess', text: 'Find the personal data and the gaps' },
  { n: 3, title: 'Design', text: 'Policies, notices, contracts' },
  { n: 4, title: 'Operate', text: 'Requests, incidents, consent, training' },
  { n: 5, title: 'Assure', text: 'Audits, evidence and regulatory change' },
]

export function OrgHome() {
  const { org, orgId } = useOrg()
  const { overview } = useOverview()
  const { items: acts } = useRecords('activity')
  const { items: tasks } = useRecords('task', { status: 'open' })
  const { items: risks } = useRecords('risk')
  const { items: vendors } = useRecords('vendor')
  const { items: systems } = useRecords('system')
  const openRisks = risks.filter((r) => ['open', 'proposed'].includes(r.data.status))
  const signed = acts.filter((a) => a.data.status === 'signed').length

  return (
    <Page title={org?.data?.name || 'Home'} subtitle={org?.data?.description}>
      <Grid cols={5}>
        <Stat label="Processing activities" value={acts.length} hint={`${signed} signed`} icon={BookOpen} tone="primary" />
        <Stat label="Systems" value={systems.length} icon={Server} />
        <Stat label="Vendors" value={vendors.length} icon={Truck} />
        <Stat label="Open risks" value={openRisks.length} icon={ShieldAlert} tone={openRisks.some((r) => (r.data.score || 0) >= 15) ? 'danger' : 'warning'} />
        <Stat label="Open tasks" value={tasks.length} icon={ListChecks} to={`/o/${orgId}/settings/tasks`} />
      </Grid>
      <Grid cols={5}>
        {PHASES.map((p) => {
          const gates = overview.gates.filter((g: any) => Number(g.phase) === p.n)
          const ok = gates.filter((g: any) => g.ok).length
          return (
            <Card key={p.n} title={`${p.n} · ${p.title}`} subtitle={p.text} compact>
              {gates.length ? (
                <div className="stack-sm">
                  <ProgressBar value={ok} max={gates.length} size="sm" />
                  <div className="phase-card-list">
                    {gates.slice(0, 6).map((g: any, i: number) => {
                      const inner = (
                        <>
                          {g.ok ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                          <span>{g.label}</span>
                        </>
                      )
                      return g.href ? (
                        <Link key={i} to={g.href} className={`gate ${g.ok ? 'is-ok' : 'is-todo'}`} style={{ color: 'inherit' }} title={g.detail}>
                          {inner}
                        </Link>
                      ) : (
                        <div key={i} className={`gate ${g.ok ? 'is-ok' : 'is-todo'}`} title={g.detail}>
                          {inner}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="muted small">No checks yet.</div>
              )}
            </Card>
          )
        })}
      </Grid>
      <Grid cols={2}>
        <Card title="Needs attention" subtitle="Work items from every module" icon={AlertTriangle}>
          {overview.workItems.length ? (
            overview.workItems.slice(0, 10).map((w: any, i: number) => (
              <div key={i} className="work-item">
                <span className={`sev-dot sev-${w.severity}`} />
                <Link to={w.href} className="grow" style={{ color: 'var(--text)' }}>
                  {w.title}
                </Link>
                <span className="muted tiny">{humanize(w.module)}</span>
                {w.due && <span className="muted tiny">{timeAgo(w.due)}</span>}
              </div>
            ))
          ) : (
            <EmptyState compact icon={CheckCircle2} title="Nothing urgent" text="Work items from the modules show up here." />
          )}
        </Card>
        <Card title="Key numbers" subtitle="Metrics from every module">
          {overview.metrics.length ? (
            <Grid cols={2} gap={10}>
              {overview.metrics.slice(0, 8).map((m: any) => (
                <Stat key={`${m.module}:${m.key}`} label={m.label} value={m.value} unit={m.unit} />
              ))}
            </Grid>
          ) : (
            <div className="stack-sm">
              {acts.slice(0, 7).map((a) => (
                <div key={a.id} className="row-between small">
                  <span>
                    <strong>{a.data.ref}</strong> {a.data.name}
                  </span>
                  <span className="muted">{humanize(a.data.status)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </Grid>
    </Page>
  )
}
