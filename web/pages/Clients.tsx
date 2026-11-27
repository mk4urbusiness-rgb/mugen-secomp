// Firm: the list of clients with readiness per phase, and "Create client".
import { ArrowRight, Building2, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, loadMe, useApi, useCatalog } from '../api'
import { Badge, Button, Card, EmptyState, Field, FormRow, Grid, LoadingBlock, Modal, Page, SearchInput, Select, Stat, TextArea, TextInput, toast, Toolbar } from '../ui'
import { OrgMark } from '../shell/chrome'

const PHASES = ['Scope', 'Discover', 'Design', 'Operate', 'Assure']

export function Clients() {
  const { data, loading } = useApi<{ orgs: any[] }>('/api/firm/overview')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const orgs = (data?.orgs || []).filter((o) => !q || o.name.toLowerCase().includes(q.toLowerCase()))
  const all = data?.orgs || []
  const totalWork = all.reduce((s, o) => s + (o.workItems?.total || 0), 0)
  const high = all.reduce((s, o) => s + (o.workItems?.high || 0), 0)

  return (
    <Page
      title="Clients"
      subtitle="Every organisation Secomp Advisory looks after. Open one to work inside its workspace."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
          Create client
        </Button>
      }
    >
      <Grid cols={4}>
        <Stat label="Clients" value={all.length} icon={Building2} tone="primary" />
        <Stat label="Managed by the firm" value={all.filter((o) => o.serviceLevel === 'managed').length} hint="the rest are self-serve" />
        <Stat label="Open work items" value={totalWork} tone="warning" />
        <Stat label="High priority" value={high} tone="danger" />
      </Grid>
      <Toolbar>
        <SearchInput value={q} onChange={setQ} placeholder="Search clients…" />
      </Toolbar>
      {loading && !data ? (
        <LoadingBlock />
      ) : !orgs.length ? (
        <Card>
          <EmptyState icon={Building2} title="No clients match" action={<Button onClick={() => setOpen(true)}>Create client</Button>} />
        </Card>
      ) : (
        <div className="stack">
          {orgs.map((o) => (
            <ClientRow key={o.id} o={o} />
          ))}
        </div>
      )}
      <CreateClient open={open} onClose={() => setOpen(false)} />
    </Page>
  )
}

function ClientRow({ o }: { o: any }) {
  const navigate = useNavigate()
  return (
    <Card onClick={() => navigate(`/o/${o.id}`)}>
      <div className="row" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <OrgMark name={o.name} size={42} />
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div className="row-wrap">
            <span className="strong" style={{ fontSize: 15.5 }}>
              {o.name}
            </span>
            <Badge tone={o.serviceLevel === 'managed' ? 'primary' : 'neutral'} size="sm">
              {o.serviceLevel === 'managed' ? 'Managed' : 'Self-serve'}
            </Badge>
            <Badge size="sm">{o.region === 'eu' ? 'EU' : 'India'}</Badge>
          </div>
          <div className="muted small mt-8">
            {o.counts.activities} activities · {o.counts.vendors} vendors · {o.counts.people} people · {o.counts.openTasks} open tasks
            {o.consultant ? ` · consultant ${o.consultant.name}` : ''}
          </div>
        </div>
        <div style={{ flex: '2 1 360px', display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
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
                  {r.total ? `${r.pct}%` : '—'}
                </div>
              </div>
            )
          })}
        </div>
        <div className="row" style={{ alignSelf: 'center' }}>
          {o.workItems?.high > 0 && <Badge tone="danger">{o.workItems.high} high</Badge>}
          <Button size="sm" iconRight={ArrowRight} to={`/o/${o.id}`}>
            Open
          </Button>
        </div>
      </div>
    </Card>
  )
}

function CreateClient({ open, onClose }: { open: boolean; onClose: () => void }) {
  const catalog = useCatalog()
  const navigate = useNavigate()
  const [f, setF] = useState({ name: '', region: 'in', sector: 'saas', serviceLevel: 'managed', website: '', description: '', city: '' })
  const set = (k: string) => (v: any) => setF((s) => ({ ...s, [k]: v }))
  const create = async () => {
    if (!f.name.trim()) {
      toast('Give the client a name', 'warning')
      return
    }
    const org = await api.post('/api/orgs', { ...f, country: f.region === 'eu' ? 'DE' : 'IN' })
    await loadMe(true)
    toast(`${org.data.name} created`, 'success')
    onClose()
    setF({ name: '', region: 'in', sector: 'saas', serviceLevel: 'managed', website: '', description: '', city: '' })
    navigate(`/o/${org.id}`)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a client"
      subtitle="You can fill in the rest during setup."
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
        <Field label="City">
          <TextInput value={f.city} onChange={set('city')} placeholder="Mumbai" />
        </Field>
      </FormRow>
      <Field label="Website">
        <TextInput value={f.website} onChange={set('website')} placeholder="https://" />
      </Field>
      <Field label="What does the client do?">
        <TextArea value={f.description} onChange={set('description')} rows={3} />
      </Field>
    </Modal>
  )
}
