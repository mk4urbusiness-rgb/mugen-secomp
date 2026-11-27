// One privacy request: legal clock, identity check, routing to systems, exemptions, response and timeline.
import { Ban, CheckCircle2, Clock, Database, FileText, Link2, Mail, PauseCircle, PlayCircle, Plug, RefreshCw, Send, ShieldCheck, Sparkles, StickyNote, User, XCircle } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { labelOf, runAction, useCatalog, useOrg, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Countdown, EmptyState, Field, Grid, KeyValue, LoadingBlock, Markdown, Modal, Page, PersonName, ProgressBar, RadioCards, Select, Stepper, Table, TextArea, Timeline, fmtDate, fmtDateTime, humanize, toast } from '../../ui'
import { CHANNEL_LABEL, DAY, LAW_LABEL, LAW_TONE, OPEN, RELATIONSHIP_LABEL, RequestStatus, clockRule, typeLabel } from './shared'

const STEPS = ['Received', 'Identity checked', 'Systems searched', 'Response drafted', 'Approved', 'Sent']

function stepOf(d: any, tasks: any[]) {
  if (d.sentAt || d.status === 'completed') return 6
  if (d.approvedAt) return 5
  if (d.responseMd) return 4
  if (tasks.length && tasks.every((t) => t.data.status === 'done')) return 3
  if (d.verifiedAt) return 2
  return 1
}

