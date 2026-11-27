// Steering committee — charter, members, meetings with an agenda built from live work, minutes, decisions and actions.
import { CalendarClock, CalendarPlus, CheckCircle2, ClipboardList, FileText, Gavel, ListChecks, PenLine, Plus, RefreshCw, Send, Sparkles, Trash2, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAction, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Checkbox, ConfirmButton, DateInput, EmptyState, Field, fmtDate, Grid, IconButton, LoadingBlock, Markdown, Modal, Page, PersonChip, PersonSelect, Select, Stat, StatusPill, Table, Tabs, Tag, TextArea, TextInput, toast, usePeopleMap } from '../../ui'
import { MODULE_LABEL } from './shared'

const ROLES = ['Chair', 'Secretary', 'Member', 'Observer']
const KIND_META: Record<string, { label: string; tone: any }> = {
  risk: { label: 'Risk above appetite', tone: 'danger' },
  work_item: { label: 'Overdue or urgent', tone: 'warning' },
  approval: { label: 'Waiting for approval', tone: 'info' },
  incident: { label: 'Incident', tone: 'danger' },
  standing: { label: 'Standing item', tone: 'neutral' },
}

function useCommittee() {
  const { items, loading } = useRecords('governance.committee')
  return { comm: items[0] || null, loading }
}

