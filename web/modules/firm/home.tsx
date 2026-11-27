// Firm home: every client on one screen — readiness per phase, key measures, open work by severity, service
// level, consultant and hours against the retainer — plus "Create client".
import { ArrowRight, Building2, Clock, ListChecks, Plus, Settings2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, loadMe, useApi, useCatalog } from '../../api'
import { OrgMark } from '../../shell/chrome'
import { Badge, Button, Card, EmptyState, Field, FormRow, Grid, LoadingBlock, Modal, Page, PersonChip, ProgressBar, SearchInput, Select, Stat, TextArea, TextInput, timeAgo, toast, Toolbar } from '../../ui'
import { fmtMetric } from '../assurance/bits'

const PHASES = ['Scope', 'Discover', 'Design', 'Operate', 'Assure']
const KEY_METRICS = ['activities_signed_pct', 'rights.on_time', 'training_completion', 'dpa_coverage', 'check_pass_rate', 'risks_above_appetite']

export function FirmHome() {
  const { data, loading } = useApi<{ orgs: any[] }>('/api/firm/overview')
  const { data: sum } = useApi<any>('/api/firm/summary')
  const [q, setQ] = useState('')
  const [level, setLevel] = useState('')
  const [open, setOpen] = useState(false)
  const all = data?.orgs || []
  const extra = new Map<string, any>((sum?.orgs || []).map((o: any) => [o.id, o]))
  const orgs = all.filter((o) => (!q || o.name.toLowerCase().includes(q.toLowerCase())) && (!level || o.serviceLevel === level))
  const work = all.reduce((s, o) => s + (o.workItems?.total || 0), 0)
  const high = all.reduce((s, o) => s + (o.workItems?.high || 0), 0)
  const hours = (sum?.orgs || []).reduce((s: number, o: any) => s + (o.minutesThisMonth || 0), 0) / 60

  return (
    <Page
      title="Client overview"
      subtitle="Every organisation Secomp Advisory looks after: how ready each one is, what is waiting, and who is on it."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
          Create client
        </Button>
      }
    >
      <Grid cols={4}>
        <Stat label="Clients" value={all.length} icon={Building2} tone="primary" hint={`${all.filter((o) => o.serviceLevel === 'managed').length} managed · ${all.filter((o) => o.serviceLevel !== 'managed').length} self-serve`} />
        <Stat label="Open work items" value={work} icon={ListChecks} to="/firm/queue" hint="across all clients" />
        <Stat label="High priority" value={high} icon={TriangleAlert} tone={high ? 'danger' : 'success'} to="/firm/queue?severity=high" hint="see the work queue" />
        <Stat label="Hours this month" value={hours.toFixed(1)} icon={Clock} to="/firm/time" hint="logged by the team" />
      </Grid>
      <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search clients…" />}>
        <Select value={level} onChange={setLevel} placeholder="All service levels" options={[{ value: 'managed', label: 'Managed by the firm' }, { value: 'self_serve', label: 'Self-serve' }]} style={{ width: 210 }} />
      </Toolbar>
      {loading && !data ? (
        <LoadingBlock />
      ) : !orgs.length ? (
        <Card>
          <EmptyState icon={Building2} title="No clients match" action={<Button onClick={() => setOpen(true)}>Create client</Button>} />
        </Card>
      ) : (
        <Grid cols={2} min={460}>
          {orgs.map((o) => (
            <ClientCard key={o.id} o={o} x={extra.get(o.id)} />
          ))}
        </Grid>
      )}
      <CreateClient open={open} onClose={() => setOpen(false)} />
    </Page>
  )
}

