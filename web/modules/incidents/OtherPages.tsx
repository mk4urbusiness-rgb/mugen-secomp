// Regulator register (incidents/regulators), tabletop exercises (incidents/tabletop) and the protocol (incidents/protocol).
import { BookOpen, CheckCircle2, ClipboardCheck, Flag, Inbox, Landmark, ListChecks, Pencil, Play, Plus, Send, Sparkles, Square, Swords, Timer, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { runAction, useOrg, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Countdown, DateInput, EmptyState, Field, FormRow, Grid, Markdown, Modal, NumberInput, Page, PersonChip, PersonSelect, Select, Stat, StatusPill, Table, Tag, TextArea, TextInput, fmtDate, fmtDateTime, fmtDuration, toast, usePeopleMap } from '../../ui'
import { DAY, IncidentsTabs } from './shared'

// ------------------------------------------------------------------ regulator register
const DIRECTORY = [
  { name: 'CERT-In (Indian Computer Emergency Response Team)', when: 'Cyber incidents: within 6 hours', how: 'incident@cert-in.org.in · +91 1800 11 4949' },
  { name: 'Data Protection Board of India', when: 'Every personal data breach, from 13 May 2027', how: 'Online portal (digital by design)' },
  { name: 'EU supervisory authorities', when: 'Within 72 hours unless unlikely to result in a risk', how: 'Through the EU representative; the authority where people are affected' },
  { name: 'UK Information Commission (formerly ICO)', when: 'Within 72 hours unless unlikely to result in a risk', how: 'Online breach report form' },
  { name: 'Reserve Bank of India', when: 'Regulated entities: within 6 hours', how: 'CSITE cell, through the RBI portal' },
]

export function RegulatorsPage() {
  const { items, loading } = useRecords('incidents.regulator')
  const { org } = useOrg()
  const people = usePeopleMap()
  const [logOpen, setLogOpen] = useState(false)
  const [reply, setReply] = useState<any>(null)
  const now = Date.now()
  const open = items.filter((r) => r.data.status === 'open')
  const dueSoon = open.filter((r) => r.data.responseDueAt && new Date(r.data.responseDueAt).getTime() - now < 14 * DAY)
  const overdue = open.filter((r) => r.data.responseDueAt && new Date(r.data.responseDueAt).getTime() < now)
  const rows = [...items].sort((a, b) => Number(a.data.status !== 'open') - Number(b.data.status !== 'open') || String(b.data.receivedAt).localeCompare(String(a.data.receivedAt)))
  const showRbi = (org?.data?.frameworks || []).includes('rbi')
  return (
    <Page
      title="Regulator register"
      subtitle="Every letter to and from a regulator, with the date a reply is due. Only the people named in the protocol speak to regulators."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setLogOpen(true)}>
          Log correspondence
        </Button>
      }
    >
      <IncidentsTabs active="regulators" />
      <Grid cols={3}>
        <Stat label="Open items" value={open.length} icon={Inbox} />
        <Stat label="Replies due in 14 days" value={dueSoon.length} icon={Timer} tone={dueSoon.length ? 'warning' : undefined} />
        <Stat label="Overdue replies" value={overdue.length} tone={overdue.length ? 'danger' : 'success'} />
      </Grid>
      <Card padded={false}>
        <Table
          loading={loading}
          rows={rows}
          empty="No correspondence yet."
          columns={[
            {
              key: 'regulator',
              label: 'Regulator',
              width: 210,
              render: (r: any) => (
                <div className="stack-sm">
                  <strong className="small">{r.data.regulator}</strong>
                  <span>
                    <Badge size="sm" tone={r.data.direction === 'inbound' ? 'info' : 'neutral'} icon={r.data.direction === 'inbound' ? Inbox : Send}>
                      {r.data.direction === 'inbound' ? 'From them' : 'To them'}
                    </Badge>
                  </span>
                </div>
              ),
            },
            {
              key: 'subject',
              label: 'Subject',
              render: (r: any) => (
                <div style={{ minWidth: 280 }}>
                  <div className="small">{r.data.subject}</div>
                  {r.data.notes && <div className="muted tiny">{String(r.data.notes).slice(0, 160)}</div>}
                  {r.data.reference && <div className="mono tiny muted">Ref {r.data.reference}</div>}
                </div>
              ),
            },
            { key: 'receivedAt', label: 'Date', width: 110, render: (r: any) => <span className="nowrap small">{fmtDate(r.data.receivedAt)}</span>, sort: (r: any) => r.data.receivedAt },
            {
              key: 'responseDueAt',
              label: 'Reply due',
              render: (r: any) => (r.data.responseDueAt ? r.data.status === 'open' ? <Countdown deadline={r.data.responseDueAt} startedAt={r.data.receivedAt} compact /> : <Countdown deadline={r.data.responseDueAt} doneAt={r.data.respondedAt || r.data.closedAt || r.data.receivedAt} compact /> : <span className="muted small">—</span>),
            },
            { key: 'owner', label: 'Owner', render: (r: any) => (people.name(r.data.ownerPersonId) ? <PersonChip name={people.name(r.data.ownerPersonId)} size={20} /> : <span className="muted">—</span>) },
            { key: 'status', label: 'Status', render: (r: any) => <StatusPill status={r.data.status} /> },
            {
              key: 'act',
              label: '',
              sort: false,
              render: (r: any) =>
                r.data.status === 'open' ? (
                  <Button size="sm" variant="primary" onClick={() => setReply(r)}>
                    Record reply
                  </Button>
                ) : r.data.status === 'responded' ? (
                  <Button size="sm" onClick={async () => { await runAction('incidents', 'closeCorrespondence', { id: r.id }); toast('Closed') }}>
                    Close
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
      <Card title="Regulator directory" icon={Landmark} subtitle="Who to tell and how to reach them.">
        <div className="stack-sm">
          {DIRECTORY.filter((r) => showRbi || !/Reserve Bank/.test(r.name)).map((r) => (
            <div key={r.name} className="row-between row-wrap" style={{ gap: 12, borderBottom: '1px solid var(--border, #eee)', paddingBottom: 8 }}>
              <strong className="small">{r.name}</strong>
              <span className="small muted">{r.when}</span>
              <span className="small">{r.how}</span>
            </div>
          ))}
          <div className="muted tiny">From 2 April 2027 the GDPR Procedural Regulation adds steps to cross-border cases (right to be heard, preliminary findings) — log them here too.</div>
        </div>
      </Card>
      <LogCorrespondenceModal open={logOpen} onClose={() => setLogOpen(false)} />
      <ReplyModal r={reply} onClose={() => setReply(null)} />
    </Page>
  )
}

function LogCorrespondenceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState<any>({ direction: 'inbound', receivedAt: new Date().toISOString().slice(0, 10) })
  const set = (k: string) => (v: any) => setF((s: any) => ({ ...s, [k]: v }))
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={640}
      title="Log correspondence"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!f.regulator || !f.subject}
            onClick={async () => {
              await runAction('incidents', 'logCorrespondence', { ...f, receivedAt: f.receivedAt ? new Date(f.receivedAt + 'T10:00:00').toISOString() : undefined, responseDueAt: f.responseDueAt ? new Date(f.responseDueAt + 'T17:00:00').toISOString() : undefined })
              toast('Added to the register')
              setF({ direction: 'inbound', receivedAt: new Date().toISOString().slice(0, 10) })
              onClose()
            }}
          >
            Add
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="Regulator" required>
            <TextInput value={f.regulator} onChange={set('regulator')} placeholder="e.g. CERT-In" />
          </Field>
          <Field label="Direction">
            <Select value={f.direction} onChange={set('direction')} allowEmpty={false} options={[{ value: 'inbound', label: 'They wrote to us' }, { value: 'outbound', label: 'We wrote to them' }]} />
          </Field>
        </FormRow>
        <Field label="Subject" required>
          <TextInput value={f.subject} onChange={set('subject')} />
        </Field>
        <FormRow cols={3}>
          <Field label="Date">
            <DateInput value={f.receivedAt} onChange={set('receivedAt')} />
          </Field>
          <Field label="Reply due">
            <DateInput value={f.responseDueAt} onChange={set('responseDueAt')} />
          </Field>
          <Field label="Reference">
            <TextInput value={f.reference} onChange={set('reference')} />
          </Field>
        </FormRow>
        <Field label="Owner">
          <PersonSelect value={f.ownerPersonId} onChange={set('ownerPersonId')} employeesOnly />
        </Field>
        <Field label="Notes">
          <TextArea value={f.notes} onChange={set('notes')} rows={3} />
        </Field>
      </div>
    </Modal>
  )
}