export function RequestPage() {
  const { id } = useParams()
  const p = useOrgPath()
  const { org } = useOrg()
  const catalog = useCatalog()
  const { rec, loading } = useRecord('rights.request', id)
  const { items: tasks } = useRecords('rights.task', { requestId: id })
  const [modal, setModal] = useState<string | null>(null)
  const [taskFor, setTaskFor] = useState<any>(null)

  if (!rec) return loading ? <LoadingBlock /> : <Page title="Request not found" back={p('rights')}><EmptyState title="This request does not exist" /></Page>
  const d = rec.data
  const act = (name: string, body: any = {}, msg?: string) => async () => {
    await runAction('rights', name, { id: rec.id, ...body })
    if (msg) toast(msg)
  }
  const isOpen = OPEN.has(d.status)
  const answered = tasks.filter((t) => t.data.status === 'done').length
  const allDone = tasks.length > 0 && answered === tasks.length
  const days = Number(org?.data?.dsrPublishedDays) || 30
  const firstMonthEnd = (() => {
    const x = new Date(d.receivedAt)
    x.setUTCMonth(x.getUTCMonth() + 1)
    return x.getTime() + (d.pausedDays || 0) * DAY
  })()
  const sortedTasks = [...tasks].sort((a, b) => Number(a.data.status === 'done') - Number(b.data.status === 'done') || String(a.data.systemName).localeCompare(String(b.data.systemName)))

  return (
    <Page
      title={`${typeLabel(d.requestType)} request from ${d.requesterName}`}
      badge={<RequestStatus status={d.status} />}
      subtitle={
        <span className="row row-wrap">
          <span className="mono">{d.ref}</span>·<Badge tone={LAW_TONE[d.regime]}>{LAW_LABEL[d.regime]}</Badge>·<span>received {fmtDateTime(d.receivedAt)} by {CHANNEL_LABEL[d.channel] || d.channel}</span>
        </span>
      }
      back={{ to: p('rights'), label: 'All requests' }}
      actions={
        <>
          <Button icon={StickyNote} onClick={() => setModal('note')}>
            Add note
          </Button>
          {isOpen && (
            <Button variant="danger" icon={Ban} onClick={() => setModal('refuse')}>
              Refuse
            </Button>
          )}
        </>
      }
    >
      <Card>
        <Stepper steps={STEPS} current={stepOf(d, tasks)} />
      </Card>

      <Grid cols={3}>
        <Card title="Legal clock" icon={Clock}>
          <div className="stack">
            {d.status === 'closed_unverified' ? (
              <div className="muted">The clock never started — the person did not confirm who they are.</div>
            ) : !isOpen ? (
              <Countdown deadline={d.dueAt} doneAt={d.closedAt} />
            ) : d.clockPausedAt ? (
              <Callout tone="info" title="Clock stopped">
                Since {fmtDateTime(d.clockPausedAt)}: {d.pauseReason}
              </Callout>
            ) : d.status === 'unverified' ? (
              <div className="muted">Starts counting from receipt; the request is not verified yet.</div>
            ) : (
              <div style={{ fontSize: 18 }}>
                <Countdown deadline={d.dueAt} startedAt={d.receivedAt} />
              </div>
            )}
            <KeyValue
              cols={1}
              items={[
                { label: 'Deadline', value: fmtDateTime(d.dueAt) },
                d.extension && { label: 'Extended', value: `+${d.extension.months} month(s): ${d.extension.reason}` },
                d.pausedDays > 0 && { label: 'Days stopped', value: `${d.pausedDays}` },
              ]}
            />
            <div className="muted small">{clockRule(d.regime, days)}</div>
            {d.regime === 'dpdp' && <div className="muted tiny">DPDP rights apply from 13 May 2027 — {org?.data?.name} already answers within its published period.</div>}
            {isOpen && (
              <div className="row row-wrap">
                {d.regime !== 'dpdp' && !d.extension && Date.now() < firstMonthEnd && (
                  <Button size="sm" icon={Clock} onClick={() => setModal('extend')}>
                    Extend deadline
                  </Button>
                )}
                {d.regime === 'uk_gdpr' && !d.clockPausedAt && (
                  <Button size="sm" icon={PauseCircle} onClick={() => setModal('pause')}>
                    Stop the clock
                  </Button>
                )}
                {d.clockPausedAt && (
                  <Button size="sm" variant="primary" icon={PlayCircle} onClick={act('resumeClock', {}, 'Clock restarted')}>
                    Restart the clock
                  </Button>
                )}
              </div>
            )}
          </div>
        </Card>

        <Card title="Requester" icon={User}>
          <KeyValue
            cols={1}
            items={[
              { label: 'Name', value: d.requesterName },
              { label: 'Email', value: d.requesterEmail || '—' },
              { label: 'Mobile', value: d.requesterPhone || '—' },
              { label: 'Who they are to us', value: labelOf(catalog.subjectCategories, d.subjectCategory) },
              { label: 'Made by', value: RELATIONSHIP_LABEL[d.relationship] || d.relationship },
              { label: 'Lives in', value: labelOf(catalog.countries, d.country) },
            ]}
          />
        </Card>

        <Card title="Identity check" icon={ShieldCheck}>
          {d.verifiedAt ? (
            <div className="stack-sm">
              <div className="row">
                <CheckCircle2 size={18} className="text-success" color="var(--success, #059669)" /> <strong>Verified</strong> <span className="muted small">{fmtDateTime(d.verifiedAt)}</span>
              </div>
              <div className="small">{d.verificationMethod}</div>
              <div className="muted tiny">Checked against details already held — never by asking for Aadhaar or a passport just to verify.</div>
            </div>
          ) : d.status === 'closed_unverified' ? (
            <div className="stack-sm">
              <div className="row">
                <XCircle size={18} color="#6b7280" /> <strong>Never verified</strong>
              </div>
              <div className="muted small">A code was sent on {fmtDate(d.codeSentAt || d.receivedAt)}, but it was never entered. Closed {fmtDate(d.closedAt)}.</div>
            </div>
          ) : (
            <div className="stack">
              <div className="muted small">We need to be sure the request comes from the person (or someone allowed to act for them).</div>
              <div className="row row-wrap">
                <Button size="sm" variant="primary" icon={ShieldCheck} onClick={() => setModal('verify')}>
                  Mark verified
                </Button>
                <Button size="sm" onClick={act('closeUnverified', {}, 'Closed as unverified')}>
                  Close as unverified
                </Button>
              </div>
            </div>
          )}
          {d.relationship !== 'self' && d.guardianStatement && <Callout tone="warning" title="Acting for someone else">{d.guardianStatement}</Callout>}
        </Card>
      </Grid>

      {d.details && (
        <Callout tone="neutral" title="What they asked" icon={Mail}>
          “{d.details}”
        </Callout>
      )}

      <Card
        title="Systems to search"
        icon={Database}
        subtitle={`From the register: activities that include "${humanize(d.subjectCategory)}" → their systems. Connectors answer by themselves; system owners get a task with a deadline and reminders.`}
        actions={
          d.verifiedAt && isOpen ? (
            <Button size="sm" icon={RefreshCw} onClick={act('route', {}, 'Register checked')}>
              Check the register again
            </Button>
          ) : null
        }
        padded={false}
      >
        {tasks.length ? (
          <>
            <div style={{ padding: '12px 16px' }}>
              <ProgressBar value={answered} max={tasks.length} label={`${answered} of ${tasks.length} systems answered`} tone={allDone ? 'success' : 'primary'} />
            </div>
            <Table
              rows={sortedTasks}
              columns={[
                {
                  key: 'systemName',
                  label: 'System',
                  render: (t: any) => (
                    <div>
                      <strong>{t.data.systemName}</strong>
                      <div className="muted tiny">{(t.data.activityRefs || []).join(', ')}</div>
                    </div>
                  ),
                },
                {
                  key: 'owner',
                  label: 'Answered by',
                  render: (t: any) =>
                    t.data.connector ? (
                      <Badge tone="ai" icon={Plug}>
                        Connector
                      </Badge>
                    ) : (
                      <PersonName id={t.data.ownerPersonId} />
                    ),
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (t: any) =>
                    t.data.status === 'done' ? (
                      <Badge tone={t.data.result?.found ? 'success' : 'neutral'}>{t.data.result?.found ? 'Data found' : 'Nothing found'}</Badge>
                    ) : (
                      <Countdown deadline={t.data.dueAt} compact />
                    ),
                },
                {
                  key: 'result',
                  label: 'What they found',
                  render: (t: any) =>
                    t.data.result ? (
                      <div className="small">
                        {t.data.result.summary}
                        {t.data.result.items?.length > 0 && <div className="muted tiny">{t.data.result.items.map((i: any) => `${i.label}: ${i.value}`).join(' · ')}</div>}
                      </div>
                    ) : (
                      <span className="muted small">{t.data.linkSentAt ? `Private link sent ${fmtDate(t.data.linkSentAt)}` : 'Waiting for the owner'}</span>
                    ),
                },
                {
                  key: 'actions',
                  label: '',
                  sort: false,
                  render: (t: any) =>
                    t.data.status !== 'done' && isOpen ? (
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <Button size="sm" icon={Link2} onClick={async () => { const r = await runAction('rights', 'askOwner', { taskId: t.id }); toast(`Private link emailed to ${r.sentTo}`) }}>
                          Send link
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => setTaskFor(t)}>
                          Record answer
                        </Button>
                      </div>
                    ) : null,
                },
              ]}
            />
          </>
        ) : (
          <EmptyState compact icon={Database} title={d.verifiedAt ? 'No systems in the register for this kind of person' : 'Routing starts when the request is verified'} text={d.verifiedAt ? 'Search the main systems by hand and note what you found below.' : 'Verify the requester first — then the register lists the systems to search.'} />
        )}
      </Card>

      <Grid cols={2}>
        <ExemptionsCard rec={rec} isOpen={isOpen} />
        <ResponseCard rec={rec} allDone={allDone} isOpen={isOpen} onEdit={() => setModal('edit')} slug={org?.data?.slug} />
      </Grid>

      <Card title="Timeline" icon={FileText}>
        <Timeline items={[...(d.history || [])].reverse().map((h: any) => ({ title: h.text, at: h.at, actor: h.by, tone: h.tone || undefined }))} />
      </Card>

      <RecordAnswerModal task={taskFor} onClose={() => setTaskFor(null)} />
      <TextModal open={modal === 'note'} onClose={() => setModal(null)} title="Add a note" label="Note" onSave={(text) => runAction('rights', 'addNote', { id: rec.id, text }).then(() => toast('Note added'))} />
      <TextModal open={modal === 'pause'} onClose={() => setModal(null)} title="Stop the clock" subtitle="UK GDPR: the clock stops while you wait for ID or clarification. We email the person to ask." label="What do you need from them?" initial="A copy of the email we sent you on signing up, to confirm the account is yours" onSave={(reason) => runAction('rights', 'pauseClock', { id: rec.id, reason }).then(() => toast('Clock stopped and the person was asked'))} />
      <ExtendModal open={modal === 'extend'} onClose={() => setModal(null)} id={rec.id} />
      <VerifyModal open={modal === 'verify'} onClose={() => setModal(null)} id={rec.id} />
      <RefuseModal open={modal === 'refuse'} onClose={() => setModal(null)} id={rec.id} />
      <EditResponseModal open={modal === 'edit'} onClose={() => setModal(null)} rec={rec} />
    </Page>
  )
}

