// Privacy requests list (rights) and the "Log a request" modal.
import { CalendarClock, CheckCircle2, ExternalLink, Inbox, Plus, Sparkles, Timer, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { runAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Countdown, Field, FormRow, Grid, Modal, Page, Select, SearchInput, Stat, Table, Tabs, TextArea, TextInput, Toolbar, DateInput, fmtDate, toast } from '../../ui'
import { CHANNEL_LABEL, DAY, LAW_LABEL, LAW_TONE, OPEN, RequestStatus, RightsTabs, countryOptions, median, regimeFor, rightsFor, typeLabel } from './shared'

export function DueCell({ r }: { r: any }) {
  const d = r.data
  if (d.status === 'closed_unverified') return <span className="muted small">Closed {fmtDate(d.closedAt)}</span>
  if (!OPEN.has(d.status)) {
    const late = d.closedAt && new Date(d.closedAt).getTime() > new Date(d.dueAt).getTime()
    return <span className={late ? 'small' : 'small'}>{late ? <Badge tone="danger">Late</Badge> : <Badge tone="success">On time</Badge>} <span className="muted">{fmtDate(d.closedAt)}</span></span>
  }
  if (d.clockPausedAt) return <Badge tone="info">Clock stopped</Badge>
  if (d.status === 'unverified') return <span className="muted small">Starts when verified</span>
  return <Countdown deadline={d.dueAt} startedAt={d.receivedAt} compact />
}

export function RequestsPage() {
  const { items, loading } = useRecords('rights.request')
  const { items: complaints } = useRecords('rights.complaint')
  const { org } = useOrg()
  const p = useOrgPath()
  const navigate = useNavigate()
  const [tab, setTab] = useState('open')
  const [q, setQ] = useState('')
  const [logOpen, setLogOpen] = useState(false)
  const now = Date.now()

  const stats = useMemo(() => {
    const active = items.filter((r) => OPEN.has(r.data.status) && r.data.status !== 'unverified')
    const overdue = active.filter((r) => !r.data.clockPausedAt && new Date(r.data.dueAt).getTime() < now)
    const soon = active.filter((r) => !r.data.clockPausedAt && new Date(r.data.dueAt).getTime() >= now && new Date(r.data.dueAt).getTime() - now < 7 * DAY)
    const done = items.filter((r) => (r.data.status === 'completed' || r.data.status === 'refused') && r.data.closedAt && now - new Date(r.data.closedAt).getTime() < 90 * DAY)
    const onTime = done.filter((r) => new Date(r.data.closedAt).getTime() <= new Date(r.data.dueAt).getTime()).length
    const days = done.map((r) => (new Date(r.data.closedAt).getTime() - new Date(r.data.receivedAt).getTime()) / DAY)
    return { active: active.length, overdue: overdue.length, soon: soon.length, onTime: done.length ? Math.round((onTime / done.length) * 100) : 100, done: done.length, median: Math.round(median(days) * 10) / 10 }
  }, [items, now])

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return items
      .filter((r) => (tab === 'open' ? OPEN.has(r.data.status) : tab === 'closed' ? !OPEN.has(r.data.status) : true))
      .filter((r) => !s || [r.data.ref, r.data.requesterName, r.data.requesterEmail, typeLabel(r.data.requestType)].some((v) => String(v || '').toLowerCase().includes(s)))
      .sort((a, b) => (tab === 'closed' ? String(b.data.closedAt || '').localeCompare(String(a.data.closedAt || '')) : String(a.data.dueAt).localeCompare(String(b.data.dueAt))))
  }, [items, tab, q])

  const toAck = complaints.filter((c) => !c.data.acknowledgedAt)
  const slug = org?.data?.slug || ''

  return (
    <Page2
      actions={
        <>
          <a className="btn btn-secondary btn-md" href={`/p/${slug}/request`} target="_blank" rel="noreferrer">
            <ExternalLink size={16} />
            <span className="btn-label">Open the request portal</span>
          </a>
          <Button variant="primary" icon={Plus} onClick={() => setLogOpen(true)}>
            Log a request
          </Button>
        </>
      }
    >
      <RightsTabs active="requests" />
      <Grid cols={5}>
        <Stat label="Open requests" value={stats.active} icon={Inbox} hint="verified and in progress" />
        <Stat label="Due in 7 days" value={stats.soon} icon={CalendarClock} tone={stats.soon ? 'warning' : undefined} />
        <Stat label="Overdue" value={stats.overdue} icon={TriangleAlert} tone={stats.overdue ? 'danger' : 'success'} hint={stats.overdue ? 'past the legal deadline' : 'none'} />
        <Stat label="On time (90 days)" value={stats.done ? `${stats.onTime}%` : '—'} icon={CheckCircle2} tone={stats.done ? 'success' : undefined} hint={stats.done ? `${stats.done} answered` : 'nothing answered yet'} />
        <Stat label="Median days to answer" value={stats.done ? stats.median : '—'} icon={Timer} hint="last 90 days" />
      </Grid>
      {toAck.length > 0 && (
        <Callout tone="warning" title={`${toAck.length} UK complaint${toAck.length > 1 ? 's' : ''} to acknowledge`} action={<Button size="sm" to={p('rights/complaints')}>Open complaints</Button>}>
          UK law requires an acknowledgement within 30 days. {toAck[0].data.name}'s complaint must be acknowledged by {fmtDate(toAck[0].data.dueAckAt)}.
        </Callout>
      )}
      <Card padded={false}>
        <div style={{ padding: '12px 16px 0' }}>
          <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search by name, email or reference…" />}>
            <Tabs
              variant="pills"
              value={tab}
              onChange={setTab}
              tabs={[
                { key: 'open', label: 'Open', count: items.filter((r) => OPEN.has(r.data.status)).length },
                { key: 'closed', label: 'Closed', count: items.filter((r) => !OPEN.has(r.data.status)).length },
                { key: 'all', label: 'All', count: items.length },
              ]}
            />
          </Toolbar>
        </div>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={(r: any) => navigate(p(`rights/${r.id}`))}
          empty={tab === 'open' ? 'No open requests — nice.' : 'Nothing here yet.'}
          columns={[
            { key: 'ref', label: 'Ref', width: 120, render: (r: any) => <span className="mono small">{r.data.ref}</span> },
            { key: 'requestType', label: 'Type', render: (r: any) => <strong>{typeLabel(r.data.requestType)}</strong> },
            { key: 'regime', label: 'Law', render: (r: any) => <Badge tone={LAW_TONE[r.data.regime]}>{LAW_LABEL[r.data.regime] || r.data.regime}</Badge> },
            {
              key: 'requesterName',
              label: 'Requester',
              render: (r: any) => (
                <div>
                  <div>{r.data.requesterName}</div>
                  <div className="muted tiny">{CHANNEL_LABEL[r.data.channel] || r.data.channel} · {r.data.country}</div>
                </div>
              ),
            },
            { key: 'receivedAt', label: 'Received', render: (r: any) => fmtDate(r.data.receivedAt), sort: (r: any) => r.data.receivedAt },
            { key: 'status', label: 'Status', render: (r: any) => <RequestStatus status={r.data.status} size="sm" /> },
            { key: 'dueAt', label: 'Due', render: (r: any) => <DueCell r={r} />, sort: (r: any) => r.data.dueAt },
          ]}
        />
      </Card>
      <div className="muted small">
        Requests arrive through the public portal (one-time code, no account) or are logged here when they come by email or phone. When a request is verified, the clock starts and the register decides which systems to search.
      </div>
      <LogRequestModal open={logOpen} onClose={() => setLogOpen(false)} onCreated={(id) => navigate(p(`rights/${id}`))} />
    </Page2>
  )
}