function ReplyModal({ r, onClose }: { r: any; onClose: () => void }) {
  const [notes, setNotes] = useState('')
  if (!r) return null
  return (
    <Modal
      open={!!r}
      onClose={onClose}
      title={`Reply to ${r.data.regulator}`}
      subtitle={r.data.subject}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('incidents', 'respondCorrespondence', { id: r.id, notes }); toast('Reply recorded'); setNotes(''); onClose() }}>
            Save
          </Button>
        </>
      }
    >
      <Field label="What did we reply?">
        <TextArea value={notes} onChange={setNotes} rows={4} placeholder="e.g. Sent the TIA for Amplio and the SCCs through EuroRep." />
      </Field>
    </Modal>
  )
}

// ------------------------------------------------------------------ tabletop exercises
export function TabletopPage() {
  const { items, loading } = useRecords('incidents.tabletop')
  const { items: tasks } = useRecords('task', { module: 'incidents' })
  const people = usePeopleMap()
  const [params, setParams] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const sorted = useMemo(() => [...items].sort((a, b) => String(b.data.scheduledFor || b.createdAt).localeCompare(String(a.data.scheduledFor || a.createdAt))), [items])
  const selId = params.get('id') && items.some((t) => t.id === params.get('id')) ? params.get('id')! : sorted[0]?.id
  const t = items.find((x) => x.id === selId)
  const generate = async () => {
    setBusy(true)
    try {
      const rec = await runAction('incidents', 'generateTabletop', {})
      toast('Scenario written with AI from your systems and vendors', 'ai')
      setParams({ id: rec.id })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page
      title="Tabletop exercises"
      subtitle="Practise a breach with your real systems and vendors. Time each step against the clocks and turn the lessons into tasks."
      actions={
        <Button variant="ai" icon={Sparkles} onClick={generate} loading={busy}>
          Generate scenario with AI
        </Button>
      }
    >
      <IncidentsTabs active="tabletop" />
      {!items.length && !loading ? (
        <Card>
          <EmptyState icon={Swords} title="No exercises yet" text="Generate a scenario — AI builds it from your own systems and vendors, with timed injects." action={<Button variant="ai" icon={Sparkles} onClick={generate}>Generate scenario with AI</Button>} />
        </Card>
      ) : (
        <Grid cols={4}>
          <div className="stack">
            {sorted.map((x) => (
              <Card key={x.id} compact onClick={() => setParams({ id: x.id })} tone={x.id === selId ? 'primary' : undefined} title={x.data.title} subtitle={x.data.heldAt ? `Held ${fmtDate(x.data.heldAt)}` : x.data.status === 'running' ? 'Running now' : `Planned for ${fmtDate(x.data.scheduledFor)}`}>
                <StatusPill status={x.data.status} size="sm" tone={x.data.status === 'held' ? 'success' : x.data.status === 'running' ? 'warning' : 'info'} />
              </Card>
            ))}
          </div>
          <div style={{ gridColumn: 'span 3' }}>{t ? <TabletopView t={t} personName={people.name} tasks={tasks} /> : null}</div>
        </Grid>
      )}
    </Page>
  )
}

function Elapsed({ since }: { since: string }) {
  const [, setN] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setN((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  return <span className="mono">{fmtDuration(Date.now() - new Date(since).getTime())}</span>
}

function TabletopView({ t, personName, tasks }: { t: any; personName: (id?: string | null) => string; tasks: any[] }) {
  const d = t.data
  const [rec, setRec] = useState<{ i: number; minutes: number | null; note: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const elapsedMin = d.startedAt ? Math.round((Date.now() - new Date(d.startedAt).getTime()) / 60000) : 0
  const after = async () => {
    setBusy(true)
    try {
      await runAction('incidents', 'draftAfterAction', { id: t.id })
      toast('After-action report drafted', 'ai')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <Card
        title={d.title}
        icon={Swords}
        subtitle={d.heldAt ? `Held ${fmtDateTime(d.heldAt)}` : d.status === 'running' ? 'Exercise running' : `Planned for ${fmtDateTime(d.scheduledFor)}`}
        actions={
          <>
            {d.origin === 'ai' && (
              <Badge tone="ai" icon={Sparkles}>
                AI scenario
              </Badge>
            )}
            {d.status === 'planned' && (
              <Button size="sm" variant="primary" icon={Play} onClick={async () => { await runAction('incidents', 'startTabletop', { id: t.id }); toast('Exercise started — the stopwatch is running') }}>
                Start exercise
              </Button>
            )}
            {d.status === 'running' && (
              <Button size="sm" variant="primary" icon={Square} onClick={async () => { await runAction('incidents', 'finishTabletop', { id: t.id }); toast('Exercise finished') }}>
                Finish exercise
              </Button>
            )}
          </>
        }
      >
        <div className="stack">
          <div>{d.summary}</div>
          {d.status === 'running' && d.startedAt && (
            <Callout tone="warning" icon={Timer} title="Stopwatch">
              Running for <Elapsed since={d.startedAt} />. Record when the team responds to each inject.
            </Callout>
          )}
          <div className="row row-wrap">
            <Users size={14} className="muted" />
            {(d.participantIds || []).map((id: string) => (personName(id) ? <PersonChip key={id} name={personName(id)} size={20} /> : null))}
          </div>
        </div>
      </Card>
      <Card title="Timed injects" icon={Flag} subtitle="What the facilitator reads out, what good looks like, and how long the team took." padded={false}>
        <Table
          rows={(d.injects || []).map((inj: any, i: number) => ({ ...inj, i, r: (d.timings || [])[i] }))}
          columns={[
            { key: 'at', label: 'Target', width: 80, render: (x: any) => <span className="mono small">T+{x.at >= 60 ? `${Math.round((x.at / 60) * 10) / 10}h` : `${x.at}m`}</span> },
            {
              key: 'text',
              label: 'Inject',
              render: (x: any) => (
                <div>
                  <div className="small">{x.text}</div>
                  <div className="muted tiny">Good looks like: {x.expect}</div>
                </div>
              ),
            },
            {
              key: 'r',
              label: 'Team took',
              width: 160,
              render: (x: any) =>
                x.r ? (
                  <div>
                    <Badge tone={x.at && x.r.minutes > x.at * 1.5 ? 'danger' : 'success'}>{x.r.minutes >= 60 ? `${Math.round((x.r.minutes / 60) * 10) / 10} h` : `${x.r.minutes} min`}</Badge>
                    {x.r.note && <div className="muted tiny">{x.r.note}</div>}
                  </div>
                ) : (
                  <span className="muted small">—</span>
                ),
            },
            {
              key: 'act',
              label: '',
              sort: false,
              width: 130,
              render: (x: any) =>
                d.status !== 'planned' ? (
                  <Button size="sm" onClick={() => setRec({ i: x.i, minutes: x.r?.minutes ?? (d.status === 'running' ? elapsedMin : x.at), note: x.r?.note || '' })}>
                    {x.r ? 'Edit' : 'Record response'}
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
      {d.status === 'held' && (
        <Card title="After-action report" icon={ClipboardCheck}>
          {d.afterActionMd || busy ? (
            <div className="stack">
              <AiCard title="After-action report" body={d.afterActionMd} loading={busy} confidence={0.78} reason="Built from the injects, the recorded timings and the notes." onRegenerate={after} />
              <div>
                <div className="row-between">
                  <strong>Actions</strong>
                  {(d.actions || []).some((a: any) => !a.taskId) && (
                    <Button size="sm" variant="primary" icon={ListChecks} onClick={async () => { const r = await runAction('incidents', 'actionsToTasks', { id: t.id }); toast(`${r.created} task(s) created`) }}>
                      Turn actions into tasks
                    </Button>
                  )}
                </div>
                <div className="stack-sm mt-8">
                  {(d.actions || []).map((a: any, i: number) => {
                    const task = tasks.find((x) => x.id === a.taskId)
                    return (
                      <div key={i} className="row-between row-wrap" style={{ gap: 8, borderBottom: '1px solid var(--border, #eee)', paddingBottom: 6 }}>
                        <span className="small">{a.text}</span>
                        <span className="row">
                          {personName(a.ownerPersonId) && <PersonChip name={personName(a.ownerPersonId)} size={20} />}
                          {task ? <StatusPill status={task.data.status} size="sm" /> : <Tag>No task yet</Tag>}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          ) : (
            <EmptyState compact icon={ClipboardCheck} title="No report yet" action={<Button variant="ai" icon={Sparkles} onClick={after}>Draft after-action report with AI</Button>} />
          )}
        </Card>
      )}
      <Modal
        open={!!rec}
        onClose={() => setRec(null)}
        title="Record the team's response"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRec(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={async () => { await runAction('incidents', 'recordInject', { id: t.id, index: rec!.i, minutes: rec!.minutes, note: rec!.note }); toast('Timing recorded'); setRec(null) }}>
              Save
            </Button>
          </>
        }
      >
        {rec && (
          <div className="stack">
            <Field label="Minutes from the start of the exercise">
              <NumberInput value={rec.minutes} onChange={(v) => setRec({ ...rec, minutes: v })} min={0} suffix="min" />
            </Field>
            <Field label="What did the team do?">
              <TextArea value={rec.note} onChange={(v) => setRec({ ...rec, note: v })} rows={3} />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  )
}

// ------------------------------------------------------------------ protocol
export function ProtocolPage() {
  const { items, loading } = useRecords('incidents.protocol')
  const pro = items[0]
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const draft = async () => {
    setBusy(true)
    try {
      await runAction('incidents', 'draftProtocol', {})
      toast('Protocol drafted with AI', 'ai')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Page
      title="Incident and regulator protocol"
      subtitle="Who runs the response, who may speak to which regulator, who approves each message — agreed before anything goes wrong."
      actions={
        <>
          <Button variant="ai" icon={Sparkles} onClick={draft} loading={busy}>
            {pro ? 'Redraft with AI' : 'Draft with AI'}
          </Button>
          {pro && (
            <Button icon={Pencil} onClick={() => { setText(pro.data.bodyMd); setEdit(true) }}>
              Edit
            </Button>
          )}
          {pro && pro.data.status !== 'approved' && (
            <Button variant="primary" icon={CheckCircle2} onClick={async () => { await runAction('incidents', 'approveProtocol', {}); toast('Protocol approved') }}>
              Approve
            </Button>
          )}
        </>
      }
    >
      <IncidentsTabs active="protocol" />
      {pro ? (
        <>
          {pro.data.status === 'approved' ? (
            <Callout tone="success" title={`Version ${pro.data.version || 1} approved by ${pro.data.approvedBy}`}>
              Approved {fmtDateTime(pro.data.approvedAt)}. Editing creates a new draft version that needs approval again.
            </Callout>
          ) : (
            <Callout tone="warning" title={`Version ${pro.data.version || 1} — draft waiting for approval`}>
              {pro.data.origin === 'ai' ? 'Drafted with AI from your people and the law library. Check the names and approve.' : 'Edited — approve it to make it the version in force.'}
            </Callout>
          )}
          <Grid cols={3}>
            <div style={{ gridColumn: 'span 2' }}>
              <Card icon={BookOpen} title="Protocol">
                <Markdown text={pro.data.bodyMd} />
              </Card>
            </div>
            <Card title="History">
              <div className="stack-sm small">
                {[...(pro.data.history || [])].reverse().map((h: any, i: number) => (
                  <div key={i}>
                    <div>{h.text}</div>
                    <div className="muted tiny">
                      {h.by} · {fmtDate(h.at)}
                    </div>
                  </div>
                ))}
                {!(pro.data.history || []).length && <div className="muted">No history yet.</div>}
              </div>
            </Card>
          </Grid>
        </>
      ) : !loading ? (
        <Card>
          <EmptyState icon={BookOpen} title="No protocol yet" text="Draft one with AI from your people, contacts and the notification rules — then edit and approve it." action={<Button variant="ai" icon={Sparkles} onClick={draft}>Draft with AI</Button>} />
        </Card>
      ) : null}
      <Modal
        open={edit}
        onClose={() => setEdit(false)}
        width={820}
        title="Edit the protocol"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={async () => { await runAction('incidents', 'saveProtocol', { bodyMd: text }); toast('Saved as a new draft'); setEdit(false) }}>
              Save draft
            </Button>
          </>
        }
      >
        <Grid cols={2}>
          <TextArea value={text} onChange={setText} rows={22} mono />
          <div style={{ maxHeight: 480, overflow: 'auto' }}>
            <Markdown text={text} compact />
          </div>
        </Grid>
      </Modal>
    </Page>
  )
}
