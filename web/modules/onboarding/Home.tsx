// The org home — the first screen of a client workspace: welcome, readiness by phase, next steps,
// the laws that apply, the DPDP countdown and key numbers.
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ChevronDown, ChevronUp, Circle, Gauge, Rocket, Scale, ShieldAlert, UserCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog, useMe, useOrg, useOrgPath, useOverview, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Countdown, EmptyState, fmtDate, Grid, humanize, LoadingBlock, Page, ProgressBar, Stat, Tag } from '../../ui'
import { bestByFramework, daysUntil, effective, greeting, IN_SCOPE, LawStatus, STATUS_META } from './shared'

const PHASES = [
  { n: 1, title: 'Scope', text: 'Which laws apply, and who is in charge' },
  { n: 2, title: 'Discover & assess', text: 'Find the personal data and the gaps' },
  { n: 3, title: 'Design', text: 'Policies, notices and contracts' },
  { n: 4, title: 'Operate', text: 'Requests, incidents, consent, training' },
  { n: 5, title: 'Assure', text: 'Audits, evidence and changes in the law' },
]

const MODULE_LABEL: Record<string, string> = {
  onboarding: 'Scope',
  governance: 'Governance',
  gap: 'Gap assessment',
  discovery: 'Discovery',
  ropa: 'Register',
  flows: 'Data flows',
  dpia: 'DPIA',
  vendors: 'Vendors',
  policies: 'Policies',
  notices: 'Notices',
  contracts: 'Contracts',
  rights: 'Rights requests',
  incidents: 'Incidents',
  consent: 'Consent',
  retention: 'Retention',
  pbd: 'Privacy by design',
  training: 'Training',
  assurance: 'Assurance',
  regwatch: 'Regulatory watch',
  firm: 'Firm',
}

const SEV_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 }

function dueLabel(due?: string) {
  if (!due) return null
  const d = daysUntil(due)
  if (d < 0) return <span className="tiny strong" style={{ color: 'var(--danger)', whiteSpace: 'nowrap' }}>Overdue {Math.abs(d)} day{Math.abs(d) === 1 ? '' : 's'}</span>
  if (d === 0) return <span className="tiny strong" style={{ color: 'var(--danger)', whiteSpace: 'nowrap' }}>Due today</span>
  if (d <= 3) return <span className="tiny strong" style={{ color: 'var(--warning)', whiteSpace: 'nowrap' }}>Due in {d} day{d === 1 ? '' : 's'}</span>
  return <span className="tiny muted" style={{ whiteSpace: 'nowrap' }}>Due {fmtDate(due)}</span>
}