// Page wrapper with the shared title (keeps the JSX above readable).
function Page2({ actions, children }: { actions: any; children: any }) {
  return (
    <Page title="Privacy requests" subtitle="People asking to see, correct or delete their data, withdraw consent or raise a grievance. Each request has a legal clock, and the register tells us which systems to search." actions={actions}>
      {children}
    </Page>
  )
}

function LogRequestModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const catalog = useCatalog()
  const { org } = useOrg()
  const [paste, setPaste] = useState('')
  const [ai, setAi] = useState<any>(null)
  const [f, setF] = useState<any>({ channel: 'email', country: 'IN', requestType: 'access', subjectCategory: 'app_users', relationship: 'self', receivedAt: new Date().toISOString().slice(0, 10) })
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  const regime = regimeFor(f.country, org?.data?.region)
  const rights = rightsFor(catalog, regime)

  const classify = async () => {
    const r = await runAction('rights', 'classify', { text: paste })
    setAi(r)
  }
  const applyAi = () => {
    setF((s: any) => ({ ...s, requestType: ai.requestType, country: ai.country, requesterName: ai.requesterName || s.requesterName, requesterEmail: ai.requesterEmail || s.requesterEmail, details: paste.slice(0, 600) }))
    setAi({ ...ai, accepted: true })
  }
  const submit = async () => {
    const rec = await runAction('rights', 'create', { ...f, regime, receivedAt: f.receivedAt ? new Date(f.receivedAt + 'T10:00:00').toISOString() : undefined })
    toast(`Request ${rec.data.ref} logged`)
    onClose()
    onCreated(rec.id)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={720}
      title="Log a request"
      subtitle="For requests that came by email, phone or letter. Paste the message and let AI fill in the form, or type it in."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!f.requesterName || !(f.requesterEmail || f.requesterPhone)}>
            Log request
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Paste the message (optional)">
          <TextArea value={paste} onChange={setPaste} rows={3} placeholder={'Hello, I live in Berlin and I want you to delete my account and all my data.\nRegards,\nJonas Klein, jonas.klein@mail.demo'} />
        </Field>
        <div className="row">
          <Button variant="ai" icon={Sparkles} size="sm" onClick={classify} disabled={!paste.trim()}>
            Read it with AI
          </Button>
        </div>
        {ai && (
          <AiCard
            compact
            title={`${typeLabel(ai.requestType)} request · ${LAW_LABEL[ai.regime] || ai.regime}`}
            confidence={ai.confidence}
            reason={ai.reason}
            status={ai.accepted ? 'accepted' : null}
            acceptLabel="Fill in the form"
            onAccept={applyAi}
            onDismiss={() => setAi(null)}
          >
            <div className="small">
              {ai.requesterName || 'Name not found'} · {ai.requesterEmail || 'email not found'} · country {ai.country}
            </div>
          </AiCard>
        )}
        <FormRow cols={2}>
          <Field label="Name of the person" required>
            <TextInput value={f.requesterName} onChange={set('requesterName')} />
          </Field>
          <Field label="Where do they live?" hint={`Law: ${LAW_LABEL[regime]}`}>
            <Select value={f.country} onChange={set('country')} options={countryOptions(catalog)} allowEmpty={false} />
          </Field>
        </FormRow>
        <FormRow cols={2}>
          <Field label="Email used with us">
            <TextInput value={f.requesterEmail} onChange={set('requesterEmail')} type="email" />
          </Field>
          <Field label="Mobile number">
            <TextInput value={f.requesterPhone} onChange={set('requesterPhone')} />
          </Field>
        </FormRow>
        <FormRow cols={2}>
          <Field label="What do they want?">
            <Select value={f.requestType} onChange={set('requestType')} options={rights.map((r) => ({ value: r.code, label: `${typeLabel(r.code)} — ${r.label} (${r.ref})` }))} allowEmpty={false} />
          </Field>
          <Field label="Who are they to us?" hint="Decides which systems the register searches">
            <Select value={f.subjectCategory} onChange={set('subjectCategory')} options={catalog.subjectCategories} allowEmpty={false} />
          </Field>
        </FormRow>
        <FormRow cols={3}>
          <Field label="Received by">
            <Select value={f.channel} onChange={set('channel')} options={[{ value: 'email', label: 'Email' }, { value: 'phone', label: 'Phone' }, { value: 'in_app', label: 'In the app' }, { value: 'letter', label: 'Letter' }]} allowEmpty={false} />
          </Field>
          <Field label="Received on">
            <DateInput value={f.receivedAt} onChange={set('receivedAt')} />
          </Field>
          <Field label="Made by">
            <Select value={f.relationship} onChange={set('relationship')} options={[{ value: 'self', label: 'The person themselves' }, { value: 'parent_guardian', label: 'A parent or guardian' }, { value: 'nominee', label: 'A nominee' }, { value: 'agent', label: 'An authorised agent' }]} allowEmpty={false} />
          </Field>
        </FormRow>
        <Field label="What they asked, in their words">
          <TextArea value={f.details} onChange={set('details')} rows={3} />
        </Field>
      </div>
    </Modal>
  )
}