export function CommitteePage() {
  const { comm, loading } = useCommittee()
  const { items: meetings } = useRecords('governance.meeting')
  const { items: tasks } = useRecords('task')
  const { map } = usePeopleMap()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'meetings'
  const navigate = useNavigate()
  const p = useOrgPath()
  const newMeeting = useAction('governance', 'newMeeting')
  const [open, setOpen] = useState(false)
  const [when, setWhen] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
  const [title, setTitle] = useState('')

  const sorted = [...meetings].sort((a, b) => String(b.data.scheduledFor).localeCompare(String(a.data.scheduledFor)))
  const next = [...meetings].filter((m) => m.data.status === 'scheduled').sort((a, b) => String(a.data.scheduledFor).localeCompare(String(b.data.scheduledFor)))[0]
  const last = sorted.find((m) => m.data.status === 'held')
  const decisions = meetings.reduce((n, m) => n + (m.data.decisions?.length || 0), 0)
  const actionTaskIds = new Set(meetings.flatMap((m) => (m.data.actions || []).map((a: any) => a.taskId)))
  const openActions = tasks.filter((t) => actionTaskIds.has(t.id) && t.data.status !== 'done').length

  const create = async () => {
    const m = await newMeeting({ scheduledFor: when, title })
    setOpen(false)
    setTitle('')
    toast(`Meeting scheduled — the agenda has ${m.data.agenda.length} items from live work`, 'success')
    navigate(p(`governance/committee/${m.id}`))
  }

  return (
    <Page
      title={comm?.data.name || 'Steering committee'}
      subtitle="The group that steers the privacy programme: it decides on risks above the appetite, approves key documents and tracks the roadmap."
      actions={
        <Button variant="primary" icon={CalendarPlus} onClick={() => setOpen(true)}>
          New meeting
        </Button>
      }
    >
      {!next && comm && (
        <Callout tone="warning" title={`No meeting scheduled${last ? ` — the last one was on ${fmtDate(last.data.scheduledFor)}` : ''}`} icon={CalendarClock} action={<Button size="sm" variant="primary" icon={CalendarPlus} onClick={() => setOpen(true)}>Schedule it</Button>}>
          The committee meets {comm.data.cadence === 'quarterly' ? 'every quarter' : 'every month'}. Schedule the next meeting and the agenda builds itself from live work: risks above the appetite, overdue items and records waiting for approval.
        </Callout>
      )}
      <Grid cols={4} gap={12}>
        <Stat label="Next meeting" value={next ? fmtDate(next.data.scheduledFor) : 'Not scheduled'} hint={next ? `${next.data.agenda?.length || 0} agenda items` : comm?.data.cadence === 'quarterly' ? 'Meets every quarter' : 'Meets every month'} icon={CalendarClock} tone={next ? 'primary' : 'warning'} to={next ? p(`governance/committee/${next.id}`) : undefined} />
        <Stat label="Last meeting" value={last ? fmtDate(last.data.scheduledFor) : '—'} hint={last ? last.data.title : 'No meetings yet'} icon={ClipboardList} to={last ? p(`governance/committee/${last.id}`) : undefined} />
        <Stat label="Decisions recorded" value={decisions} hint="Across all meetings" icon={Gavel} />
        <Stat label="Open actions" value={openActions} hint="Actions become tasks" icon={ListChecks} tone={openActions ? 'warning' : 'success'} to={p('settings/tasks')} />
      </Grid>

      <Tabs
        value={tab}
        onChange={(t) => setParams(t === 'meetings' ? {} : { tab: t }, { replace: true })}
        tabs={[
          { key: 'meetings', label: 'Meetings', icon: CalendarClock, count: meetings.length },
          { key: 'charter', label: 'Charter', icon: FileText, badge: comm ? <StatusPill status={comm.data.charterStatus} size="sm" /> : undefined },
          { key: 'members', label: 'Members', icon: Users, count: comm?.data.members?.length || 0 },
        ]}
      />

      {loading && !comm ? <LoadingBlock /> : tab === 'charter' ? <Charter comm={comm} /> : tab === 'members' ? <Members comm={comm} /> : (
        <Card padded={false}>
          <Table
            rows={sorted}
            onRowClick={(m: any) => navigate(p(`governance/committee/${m.id}`))}
            empty={<EmptyState icon={CalendarPlus} title="No meetings yet" text="Schedule the first one — the agenda is built automatically from overdue work, risks above the appetite and records waiting for approval." action={<Button variant="primary" icon={CalendarPlus} onClick={() => setOpen(true)}>New meeting</Button>} />}
            columns={[
              { key: 'scheduledFor', label: 'Date', width: 130, render: (m: any) => <span className="strong">{fmtDate(m.data.scheduledFor)}</span> },
              { key: 'title', label: 'Meeting' },
              { key: 'status', label: 'Status', width: 120, render: (m: any) => <StatusPill status={m.data.status} label={m.data.status === 'held' ? 'Held' : 'Scheduled'} tone={m.data.status === 'held' ? 'success' : 'info'} /> },
              { key: 'agenda', label: 'Agenda', width: 100, render: (m: any) => `${m.data.agenda?.length || 0} items` },
              { key: 'decisions', label: 'Decisions', width: 100, render: (m: any) => m.data.decisions?.length || 0 },
              { key: 'actions', label: 'Actions', width: 90, render: (m: any) => m.data.actions?.length || 0 },
            ]}
          />
        </Card>
      )}

      {tab === 'meetings' && meetings.length > 0 && (
        <Grid cols={2} gap={16}>
          <Card title="Recent decisions" subtitle="The decision log across meetings" icon={Gavel}>
            <div className="stack-sm">
              {sorted.flatMap((m) => (m.data.decisions || []).map((x: any) => ({ ...x, meeting: m }))).slice(0, 5).map((x: any) => (
                <div key={`${x.meeting.id}:${x.id}`} className="small" style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 10 }}>
                  <div>{x.text}</div>
                  <div className="tiny muted">
                    {fmtDate(x.at)} · <Link to={p(`governance/committee/${x.meeting.id}`)}>{x.meeting.data.title}</Link>
                  </div>
                </div>
              ))}
              {!decisions && <div className="small muted">No decisions yet.</div>}
            </div>
          </Card>
          <Card title="Actions from meetings" subtitle="Each action is a task with an owner" icon={ListChecks}>
            <div className="stack-sm">
              {sorted.flatMap((m) => (m.data.actions || []).map((x: any) => ({ ...x, meeting: m }))).slice(0, 6).map((x: any) => {
                const t = tasks.find((tk) => tk.id === x.taskId)
                const done = t?.data.status === 'done'
                return (
                  <div key={`${x.meeting.id}:${x.id}`} className="row-between small" style={{ padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ minWidth: 0 }}>
                      <span className="strong">{x.text}</span>
                      <span className="tiny muted"> · {map.get(x.ownerPersonId)?.data?.name || 'No owner'} · due {fmtDate(x.dueAt)}</span>
                    </span>
                    <StatusPill status={done ? 'done' : 'open'} size="sm" />
                  </div>
                )
              })}
            </div>
          </Card>
        </Grid>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="New meeting" subtitle="The agenda is built automatically from live work. You can rebuild it any time before the meeting." icon={CalendarPlus} footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" icon={CalendarPlus} onClick={create}>
            Schedule and build the agenda
          </Button>
        </>
      }>
        <div className="stack">
          <Field label="Date">
            <DateInput value={when} onChange={setWhen} />
          </Field>
          <Field label="Title (optional)" hint="Leave empty for “committee name — month”.">
            <TextInput value={title} onChange={setTitle} placeholder="e.g. Steering committee — November" />
          </Field>
          <div className="small muted">Every member gets an email with the agenda.</div>
        </div>
      </Modal>
    </Page>
  )
}