export function HomePage() {
  const { org, orgId } = useOrg()
  const { me } = useMe()
  const { overview, loading } = useOverview()
  const catalog = useCatalog()
  const p = useOrgPath()
  const { items: results } = useRecords('onboarding.result')
  const { items: signoffs } = useRecords('onboarding.signoff')
  const [showAll, setShowAll] = useState(false)
  const o = org?.data || {}
  const brand = o.brandColor || 'var(--accent)'
  const first = String(me?.user?.name || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0]
  const isFirm = !!me?.firmRole

  const dpdp = (catalog.deadlines || []).find((d: any) => d.key === 'dpdp_full')
  const dpdpDays = dpdp ? daysUntil(dpdp.date) : null
  const upcoming = (catalog.deadlines || [])
    .filter((d: any) => d.status !== 'proposed' && new Date(d.date).getTime() > Date.now())
    .sort((a: any, b: any) => a.date.localeCompare(b.date))
    .slice(0, 5)

  const gates = overview.gates || []
  const okGates = gates.filter((g: any) => g.ok).length
  const readiness = gates.length ? Math.round((okGates / gates.length) * 100) : 0

  const work = useMemo(
    () =>
      [...(overview.workItems || [])].sort((a: any, b: any) => {
        const sa = SEV_RANK[a.severity] ?? 3
        const sb = SEV_RANK[b.severity] ?? 3
        if (sa !== sb) return sa - sb
        const da = a.due ? new Date(a.due).getTime() : Infinity
        const db = b.due ? new Date(b.due).getTime() : Infinity
        return da - db
      }),
    [overview.workItems],
  )
  // first 8: most urgent first, but at most 2 per module so one busy module doesn't hide the rest
  const top8 = useMemo(() => {
    const out: any[] = []
    const per: Record<string, number> = {}
    for (const w of work) {
      if (out.length >= 8) break
      if ((per[w.module] || 0) >= 2) continue
      per[w.module] = (per[w.module] || 0) + 1
      out.push(w)
    }
    for (const w of work) {
      if (out.length >= 8) break
      if (!out.includes(w)) out.push(w)
    }
    return out
  }, [work])
  const shownWork = showAll ? work : top8

  const metrics = overview.metrics || []
  const metric = (module: string, key: string) => metrics.find((m: any) => m.module === module && m.key === key)
  const inScopeM = metric('onboarding', 'frameworks_in_scope')
  const risksM = metric('governance', 'risks_above_appetite')
  const apptM = metric('governance', 'appointments_complete')
  const others = metrics.filter((m: any) => !['onboarding', 'governance'].includes(m.module)).slice(0, 2)

  const laws = bestByFramework(results)
  const lawsIn = laws.filter((r) => IN_SCOPE.includes(effective(r.data)))
  const lawsOther = laws.filter((r) => !IN_SCOPE.includes(effective(r.data)))
  const signoff = signoffs[0]
  const sectorLabel = (catalog.sectors || []).find((s: any) => s.key === o.sector)?.label || humanize(o.sector || '')

  return (
    <Page title={<span>{greeting()}{first ? `, ${first}` : ''}</span>} subtitle={isFirm ? `You are looking at ${o.name}'s workspace.` : `Here is where ${o.name} stands today.`} actions={<Button icon={Scale} to={p('applicability')}>Which laws apply</Button>}>
      {/* hero */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', borderLeft: `4px solid ${brand}` }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, padding: '20px 22px', background: `linear-gradient(120deg, color-mix(in srgb, ${brand} 9%, white) 0%, var(--surface) 55%)` }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <div className="tiny strong muted" style={{ textTransform: 'uppercase', letterSpacing: '.06em' }}>
              Client workspace
            </div>
            <div style={{ fontSize: 26, fontWeight: 750, letterSpacing: '-0.02em', margin: '2px 0 6px' }}>{o.name}</div>
            <div className="muted" style={{ maxWidth: 680 }}>{o.description}</div>
            <div className="row-wrap" style={{ marginTop: 12 }}>
              {sectorLabel && <Tag>{sectorLabel}</Tag>}
              {o.city && <Tag>{o.city}</Tag>}
              <Tag tone={o.serviceLevel === 'managed' ? 'primary' : undefined}>{o.serviceLevel === 'managed' ? 'Managed by Secomp Advisory' : 'Self-serve'}</Tag>
              {lawsIn.slice(0, 6).map((r) => (
                <Tag key={r.id} tone={STATUS_META[effective(r.data)]?.tone}>
                  {r.data.shortName}
                </Tag>
              ))}
            </div>
          </div>
          {dpdp && dpdpDays !== null && (
            <div style={{ flex: '0 0 260px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', boxShadow: 'var(--shadow-xs)' }}>
              <div className="row" style={{ gap: 6 }}>
                <CalendarClock size={16} style={{ color: brand }} />
                <span className="small strong">DPDP countdown</span>
              </div>
              <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.1, marginTop: 6 }}>
                {dpdpDays > 0 ? dpdpDays : 0} <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--muted)' }}>days</span>
              </div>
              <div className="small muted">until most DPDP duties apply on {fmtDate(dpdp.date)}</div>
              <div style={{ marginTop: 8 }}>
                <Countdown deadline={dpdp.date} startedAt="2025-11-13" compact />
              </div>
            </div>
          )}
        </div>
      </div>

      {!o.setupComplete && (
        <Callout tone="warning" title="Setup isn't finished yet" icon={Rocket} action={<Button variant="primary" icon={ArrowRight} to={p('setup')}>Continue setup</Button>}>
          Answer the setup questions — one per screen, about 5 minutes — so we can work out which laws apply and suggest your systems and vendors.
        </Callout>
      )}

      {/* key numbers */}
      <Grid cols={others.length ? 6 : 4} gap={12}>
        <Stat label="Overall readiness" value={`${readiness}%`} hint={`${okGates} of ${gates.length} checks done`} icon={Gauge} tone="primary" />
        <Stat label="Laws in scope" value={inScopeM?.value ?? lawsIn.length} hint={signoff ? (signoff.data.stale ? 'Sign-off is stale' : 'Signed off by legal') : 'Not signed off'} icon={Scale} to={p('applicability')} />
        <Stat label="Risks above appetite" value={risksM?.value ?? 0} hint="Need a committee decision" icon={ShieldAlert} tone={risksM?.value ? 'danger' : 'success'} to={p('governance/risks')} />
        <Stat label="Required appointments" value={apptM?.value ?? 0} unit="%" hint="DPO, representatives, contacts" icon={UserCheck} tone={apptM && apptM.value < 100 ? 'warning' : 'success'} to={p('governance/appointments')} />
        {others.map((m: any) => (
          <Stat key={`${m.module}:${m.key}`} label={m.label} value={m.value} unit={m.unit} hint={MODULE_LABEL[m.module] || humanize(m.module)} />
        ))}
      </Grid>

      {/* phases */}
      <div>
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            Readiness by phase
          </h2>
          <span className="small muted">Each phase is done when its checklist is complete</span>
        </div>
        {loading && !gates.length ? (
          <LoadingBlock height={140} />
        ) : (
          <Grid cols={5} gap={12}>
            {PHASES.map((ph) => {
              const g = gates.filter((x: any) => Number(x.phase) === ph.n)
              const ok = g.filter((x: any) => x.ok).length
              const pct = g.length ? Math.round((ok / g.length) * 100) : 0
              const done = g.length > 0 && ok === g.length
              return (
                <Card key={ph.n} compact>
                  <div className="row" style={{ gap: 10, marginBottom: 8 }}>
                    <span style={{ width: 26, height: 26, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, background: done ? 'var(--success-bg)' : 'var(--accent-50)', color: done ? 'var(--success)' : 'var(--accent-700)', flex: 'none' }}>{done ? <CheckCircle2 size={15} /> : ph.n}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="strong" style={{ lineHeight: 1.2 }}>{ph.title}</div>
                      <div className="tiny muted truncate">{ph.text}</div>
                    </div>
                  </div>
                  <ProgressBar value={pct} size="sm" label={`${ok} of ${g.length} checks`} />
                  <div className="phase-card-list" style={{ marginTop: 10 }}>
                    {g.slice(0, 5).map((x: any, i: number) => (
                      <Link key={i} to={x.href || '#'} className={`gate ${x.ok ? 'is-ok' : 'is-todo'}`} style={{ color: 'inherit' }} title={x.detail}>
                        {x.ok ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                        <span>{x.label}</span>
                      </Link>
                    ))}
                    {g.length > 5 && <span className="tiny muted">+ {g.length - 5} more checks</span>}
                    {!g.length && <span className="small muted">No checks yet.</span>}
                  </div>
                </Card>
              )
            })}
          </Grid>
        )}
      </div>

      <Grid cols={3} gap={16}>
        {/* next steps */}
        <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
          <Card title="Next steps" subtitle="From every part of the programme — most urgent first" icon={AlertTriangle} actions={work.length ? <Badge tone={work.some((w: any) => w.severity === 'high') ? 'danger' : 'neutral'}>{work.length} open</Badge> : undefined}>
            {loading && !work.length ? (
              <LoadingBlock height={120} />
            ) : work.length ? (
              <>
                {shownWork.map((w: any, i: number) => (
                  <div key={i} className="work-item">
                    <span className={`sev-dot sev-${w.severity}`} title={`${humanize(w.severity)} priority`} />
                    <Link to={w.href} className="grow" style={{ color: 'var(--text)', minWidth: 0 }}>
                      {w.title}
                    </Link>
                    <Tag>{MODULE_LABEL[w.module] || humanize(w.module)}</Tag>
                    {dueLabel(w.due)}
                    <Link to={w.href} style={{ color: 'var(--muted)', display: 'inline-flex' }} aria-label="Open">
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                ))}
                {work.length > 8 && (
                  <div style={{ marginTop: 8 }}>
                    <Button variant="ghost" size="sm" icon={showAll ? ChevronUp : ChevronDown} onClick={() => setShowAll(!showAll)}>
                      {showAll ? 'Show fewer' : `Show all ${work.length}`}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <EmptyState compact icon={CheckCircle2} title="Nothing urgent" text="Work from every module shows up here." />
            )}
          </Card>
        </div>

        {/* laws */}
        <Card
          title="Laws that apply"
          subtitle={signoff ? (signoff.data.stale ? 'Sign-off is out of date' : `Signed off by ${signoff.data.signedBy} · ${fmtDate(signoff.data.signedAt)}`) : 'Not signed off by legal yet'}
          icon={Scale}
          footer={
            <div className="row-between" style={{ width: '100%' }}>
              {signoff?.data.stale ? <Badge tone="warning">Stale — answers changed</Badge> : signoff ? <Badge tone="success" icon={CheckCircle2}>Signed off</Badge> : <Badge tone="neutral">Waiting for sign-off</Badge>}
              <Button size="sm" variant="ghost" iconRight={ArrowRight} to={p('applicability')}>
                Details
              </Button>
            </div>
          }
        >
          {laws.length ? (
            <div className="stack-sm" style={{ gap: 10 }}>
              {lawsIn.map((r) => (
                <Link key={r.id} to={p('applicability')} style={{ color: 'inherit', display: 'block' }}>
                  <div className="row-between">
                    <span className="strong">{r.data.shortName}</span>
                    <LawStatus status={effective(r.data)} size="sm" />
                  </div>
                  <div className="tiny muted" style={{ marginTop: 2, lineHeight: 1.4 }}>
                    {r.data.reasons?.[0]}
                  </div>
                </Link>
              ))}
              {lawsOther.length > 0 && (
                <div className="tiny muted" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <strong>Not in scope:</strong> {lawsOther.map((r) => `${r.data.shortName}${effective(r.data) === 'undetermined' ? ' (unclear)' : ''}`).join(', ')}
                </div>
              )}
            </div>
          ) : (
            <EmptyState compact icon={Scale} title="Not worked out yet" text="Answer the setup questions to see which laws apply." action={<Button size="sm" variant="primary" to={p('setup')}>Start setup</Button>} />
          )}
        </Card>
      </Grid>

      <Card title="Key dates" subtitle="Legal deadlines from the law library" icon={CalendarClock}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
          {upcoming.map((d: any) => {
            const days = daysUntil(d.date)
            return (
              <div key={d.key} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', background: d.key === 'dpdp_full' ? 'var(--accent-50)' : 'var(--surface-2)' }}>
                <div className="row-between">
                  <span className="small strong">{fmtDate(d.date)}</span>
                  <span className="tiny muted">in {days} days</span>
                </div>
                <div className="small" style={{ marginTop: 4, lineHeight: 1.4 }}>
                  {d.title}
                </div>
              </div>
            )
          })}
          {!upcoming.length && <span className="muted small">No upcoming dates.</span>}
        </div>
      </Card>
    </Page>
  )
}