function ClientCard({ o, x }: { o: any; x: any }) {
  const navigate = useNavigate()
  const metrics = KEY_METRICS.map((k) => (o.metrics || []).find((m: any) => m.key === k)).filter(Boolean).slice(0, 3)
  const top = (o.workItems?.top || []).slice(0, 2)
  const retainer = x?.retainerHours || 0
  return (
    <Card
      footer={
        <div className="row-between" style={{ width: '100%', flexWrap: 'wrap', gap: 8 }}>
          <span className="small muted" style={{ minWidth: 0, flex: '1 1 200px' }}>
            {x?.lastActivity ? (
              <>
                Last activity {timeAgo(x.lastActivity.at)} · {x.lastActivity.actor}
              </>
            ) : (
              'No activity yet'
            )}
          </span>
          <span className="row" style={{ gap: 6 }}>
            <Button size="sm" variant="ghost" icon={Settings2} to={`/firm/clients/${o.id}`}>
              Settings
            </Button>
            <Button size="sm" variant="primary" iconRight={ArrowRight} onClick={() => navigate(`/o/${o.id}`)}>
              Open client
            </Button>
          </span>
        </div>
      }
    >
      <div className="stack">
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <OrgMark name={o.name} size={42} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className="strong" style={{ fontSize: 16 }}>
                {o.name}
              </span>
              <Badge tone={o.serviceLevel === 'managed' ? 'primary' : 'neutral'} size="sm">
                {o.serviceLevel === 'managed' ? 'Managed' : 'Self-serve'}
              </Badge>
              <Badge size="sm">{o.region === 'eu' ? 'EU' : 'India'}</Badge>
            </div>
            <div className="row" style={{ gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
              {o.consultant ? <PersonChip name={o.consultant.name} sub="primary consultant" /> : <span className="small muted">No consultant — the client runs it</span>}
              <span className="small muted">
                {o.counts.activities} activities · {o.counts.vendors} vendors · {o.counts.openTasks} open tasks
              </span>
            </div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
          {PHASES.map((p, i) => {
            const r = o.readiness?.[i + 1] || { ok: 0, total: 0, pct: 0 }
            return (
              <div key={p} title={r.total ? `${r.ok} of ${r.total} checks done` : 'No checks yet'}>
                <div className="tiny muted strong" style={{ marginBottom: 4 }}>
                  {i + 1} · {p}
                </div>
                <div className="progress-track" style={{ height: 6 }}>
                  <div className={`progress-fill ${r.pct >= 80 ? 'fill-success' : r.pct >= 40 ? 'fill-primary' : 'fill-warning'}`} style={{ width: `${r.total ? Math.max(r.pct, 4) : 0}%` }} />
                </div>
                <div className="tiny muted" style={{ marginTop: 3 }}>
                  {r.total ? `${r.ok}/${r.total}` : '—'}
                </div>
              </div>
            )
          })}
        </div>
        {!!metrics.length && (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${metrics.length}, minmax(0, 1fr))`, gap: 10 }}>
            {metrics.map((m: any) => (
              <div key={m.key} style={{ background: 'var(--surface-2)', borderRadius: 8, padding: '8px 10px' }}>
                <div className="tiny muted">{m.label}</div>
                <div className="strong" style={{ fontSize: 17 }}>
                  {fmtMetric(m.value, m.unit)}
                </div>
              </div>
            ))}
          </div>
        )}
        <div>
          <div className="row-wrap" style={{ gap: 6, marginBottom: 6 }}>
            <span className="tiny muted strong">OPEN WORK</span>
            {o.workItems.high > 0 && <Badge tone="danger" size="sm">{o.workItems.high} high</Badge>}
            {o.workItems.medium > 0 && <Badge tone="warning" size="sm">{o.workItems.medium} medium</Badge>}
            {o.workItems.low > 0 && <Badge tone="info" size="sm">{o.workItems.low} low</Badge>}
            {!o.workItems.total && <Badge tone="success" size="sm">nothing open</Badge>}
            {o.workItems.total > 0 && (
              <a
                className="tiny"
                href={`/firm/queue?org=${o.id}`}
                onClick={(e) => {
                  e.preventDefault()
                  navigate(`/firm/queue?org=${o.id}`)
                }}
              >
                see all {o.workItems.total}
              </a>
            )}
          </div>
          {top.map((w: any, i: number) => (
            <div key={i} className="work-item" style={{ padding: '4px 0' }}>
              <span className={`sev-dot sev-${w.severity}`} />
              <span className="small truncate">{w.title}</span>
            </div>
          ))}
        </div>
        {o.serviceLevel === 'managed' && retainer > 0 && <ProgressBar size="sm" value={x?.hoursThisMonth || 0} max={retainer} label={`${(x?.hoursThisMonth || 0).toFixed(1)} of ${retainer} retainer hours used this month`} />}
      </div>
    </Card>
  )
}

function CreateClient({ open, onClose }: { open: boolean; onClose: () => void }) {
  const catalog = useCatalog()
  const navigate = useNavigate()
  const { data: sum } = useApi<any>(open ? '/api/firm/summary' : null)
  const blank = { name: '', region: 'in', sector: 'saas', serviceLevel: 'managed', primaryConsultantId: 'usr_anil', website: '', description: '', city: '' }
  const [f, setF] = useState(blank)
  const set = (k: string) => (v: any) => setF((s) => ({ ...s, [k]: v }))
  const create = async () => {
    if (!f.name.trim()) {
      toast('Give the client a name', 'warning')
      return
    }
    const org = await api.post('/api/orgs', { ...f, primaryConsultantId: f.serviceLevel === 'managed' ? f.primaryConsultantId || null : null, country: f.region === 'eu' ? 'DE' : 'IN' })
    await loadMe(true)
    toast(`${org.data.name} created — setup starts with a few questions`, 'success')
    onClose()
    setF(blank)
    navigate(`/o/${org.id}`)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a client"
      subtitle="A private workspace for the client. You can fill in the rest during setup."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create}>
            Create client
          </Button>
        </>
      }
    >
      <Field label="Client name" required>
        <TextInput value={f.name} onChange={set('name')} placeholder="e.g. Lotus Diagnostics" autoFocus />
      </Field>
      <FormRow>
        <Field label="Main region">
          <Select value={f.region} onChange={set('region')} options={[{ value: 'in', label: 'India' }, { value: 'eu', label: 'European Union' }]} allowEmpty={false} />
        </Field>
        <Field label="Sector">
          <Select value={f.sector} onChange={set('sector')} options={(catalog.sectors || []).map((s: any) => ({ value: s.key, label: s.label }))} />
        </Field>
      </FormRow>
      <FormRow>
        <Field label="Service level" hint="Managed: your consultants do the work. Self-serve: the client does.">
          <Select value={f.serviceLevel} onChange={set('serviceLevel')} options={[{ value: 'managed', label: 'Managed by the firm' }, { value: 'self_serve', label: 'Self-serve' }]} allowEmpty={false} />
        </Field>
        <Field label="Primary consultant">
          <Select value={f.primaryConsultantId} onChange={set('primaryConsultantId')} disabled={f.serviceLevel !== 'managed'} options={(sum?.team || []).map((u: any) => ({ value: u.id, label: u.name }))} placeholder="None" />
        </Field>
      </FormRow>
      <FormRow>
        <Field label="City">
          <TextInput value={f.city} onChange={set('city')} placeholder="Mumbai" />
        </Field>
        <Field label="Website">
          <TextInput value={f.website} onChange={set('website')} placeholder="https://" />
        </Field>
      </FormRow>
      <Field label="What does the client do?">
        <TextArea value={f.description} onChange={set('description')} rows={3} />
      </Field>
    </Modal>
  )
}