function Charter({ comm }: { comm: any }) {
  const draft = useAction('governance', 'draftCharter')
  const save = useAction('governance', 'saveCommittee')
  const approve = useAction('governance', 'approveCharter')
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  if (!comm?.data.charterMd) {
    return (
      <EmptyState icon={FileText} title="No charter yet" text="The AI drafts a charter from a template: purpose, members, how often you meet, what the committee decides and how it reports." action={<Button variant="ai" icon={Sparkles} onClick={async () => {
        await draft()
        toast('Charter drafted — check it, then approve', 'ai')
      }}>Draft the charter with AI</Button>} />
    )
  }
  const d = comm.data
  if (d.charterStatus === 'proposed')
    return (
      <AiCard
        title="Draft charter"
        body={d.charterMd}
        reason="Built from the charter template, your committee members, the risk appetite and the laws in scope."
        confidence="high"
        acceptLabel="Use this draft"
        onAccept={async () => {
          await save({ charterMd: d.charterMd })
          toast('Draft saved — approve it when the committee agrees', 'success')
        }}
        onDismiss={async () => {
          await save({ charterMd: '' })
        }}
        onRegenerate={async () => {
          await draft()
        }}
      />
    )
  return (
    <Card
      title="Charter"
      subtitle={d.charterStatus === 'approved' ? `Approved by ${d.approvedBy} on ${fmtDate(d.approvedAt)}` : 'Draft — waiting for the committee to approve it'}
      icon={FileText}
      actions={
        <div className="row">
          <StatusPill status={d.charterStatus} />
          {!edit && (
            <Button size="sm" icon={PenLine} onClick={() => {
              setText(d.charterMd)
              setEdit(true)
            }}>
              Edit
            </Button>
          )}
          {d.charterStatus !== 'approved' && !edit && (
            <Button size="sm" variant="primary" icon={CheckCircle2} onClick={async () => {
              await approve()
              toast('Charter approved', 'success')
            }}>
              Approve charter
            </Button>
          )}
        </div>
      }
    >
      {edit ? (
        <div className="stack">
          <Callout tone="warning">Saving changes sends the charter back for approval.</Callout>
          <TextArea value={text} onChange={setText} rows={22} mono />
          <div className="row">
            <Button variant="primary" onClick={async () => {
              await save({ charterMd: text })
              setEdit(false)
              toast('Charter saved as a draft', 'success')
            }}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEdit(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Markdown text={d.charterMd} />
      )}
    </Card>
  )
}

function Members({ comm }: { comm: any }) {
  const save = useAction('governance', 'saveCommittee')
  const { map } = usePeopleMap()
  const [personId, setPersonId] = useState('')
  const [role, setRole] = useState('Member')
  const members: any[] = comm?.data.members || []
  const update = async (list: any[], msg: string) => {
    await save({ members: list })
    toast(msg, 'success')
  }
  return (
    <Grid cols={3} gap={16}>
      <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
        <Card title="Members" subtitle="Choose who sits on the committee and their role" icon={Users} padded={false}>
          <Table
            rows={members.map((m, i) => ({ ...m, i }))}
            rowKey={(m: any) => m.personId}
            empty="No members yet."
            columns={[
              { key: 'personId', label: 'Person', render: (m: any) => <PersonChip name={map.get(m.personId)?.data?.name || '…'} sub={map.get(m.personId)?.data?.title} /> },
              { key: 'role', label: 'Role', width: 170, render: (m: any) => <Select value={m.role} onChange={(v) => update(members.map((x, j) => (j === m.i ? { ...x, role: v } : x)), 'Role updated')} options={ROLES} allowEmpty={false} /> },
              { key: 'x', label: '', width: 60, sort: false, render: (m: any) => <IconButton icon={Trash2} label="Remove" size="sm" onClick={() => update(members.filter((_, j) => j !== m.i), 'Member removed')} /> },
            ]}
          />
        </Card>
      </div>
      <Card title="Add a member" icon={Plus}>
        <div className="stack">
          <Field label="Person">
            <PersonSelect value={personId} onChange={setPersonId} employeesOnly />
          </Field>
          <Field label="Role">
            <Select value={role} onChange={setRole} options={ROLES} allowEmpty={false} />
          </Field>
          <Button variant="primary" icon={Plus} disabled={!personId || members.some((m) => m.personId === personId)} onClick={async () => {
            await update([...members, { personId, role }], 'Member added')
            setPersonId('')
          }}>
            Add member
          </Button>
          <Field label="How often the committee meets">
            <Select value={comm?.data.cadence || 'monthly'} onChange={async (v) => {
              await save({ cadence: v })
              toast('Meeting rhythm updated', 'success')
            }} options={[{ value: 'monthly', label: 'Every month' }, { value: 'quarterly', label: 'Every quarter' }]} allowEmpty={false} />
          </Field>
        </div>
      </Card>
    </Grid>
  )
}

// ------------------------------------------------------------------ one meeting
export function MeetingPage() {
  const { meetingId } = useParams()
  const p = useOrgPath()
  const { rec: m, loading } = useRecord('governance.meeting', meetingId)
  const { items: tasks } = useRecords('task')
  const { map } = usePeopleMap()
  const refresh = useAction('governance', 'refreshAgenda')
  const toggle = useAction('governance', 'toggleAgendaItem')
  const summary = useAction('governance', 'draftAgendaSummary')
  const decideSummary = useAction('governance', 'decideSummary')
  const saveMinutes = useAction('governance', 'saveMinutes')
  const addDecision = useAction('governance', 'addDecision')
  const addAction = useAction('governance', 'addMeetingAction')
  const close = useAction('governance', 'closeMeeting')
  const [minutes, setMinutes] = useState('')
  const [editMinutes, setEditMinutes] = useState(false)
  const [decision, setDecision] = useState('')
  const [act, setAct] = useState({ text: '', ownerPersonId: '', dueAt: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10) })

  useEffect(() => {
    if (m) setMinutes(m.data.minutesMd || '')
  }, [m?.id, m?.data?.minutesMd])

  if (loading && !m) return <LoadingBlock />
  if (!m) return <EmptyState title="Meeting not found" action={<Button to={p('governance/committee')}>Back to the committee</Button>} />
  const d = m.data
  const held = d.status === 'held'
  const taskOf = (id: string) => tasks.find((t) => t.id === id)

  return (
    <Page
      title={d.title}
      subtitle={`${held ? 'Held on' : 'Scheduled for'} ${fmtDate(d.scheduledFor)} · ${d.agenda?.length || 0} agenda items${d.agendaBuiltAt ? ` · agenda built ${fmtDate(d.agendaBuiltAt)}` : ''}`}
      back={{ to: p('governance/committee'), label: 'Committee' }}
      badge={<StatusPill status={d.status} label={held ? 'Held' : 'Scheduled'} />}
      actions={
        !held ? (
          <>
            <Button icon={RefreshCw} onClick={async () => {
              const r = await refresh({ id: m.id })
              toast(`Agenda rebuilt from live work — ${r.data.agenda.length} items`, 'success')
            }}>
              Rebuild agenda
            </Button>
            <Button variant="ai" icon={Sparkles} onClick={async () => {
              await summary({ id: m.id })
              toast('Briefing drafted', 'ai')
            }}>
              AI briefing
            </Button>
            <ConfirmButton variant="primary" icon={Send} title="Mark as held" confirm="Mark the meeting as held and email the decisions and actions to every member?" confirmLabel="Mark as held" confirmVariant="primary" onConfirm={async () => {
              await close({ id: m.id })
              toast('Meeting marked as held — minutes sent to the members', 'success')
            }}>
              Mark as held
            </ConfirmButton>
          </>
        ) : undefined
      }
    >
      {d.summaryMd && d.summaryStatus === 'proposed' && (
        <AiCard title="Briefing for the committee" body={d.summaryMd} confidence="medium" reason="Summarises the agenda, which is built from live work in every module." acceptLabel="Keep briefing" onAccept={async () => {
          await decideSummary({ id: m.id, accept: true })
          toast('Briefing kept on the meeting', 'success')
        }} onDismiss={() => decideSummary({ id: m.id, accept: false })} />
      )}
      {d.summaryMd && d.summaryStatus === 'accepted' && (
        <Card title="Briefing" icon={Sparkles} compact>
          <Markdown text={d.summaryMd} compact />
        </Card>
      )}

      <Grid cols={3} gap={16}>
        <div style={{ gridColumn: 'span 2', minWidth: 0 }} className="stack-lg">
          <Card title="Agenda" subtitle={held ? 'What was discussed' : 'Built automatically: risks above the appetite, overdue work, records waiting for approval and open incidents'} icon={ClipboardList}>
            {(d.agenda || []).length ? (
              <div className="stack" style={{ gap: 0 }}>
                {d.agenda.map((a: any, i: number) => {
                  const k = KIND_META[a.kind] || KIND_META.standing
                  return (
                    <div key={a.id || i} className="row" style={{ alignItems: 'flex-start', gap: 12, padding: '11px 0', borderTop: i ? '1px solid var(--border)' : 0 }}>
                      <span className="strong muted" style={{ width: 20, textAlign: 'right', flex: 'none' }}>
                        {i + 1}.
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row-wrap" style={{ gap: 6 }}>
                          {a.href ? (
                            <Link to={a.href} className="strong" style={{ color: 'var(--text)' }}>
                              {a.title}
                            </Link>
                          ) : (
                            <span className="strong">{a.title}</span>
                          )}
                        </div>
                        {a.detail && <div className="small muted" style={{ marginTop: 2 }}>{a.detail}</div>}
                        <div className="row-wrap" style={{ gap: 4, marginTop: 6 }}>
                          <Badge tone={k.tone} size="sm">
                            {k.label}
                          </Badge>
                          {a.source && a.source !== 'committee' && <Tag>{MODULE_LABEL[a.source] || a.source}</Tag>}
                        </div>
                      </div>
                      <Checkbox checked={!!a.done} onChange={() => toggle({ id: m.id, itemId: a.id })} label={<span className="tiny muted">Discussed</span>} />
                    </div>
                  )
                })}
              </div>
            ) : (
              <EmptyState compact title="Nothing on the agenda" text="Rebuild it from live work." />
            )}
          </Card>

          <Card title="Minutes" icon={FileText} actions={!editMinutes ? <Button size="sm" icon={PenLine} onClick={() => setEditMinutes(true)}>{d.minutesMd ? 'Edit' : 'Write minutes'}</Button> : undefined}>
            {editMinutes ? (
              <div className="stack">
                <TextArea value={minutes} onChange={setMinutes} rows={10} placeholder={'- Present: …\n- Discussed: …\n- Agreed: …'} />
                <div className="row">
                  <Button variant="primary" onClick={async () => {
                    await saveMinutes({ id: m.id, minutesMd: minutes })
                    setEditMinutes(false)
                    toast('Minutes saved', 'success')
                  }}>
                    Save minutes
                  </Button>
                  <Button variant="ghost" onClick={() => setEditMinutes(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : d.minutesMd ? (
              <Markdown text={d.minutesMd} />
            ) : (
              <div className="muted small">No minutes yet.</div>
            )}
          </Card>
        </div>

        <div className="stack-lg" style={{ minWidth: 0 }}>
          <Card title="Decisions" icon={Gavel} subtitle="The decision log">
            <div className="stack-sm">
              {(d.decisions || []).map((x: any) => (
                <div key={x.id} className="small" style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 10 }}>
                  <div>{x.text}</div>
                  <div className="tiny muted">
                    {x.decidedBy || 'Committee'} · {fmtDate(x.at)}
                  </div>
                </div>
              ))}
              {!(d.decisions || []).length && <div className="small muted">No decisions recorded yet.</div>}
              <TextArea value={decision} onChange={setDecision} rows={2} placeholder="Record a decision…" />
              <div>
                <Button size="sm" icon={Gavel} disabled={decision.trim().length < 5} onClick={async () => {
                  await addDecision({ id: m.id, text: decision })
                  setDecision('')
                  toast('Decision recorded', 'success')
                }}>
                  Record decision
                </Button>
              </div>
            </div>
          </Card>

          <Card title="Actions" icon={ListChecks} subtitle="Each action becomes a task with an owner">
            <div className="stack-sm">
              {(d.actions || []).map((x: any) => {
                const t = taskOf(x.taskId)
                return (
                  <div key={x.id} className="small" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <span className="strong" style={{ textDecoration: t?.data.status === 'done' ? 'line-through' : undefined }}>{x.text}</span>
                      <StatusPill status={t?.data.status === 'done' ? 'done' : 'open'} size="sm" />
                    </div>
                    <div className="row" style={{ marginTop: 4, gap: 8 }}>
                      {x.ownerPersonId && <PersonChip name={map.get(x.ownerPersonId)?.data?.name || '…'} size={18} />}
                      <span className="tiny muted">due {fmtDate(x.dueAt)}</span>
                    </div>
                  </div>
                )
              })}
              {!(d.actions || []).length && <div className="small muted">No actions yet.</div>}
              <Field label="New action">
                <TextInput value={act.text} onChange={(v) => setAct({ ...act, text: v })} placeholder="What needs doing" />
              </Field>
              <PersonSelect value={act.ownerPersonId} onChange={(v) => setAct({ ...act, ownerPersonId: v })} placeholder="Owner…" />
              <DateInput value={act.dueAt} onChange={(v) => setAct({ ...act, dueAt: v })} />
              <div>
                <Button size="sm" variant="primary" icon={Plus} disabled={act.text.trim().length < 5} onClick={async () => {
                  await addAction({ id: m.id, ...act })
                  setAct({ ...act, text: '' })
                  toast('Action added — a task was created for the owner', 'success')
                }}>
                  Add action
                </Button>
              </div>
            </div>
          </Card>

          <Card title="Attendees" icon={Users} compact>
            <div className="stack-sm">
              {(d.attendees || []).map((id: string) => (
                <PersonChip key={id} name={map.get(id)?.data?.name || '…'} sub={map.get(id)?.data?.title} size={22} />
              ))}
            </div>
          </Card>
        </div>
      </Grid>
    </Page>
  )
}