function ExemptionsCard({ rec, isOpen }: { rec: any; isOpen: boolean }) {
  const d = rec.data
  const [text, setText] = useState('')
  const sugg = (d.exemptionSuggestions || []).filter((s: any) => s.status === 'proposed')
  return (
    <Card
      title="Exemptions and redactions"
      icon={ShieldCheck}
      subtitle="What must be kept or left out, and why. Refusals and redactions are a person's call."
      actions={
        isOpen ? (
          <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => { await runAction('rights', 'flagExemptions', { id: rec.id }); toast('AI checked for exemptions', 'ai') }}>
            Check with AI
          </Button>
        ) : null
      }
    >
      <div className="stack">
        {(d.exemptions || []).length ? (
          <ul className="stack-sm" style={{ margin: 0, paddingLeft: 18 }}>
            {d.exemptions.map((e: any, i: number) => (
              <li key={i} className="small">
                {e.text} <span className="muted tiny">— {e.by}, {fmtDate(e.at)}{e.origin === 'ai' ? ' (suggested by AI)' : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="muted small">No exemptions recorded.</div>
        )}
        {sugg.length > 0 && (
          <AiCard compact title="Possible exemptions to check" reason="Built from the request type, the systems searched and retention rules in the register." confidence="medium" onDismiss={() => Promise.all((d.exemptionSuggestions || []).map((s: any, i: number) => (s.status === 'proposed' ? runAction('rights', 'dismissSuggestion', { id: rec.id, suggestionIndex: i }) : null)))}>
            <div className="stack-sm">
              {(d.exemptionSuggestions || []).map((s: any, i: number) =>
                s.status === 'proposed' ? (
                  <div key={i} className="row-between" style={{ gap: 12, alignItems: 'flex-start' }}>
                    <span className="small">{s.text}</span>
                    <Button size="sm" onClick={() => runAction('rights', 'addExemption', { id: rec.id, text: s.text, origin: 'ai', suggestionIndex: i }).then(() => toast('Exemption note added'))}>
                      Add
                    </Button>
                  </div>
                ) : null,
              )}
            </div>
          </AiCard>
        )}
        {isOpen && (
          <div className="stack-sm">
            <TextArea value={text} onChange={setText} rows={2} placeholder="e.g. Ticket #4471 names her partner — remove that line before sending." />
            <div>
              <Button size="sm" disabled={!text.trim()} onClick={async () => { await runAction('rights', 'addExemption', { id: rec.id, text }); setText(''); toast('Exemption note added') }}>
                Add note
              </Button>
            </div>
          </div>
        )}
        {d.status === 'refused' && <Callout tone="danger" title="Refused">{d.refusalReason}</Callout>}
      </div>
    </Card>
  )
}

function ResponseCard({ rec, allDone, isOpen, onEdit, slug }: { rec: any; allDone: boolean; isOpen: boolean; onEdit: () => void; slug?: string }) {
  const d = rec.data
  const [busy, setBusy] = useState(false)
  const draft = async () => {
    setBusy(true)
    try {
      await runAction('rights', 'draftResponse', { id: rec.id })
      toast('Response drafted with AI', 'ai')
    } finally {
      setBusy(false)
    }
  }
  const isAccess = d.requestType === 'access' || d.requestType === 'portability'
  return (
    <Card title="Response" icon={Send} subtitle={isAccess ? 'A letter plus the data each system returned, sent as a one-time secure download.' : 'A letter confirming what was done, sent as a one-time secure link.'}>
      <div className="stack">
        {!d.responseMd && !busy ? (
          d.status === 'closed_unverified' || d.status === 'refused' ? (
            <div className="muted small">No response — the request was closed.</div>
          ) : (
            <EmptyState
              compact
              icon={Sparkles}
              title="No response yet"
              text={allDone ? 'All systems have answered. Draft the reply now.' : 'You can draft now, but some systems have not answered yet.'}
              action={
                <Button variant="ai" icon={Sparkles} onClick={draft} disabled={!d.verifiedAt}>
                  Draft response with AI
                </Button>
              }
            />
          )
        ) : (
          <AiCard
            title={d.approvedAt ? `Approved by ${d.approvedBy}` : d.responseOrigin === 'ai' ? 'Draft reply' : 'Edited reply'}
            body={d.responseMd}
            loading={busy}
            status={d.approvedAt ? 'accepted' : null}
            confidence={d.responseOrigin === 'ai' ? 0.82 : null}
            reason={d.responseOrigin === 'ai' ? 'Built from what each system returned, the exemption notes and the complaint route for this law.' : null}
            acceptLabel="Approve"
            onAccept={!d.approvedAt && isOpen ? async () => { await runAction('rights', 'approve', { id: rec.id }); toast('Response approved') } : undefined}
            onRegenerate={isOpen ? draft : undefined}
            footer={
              isOpen ? (
                <Button size="sm" variant="ghost" onClick={onEdit}>
                  Edit
                </Button>
              ) : null
            }
          />
        )}
        {d.approvedAt && !d.sentAt && isOpen && (
          <Callout tone="success" title="Ready to send" action={<Button variant="primary" icon={Send} onClick={async () => { await runAction('rights', 'sendDownload', { id: rec.id }); toast('Secure download link sent') }}>{isAccess ? 'Send secure download link' : 'Send response (secure link)'}</Button>}>
            The person gets an email with a link that works once, expires after 7 days and asks for a one-time code.
          </Callout>
        )}
        {d.sentAt && (
          <Callout tone={d.download?.downloadedAt ? 'success' : 'info'} title={d.download?.downloadedAt ? `Downloaded ${fmtDateTime(d.download.downloadedAt)}` : 'Not downloaded yet'} action={<Button size="sm" icon={RefreshCw} onClick={async () => { await runAction('rights', 'sendDownload', { id: rec.id }); toast('A new link was sent') }}>Send a new link</Button>}>
            Sent {fmtDateTime(d.sentAt)}. {d.download?.expiresAt && (new Date(d.download.expiresAt).getTime() > Date.now() ? `The link expires ${fmtDate(d.download.expiresAt)}.` : 'The link has expired.')}
            {d.download?.url && !d.download.downloadedAt && (
              <>
                {' '}
                <a href={d.download.url} target="_blank" rel="noreferrer">
                  Open what the person sees
                </a>
              </>
            )}
          </Callout>
        )}
      </div>
    </Card>
  )
}

function RecordAnswerModal({ task, onClose }: { task: any; onClose: () => void }) {
  const [found, setFound] = useState('yes')
  const [summary, setSummary] = useState('')
  if (!task) return null
  return (
    <Modal
      open={!!task}
      onClose={onClose}
      title={`What does ${task.data.systemName} hold?`}
      subtitle={`Record the owner's answer for ${task.data.requesterName} (${task.data.requesterEmail || task.data.requesterPhone}).`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('rights', 'answerTask', { taskId: task.id, found: found === 'yes', summary }); toast('Answer recorded'); setSummary(''); onClose() }}>
            Save answer
          </Button>
        </>
      }
    >
      <div className="stack">
        <RadioCards value={found} onChange={setFound} cols={2} options={[{ value: 'yes', label: 'Data found', hint: 'Exported, corrected or deleted as asked' }, { value: 'no', label: 'Nothing found', hint: 'This system holds no data about them' }]} />
        <Field label="What was found or done">
          <TextArea value={summary} onChange={setSummary} rows={3} placeholder={found === 'yes' ? 'e.g. 3 support tickets exported as PDF' : 'e.g. Searched by email and phone — no match'} />
        </Field>
      </div>
    </Modal>
  )
}

function TextModal({ open, onClose, title, subtitle, label, initial = '', onSave }: { open: boolean; onClose: () => void; title: string; subtitle?: string; label: string; initial?: string; onSave: (text: string) => Promise<any> }) {
  const [text, setText] = useState(initial)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!text.trim()} onClick={async () => { await onSave(text); setText(initial); onClose() }}>
            Save
          </Button>
        </>
      }
    >
      <Field label={label}>
        <TextArea value={text} onChange={setText} rows={3} autoFocus />
      </Field>
    </Modal>
  )
}

function ExtendModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const [months, setMonths] = useState('2')
  const [reason, setReason] = useState('Your request covers several years of data across many systems, and one of our providers needs more time to export it.')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Extend the deadline"
      subtitle="Allowed for complex or numerous requests. You must tell the person within the first month — we email them for you."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('rights', 'extend', { id, months: Number(months), reason }); toast('Deadline extended and the person was told'); onClose() }}>
            Extend and tell them
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Extend by">
          <Select value={months} onChange={setMonths} options={[{ value: '1', label: '1 more month' }, { value: '2', label: '2 more months (the maximum)' }]} allowEmpty={false} />
        </Field>
        <Field label="Reason (the person will see this)">
          <TextArea value={reason} onChange={setReason} rows={3} />
        </Field>
      </div>
    </Modal>
  )
}

function VerifyModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const [method, setMethod] = useState('Reply from the email address on the account')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mark identity verified"
      subtitle="Use details you already hold. Once verified, the clock starts and the register routes the request to systems."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('rights', 'verify', { id, method }); toast('Verified — routed to systems'); onClose() }}>
            Verify and route
          </Button>
        </>
      }
    >
      <RadioCards
        value={method}
        onChange={setMethod}
        options={[
          'Reply from the email address on the account',
          'One-time code sent to the registered mobile number',
          'Signed in to the app (in-app request)',
          'Checked against the details we hold (name, mobile and account ID)',
        ].map((m) => ({ value: m, label: m }))}
      />
    </Modal>
  )
}

function RefuseModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const [kind, setKind] = useState('unfounded')
  const [detail, setDetail] = useState('')
  const KINDS: Record<string, string> = {
    unfounded: 'The request is manifestly unfounded',
    excessive: 'The request is excessive (repeated requests for the same data)',
    identity: 'We could not confirm the identity of the person',
    exemption: 'A legal exemption applies',
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Refuse this request"
      subtitle="A person decides this, never the app. The requester gets a letter with the reason and how to complain."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={async () => { await runAction('rights', 'refuse', { id, reason: `${KINDS[kind]}${detail ? `: ${detail}` : '.'}` }); toast('Request refused and the person was told'); onClose() }}>
            Refuse and tell them
          </Button>
        </>
      }
    >
      <div className="stack">
        <RadioCards value={kind} onChange={setKind} options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))} />
        <Field label="Explain in plain words">
          <TextArea value={detail} onChange={setDetail} rows={3} />
        </Field>
      </div>
    </Modal>
  )
}

function EditResponseModal({ open, onClose, rec }: { open: boolean; onClose: () => void; rec: any }) {
  const [text, setText] = useState(rec.data.responseMd || '')
  const [prev, setPrev] = useState(rec.data.responseMd)
  if (prev !== rec.data.responseMd) {
    setPrev(rec.data.responseMd)
    setText(rec.data.responseMd || '')
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={760}
      title="Edit the reply"
      subtitle="Remove other people's details and anything an exemption covers. Saving sends it back for approval."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('rights', 'saveResponse', { id: rec.id, responseMd: text }); toast('Reply saved'); onClose() }}>
            Save
          </Button>
        </>
      }
    >
      <Grid cols={2}>
        <TextArea value={text} onChange={setText} rows={18} mono />
        <div style={{ maxHeight: 420, overflow: 'auto' }}>
          <Markdown text={text} compact />
        </div>
      </Grid>
    </Modal>
  )
}
