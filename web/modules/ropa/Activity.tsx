// One processing activity: workflow stepper + next step, and tabs Overview, Questionnaire, Systems & vendors,
// Data flows, Evaluation, Findings, History, Signature.
import { AlertTriangle, CheckCircle2, ClipboardList, Download, FileSignature, Flag, History, Link2, Lock, MessageSquare, RotateCcw, Send, ShieldAlert, ShieldCheck, Sparkles, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { runAction, useApi, useCatalog, useMe, useOrg, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, CopyButton, DateInput, EmptyState, Field, fmtDate, fmtDateTime, Grid, KeyValue, LoadingBlock, Modal, MultiSelect, Page, PersonSelect, Select, StatusPill, Stepper, Table, Tabs, Tag, TextArea, TextInput, Timeline, timeAgo, toast, useDepartmentsMap, usePeopleMap } from '../../ui'
import { ActivityFlows } from '../flows/components'
import { OUTCOME_LABEL } from '../flows/engine'
import { ActivityStatus, basisLabel, downloadCsv, Questionnaire, ScoreBadge, useLiveAction } from './common'
import { changedSince, signatureState, STATUS_LABEL, WORKFLOW_STEPS } from './logic'

const LEADS = ['privacy_manager', 'firm_admin', 'consultant']
const KIND: Record<string, { label: string; tone: string; icon: any }> = {
  created: { label: 'Created', tone: 'neutral', icon: ClipboardList },
  assigned: { label: 'Assigned to the process owner', tone: 'info', icon: Send },
  submitted: { label: 'Submitted', tone: 'ai', icon: CheckCircle2 },
  sent_back: { label: 'Sent back for changes', tone: 'warning', icon: Undo2 },
  flow_mapping: { label: 'Flow mapping started', tone: 'info', icon: Link2 },
  evaluation: { label: 'Evaluation', tone: 'warning', icon: ShieldAlert },
  role: { label: 'Role confirmed', tone: 'success', icon: CheckCircle2 },
  approved: { label: 'Approved', tone: 'success', icon: ShieldCheck },
  signed: { label: 'Signed', tone: 'success', icon: FileSignature },
  reopened: { label: 'Reopened', tone: 'warning', icon: RotateCcw },
}

function useRoles() {
  const { role } = useOrg()
  return { role, lead: LEADS.includes(role), team: LEADS.includes(role) || role === 'privacy_analyst', auditor: role === 'auditor' }
}

function labelList(list: any[], keys: string[] | undefined) {
  return (keys || []).map((k) => list.find((x: any) => x.key === k || x.value === k)?.label || k).join(', ')
}

// ------------------------------------------------------------------ next step panel
function NextStep({ rec, ev }: { rec: any; ev: any }) {
  const a = rec.data
  const R = useRoles()
  const { name } = usePeopleMap()
  const { me } = useMe()
  const { map: people } = usePeopleMap()
  const [owner, setOwner] = useState<string>(a.processOwnerPersonId || '')
  const [due, setDue] = useState<string>(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10))
  const [linkUrl, setLinkUrl] = useState<string | null>(null)
  const [back, setBack] = useState(false)
  const [comment, setComment] = useState('')
  const [reopen, setReopen] = useState(false)
  const [sign, setSign] = useState(false)
  const id = rec.id
  const blockers = ev?.blockers?.length || 0
  const signerIsMe = !!me?.user && people.get(a.signingAuthorityPersonId)?.data?.userId === me.user.id
  const sig = signatureState(a)
  let body: ReactNode = null
  let title = ''
  let tone: any = undefined
  const sendBackBtn = R.team && ['submitted', 'flow_mapping', 'evaluation'].includes(a.status) ? (
    <Button icon={Undo2} onClick={() => setBack(true)}>
      Send back with a note
    </Button>
  ) : null
  switch (a.status) {
    case 'draft':
      title = 'Assign a process owner'
      body = (
        <div className="stack-sm">
          <div className="small muted">The process owner gets a private link (no account) and answers the questions for this one record.</div>
          <div className="row-wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
            <div style={{ minWidth: 260, flex: 1 }}>
              <Field label="Process owner">
                <PersonSelect value={owner} onChange={setOwner} employeesOnly />
              </Field>
            </div>
            <Field label="Due">
              <DateInput value={due} onChange={setDue} />
            </Field>
            <Button variant="primary" icon={Send} disabled={!owner || !R.team} onClick={async () => { const r = await runAction('ropa', 'assignOwner', { activityId: id, personId: owner, dueAt: due }); setLinkUrl(r.url); toast(`Private link sent to ${name(owner)} — see the demo mailbox`) }}>
              Send private link
            </Button>
          </div>
        </div>
      )
      break
    case 'assigned':
    case 'in_progress':
      title = a.status === 'assigned' ? `Waiting for ${name(a.processOwnerPersonId) || 'the owner'} to open the link` : `${name(a.processOwnerPersonId) || 'The owner'} is filling it in`
      body = (
        <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
          <span className="small">
            {ev?.progress ? `${ev.progress.answered} of ${ev.progress.total} answered` : ''}
            {a.ownerDueAt ? ` · due ${fmtDate(a.ownerDueAt)}` : ''}
            {a.ownerDueAt && new Date(a.ownerDueAt).getTime() < Date.now() ? ' (overdue)' : ''}
          </span>
          <div className="grow" />
          {a.ownerLinkUrl && <CopyButton text={a.ownerLinkUrl} label="Copy their link" />}
          {a.ownerLinkUrl && (
            <Button size="sm" variant="ghost" href={`${a.ownerLinkUrl}?code=246810`}>
              Open as the owner
            </Button>
          )}
        </div>
      )
      break
    case 'needs_update':
      title = 'Sent back — waiting for the owner'
      tone = 'warning'
      body = (
        <div className="stack-sm">
          {a.sendBack && (
            <Callout tone="warning" title={`Note from ${a.sendBack.by}, ${timeAgo(a.sendBack.at)}`}>
              {a.sendBack.note}
            </Callout>
          )}
          <div className="row" style={{ gap: 8 }}>
            {a.ownerLinkUrl && <CopyButton text={a.ownerLinkUrl} label="Copy the owner's link" />}
            {a.ownerLinkUrl && (
              <Button size="sm" variant="ghost" href={`${a.ownerLinkUrl}?code=246810`}>
                Open as the owner
              </Button>
            )}
          </div>
        </div>
      )
      break
    case 'submitted':
      title = `Submitted${a.submittedBy ? ` by ${a.submittedBy}` : ''}${a.submittedAt ? `, ${timeAgo(a.submittedAt)}` : ''}`
      body = (
        <div className="row-wrap" style={{ gap: 8 }}>
          <span className="small muted">Check the answers, then map where the data goes.</span>
          <div className="grow" />
          {sendBackBtn}
          <Button variant="primary" icon={Link2} disabled={!R.team} onClick={async () => { await runAction('ropa', 'startFlowMapping', { activityId: id }); toast('Flow mapping started — try “Map this activity with AI” on the Data flows tab') }}>
            Start flow mapping
          </Button>
        </div>
      )
      break
    case 'flow_mapping':
      title = 'Map the data flows'
      body = (
        <div className="row-wrap" style={{ gap: 8 }}>
          <span className="small muted">{ev ? `${ev.flows.length} flow${ev.flows.length === 1 ? '' : 's'} mapped.` : ''} The rules judge each flow law by law.</span>
          <div className="grow" />
          {sendBackBtn}
          <Button variant="primary" icon={ShieldAlert} disabled={!R.team} onClick={async () => { const r = await runAction('ropa', 'mappingDone', { activityId: id }); toast(r.evaluation.blockers.length ? `In evaluation — ${r.evaluation.blockers.length} item(s) block approval` : 'In evaluation — nothing blocks approval') }}>
            Mapping done — evaluate
          </Button>
        </div>
      )
      break
    case 'evaluation':
      title = blockers ? `Approval is blocked by ${blockers} item${blockers > 1 ? 's' : ''}` : 'Nothing blocks approval'
      tone = blockers ? 'danger' : 'success'
      body = (
        <div className="stack-sm">
          {blockers > 0 && (
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {ev.blockers.slice(0, 4).map((b: any, i: number) => (
                <li key={i}>{b.text}</li>
              ))}
              {blockers > 4 && <li>…and {blockers - 4} more on the Evaluation tab</li>}
            </ul>
          )}
          <div className="row-wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              <TextInput value={comment} onChange={setComment} placeholder="Approval comment (optional)" disabled={!!blockers || !R.lead} />
            </div>
            {sendBackBtn}
            <Button variant="primary" icon={ShieldCheck} disabled={!!blockers || !R.lead} title={!R.lead ? 'Only the privacy manager can approve' : blockers ? 'Clear the blockers first' : undefined} onClick={async () => { await runAction('ropa', 'approve', { activityId: id, comment }); toast('Approved — send it to the signing authority next') }}>
              Approve
            </Button>
          </div>
          {!R.lead && <div className="tiny muted">Only the privacy manager approves records.</div>}
        </div>
      )
      break
    case 'approved':
      title = `Approved${a.approvedBy ? ` by ${a.approvedBy}` : ''} — waiting for ${name(a.signingAuthorityPersonId) || 'the signing authority'} to sign`
      tone = 'success'
      body = (
        <div className="row-wrap" style={{ gap: 8 }}>
          {a.approvalComment && <span className="small muted">“{a.approvalComment}”</span>}
          <div className="grow" />
          {R.team && (
            <Button icon={RotateCcw} variant="ghost" onClick={() => setReopen(true)}>
              Reopen
            </Button>
          )}
          {a.signerLinkUrl && <CopyButton text={a.signerLinkUrl} label="Copy signing link" />}
          {R.team && (
            <Button icon={Send} onClick={async () => { const r = await runAction('ropa', 'sendToSigner', { activityId: id }); setLinkUrl(r.url); toast(`Signing link sent to ${name(a.signingAuthorityPersonId)}`) }}>
              {a.signerLinkUrl ? 'Send the signing link again' : 'Send to signing authority'}
            </Button>
          )}
          {signerIsMe && (
            <Button variant="primary" icon={FileSignature} onClick={() => setSign(true)}>
              Sign now
            </Button>
          )}
        </div>
      )
      break
    case 'signed':
      title = sig === 'signed_then_edited' ? 'Signed, then edited' : `Signed by ${a.signedBy}, ${fmtDate(a.signedAt)}`
      tone = sig === 'signed_then_edited' ? 'warning' : 'success'
      body = (
        <div className="row-wrap" style={{ gap: 8 }}>
          <span className="small muted">{sig === 'signed_then_edited' ? `Changed after signing: ${changedSince(a.signedSnapshot, a).join(', ')}.` : 'The stored fingerprint matches the record.'}</span>
          <div className="grow" />
          {R.team && sig === 'signed_then_edited' && (
            <Button variant="primary" icon={Send} onClick={async () => { const r = await runAction('ropa', 'resign', { activityId: id }); setLinkUrl(r.url); toast('Re-approved and sent for signing again') }}>
              Send for signing again
            </Button>
          )}
          {R.team && (
            <Button icon={RotateCcw} variant="ghost" onClick={() => setReopen(true)}>
              Reopen
            </Button>
          )}
        </div>
      )
      break
  }
  return (
    <>
      <Card title={title} tone={tone} compact className="mt-16">
        {body}
        {linkUrl && (
          <Callout tone="info" className="mt-8" title="Private link created and emailed (see the demo mailbox)" action={<CopyButton text={linkUrl} />}>
            <span className="mono small">{linkUrl}</span>
          </Callout>
        )}
      </Card>
      <SendBackModal open={back} onClose={() => setBack(false)} id={id} owner={name(a.processOwnerPersonId)} />
      <ReopenModal open={reopen} onClose={() => setReopen(false)} id={id} />
      <SignModal open={sign} onClose={() => setSign(false)} id={id} name={`${a.ref} ${a.name}`} />
    </>
  )
}

function SendBackModal({ open, onClose, id, owner }: { open: boolean; onClose: () => void; id: string; owner: string }) {
  const [note, setNote] = useState('')
  return (
    <Modal open={open} onClose={onClose} title="Send back for changes" subtitle={`${owner || 'The owner'} sees this note at the top of their page and in the email.`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={note.trim().length < 10} onClick={async () => { await runAction('ropa', 'sendBack', { activityId: id, note }); toast('Sent back — the owner was emailed'); onClose() }}>Send back</Button></>}>
      <Field label="Note for the owner" required hint="At least 10 characters">
        <TextArea value={note} onChange={setNote} rows={4} placeholder="e.g. The analytics SDK still sends health events. Please confirm the new allow-list and update the data categories." autoFocus />
      </Field>
    </Modal>
  )
}

function ReopenModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const [reason, setReason] = useState('')
  return (
    <Modal open={open} onClose={onClose} title="Reopen this record" subtitle="It goes back to the owner as “Needs update”. The old signature stays in the history." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" disabled={reason.trim().length < 10} onClick={async () => { await runAction('ropa', 'reopen', { activityId: id, reason }); toast('Record reopened', 'info'); onClose() }}>Reopen</Button></>}>
      <Field label="Why?" required>
        <TextArea value={reason} onChange={setReason} rows={3} />
      </Field>
    </Modal>
  )
}

function SignModal({ open, onClose, id, name }: { open: boolean; onClose: () => void; id: string; name: string }) {
  const [s, setS] = useState('I confirm this record is complete and accurate.')
  return (
    <Modal open={open} onClose={onClose} title={`Sign ${name}`} subtitle="Your statement and a fingerprint of the exact record are stored. Any later edit shows as “signed, then edited”." icon={FileSignature} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" icon={FileSignature} disabled={s.trim().length < 20} onClick={async () => { await runAction('ropa', 'sign', { activityId: id, statement: s }); toast('Signed — fingerprint stored'); onClose() }}>Sign</Button></>}>
      <Field label="Your statement" required hint={`${s.trim().length} characters (at least 20)`}>
        <TextArea value={s} onChange={setS} rows={3} />
      </Field>
    </Modal>
  )
}

// ------------------------------------------------------------------ tabs
function OverviewTab({ rec, ev, go }: { rec: any; ev: any; go: (t: string) => void }) {
  const a = rec.data
  const C = useCatalog()
  const { name: depName } = useDepartmentsMap()
  const { items: systems } = useRecords('system')
  const { items: vendors } = useRecords('vendor')
  const p = useOrgPath()
  const inferred = (k: string, label: string) => (
    <span className="row" style={{ gap: 6 }}>
      {label}
      {(a.inferredFields || []).includes(k) && (
        <Tag tone="ai" title="Filled in by AI or discovery — confirm with the owner">
          inferred
        </Tag>
      )}
    </span>
  )
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)', gap: 16 }}>
      <Card title="About this activity">
        <KeyValue
          items={[
            { label: 'Purpose', value: a.purpose, full: true },
            { label: 'What happens', value: a.description, full: true },
            { label: inferred('recordType', 'Our role'), value: <span className="row" style={{ gap: 6 }}>{String(a.recordType || '—').replace(/_/g, ' ')}{a.roleConfirmed ? <Badge tone="success" size="sm">confirmed</Badge> : <Badge tone="warning" size="sm">not confirmed</Badge>}</span> },
            { label: 'Number of people', value: { lt_1k: 'Fewer than 1,000', '1k_10k': '1,000–10,000', '10k_100k': '10,000–100,000', '100k_1m': '100,000–1 million', gt_1m: 'More than 1 million' }[a.volumeBand as string] || '—' },
            { label: inferred('lawfulBasisGdpr', 'Lawful basis (GDPR)'), value: basisLabel(C, a.lawfulBasisGdpr) },
            { label: inferred('lawfulBasisDpdp', 'Lawful basis (DPDP)'), value: basisLabel(C, a.lawfulBasisDpdp) },
            { label: 'People concerned', value: labelList(C.subjectCategories, a.subjectCategories), full: true },
            { label: inferred('dataCategories', 'Kinds of data'), value: labelList(C.dataCategories, a.dataCategories), full: true },
            { label: 'Sensitive data', value: a.specialCategories ? 'Yes' : 'No' },
            { label: "Children's data", value: a.children ? 'Yes' : 'No' },
            { label: inferred('retentionPeriod', 'Retention'), value: a.retentionPeriod, full: true },
            { label: 'Deletion', value: a.deletionMethod, full: true },
            { label: 'Security measures', value: a.securityMeasures, full: true },
          ]}
        />
      </Card>
      <div className="stack">
        <Card title="People" compact>
          <KeyValue cols={1} items={[{ label: 'Department', value: depName(a.departmentId) }, { label: 'Process owner', value: <PersonCell id={a.processOwnerPersonId} /> }, { label: 'Signing authority', value: <PersonCell id={a.signingAuthorityPersonId} /> }]} />
        </Card>
        <Card title="Checks" compact actions={<Button size="sm" variant="ghost" onClick={() => go('evaluation')}>Details</Button>} tone={ev?.blockers?.length ? undefined : 'success'}>
          {!ev ? (
            <LoadingBlock height={60} />
          ) : (
            <div className="stack-sm">
              <div className="row-wrap" style={{ gap: 6 }}>
                <Badge tone={ev.blockers.length ? 'danger' : 'success'}>{ev.blockers.length} blocker{ev.blockers.length === 1 ? '' : 's'}</Badge>
                <Badge tone={ev.warnings.length ? 'warning' : 'neutral'}>{ev.warnings.length} warning{ev.warnings.length === 1 ? '' : 's'}</Badge>
              </div>
              {ev.blockers.slice(0, 3).map((b: any, i: number) => (
                <div key={i} className="small" style={{ color: 'var(--danger)' }}>
                  • {b.text}
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title="DPIA" compact actions={<Button size="sm" variant="ghost" to={p(`dpia/${rec.id}`)}>Open</Button>}>
          {ev?.dpia ? (
            <div className="row" style={{ gap: 10 }}>
              <ScoreBadge score={ev.dpia.score} />
              <span className="small">{{ not_required: 'Not required', recommended: 'Recommended', required: 'Required' }[ev.dpia.decision as string]}</span>
              {ev.dpia.stale && <Badge tone="warning">Out of date</Badge>}
            </div>
          ) : (
            <span className="small muted">Not assessed yet.</span>
          )}
        </Card>
        <Card title="Systems and vendors" compact actions={<Button size="sm" variant="ghost" onClick={() => go('systems')}>Edit</Button>}>
          <div className="row-wrap" style={{ gap: 6 }}>
            {(a.systemIds || []).map((id: string) => (
              <Tag key={id}>{systems.find((s: any) => s.id === id)?.data?.name || id}</Tag>
            ))}
            {(a.vendorIds || []).map((id: string) => (
              <Tag key={id} tone="info">
                {vendors.find((s: any) => s.id === id)?.data?.name || id}
              </Tag>
            ))}
            {!(a.systemIds || []).length && !(a.vendorIds || []).length && <span className="small muted">None linked</span>}
          </div>
        </Card>
      </div>
    </div>
  )
}

function PersonCell({ id }: { id: string | null | undefined }) {
  const { map } = usePeopleMap()
  const p = id ? map.get(id) : null
  if (!p) return <span className="muted">—</span>
  return (
    <span>
      {p.data.name}
      <span className="muted small"> · {p.data.title}</span>
    </span>
  )
}

function QuestionnaireTab({ rec }: { rec: any }) {
  const C = useCatalog()
  const R = useRoles()
  const a = rec.data
  const [desc, setDesc] = useState('')
  const [draft, setDraft] = useState<any>(null)
  const [apply, setApply] = useState<any>(null)
  const [role, setRole] = useState(a.recordType && a.recordType !== 'unknown' ? a.recordType : '')
  const questions = C.ropaQuestions || []
  return (
    <div className="stack">
      {(!a.roleConfirmed || a.recordType === 'unknown') && (
        <Callout tone="warning" title="The controller-or-processor role is not confirmed" action={R.team ? (
          <div className="row" style={{ gap: 6 }}>
            <Select value={role} onChange={setRole} options={[{ value: 'controller', label: 'Controller' }, { value: 'processor', label: 'Processor' }, { value: 'joint_controller', label: 'Joint controller' }]} placeholder="Choose…" />
            <Button size="sm" variant="primary" disabled={!role} onClick={async () => { await runAction('ropa', 'confirmRole', { activityId: rec.id, recordType: role }); toast('Role confirmed') }}>Confirm</Button>
          </div>
        ) : undefined}>
          Until the privacy team confirms it, the stricter controller rules apply and approval is blocked.
        </Callout>
      )}
      {R.team && (
        <Card title="Draft answers with AI" subtitle="Paste how the process works, in the owner's words. The AI fills what it can find and leaves the rest blank." icon={Sparkles} compact>
          <div className="stack-sm">
            <TextArea value={desc} onChange={setDesc} rows={3} placeholder="e.g. Users email us or chat in the app. Tickets go to HelpHub in Ireland and agents in Pune answer them. People sometimes mention symptoms. We keep tickets for 24 months." />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="ai" icon={Sparkles} disabled={desc.trim().length < 20} onClick={async () => setDraft(await runAction('ropa', 'draftAnswers', { activityId: rec.id, description: desc }))}>
                Draft answers
              </Button>
            </div>
            {draft && (
              <AiCard
                title={`Drafted ${Object.keys(draft.values || {}).length} answers`}
                confidence={0.66}
                reason="Only what your text says; anything else is left blank."
                acceptLabel="Apply to empty answers"
                onAccept={() => { setApply({ ...draft.values }); setDraft(null) }}
                onDismiss={() => setDraft(null)}
              >
                <div className="stack-sm small">
                  {Object.entries(draft.values || {}).map(([k, v]: any) => (
                    <div key={k}>
                      <strong>{questions.find((q: any) => q.key === k)?.text || k}</strong> — {Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}
                    </div>
                  ))}
                  {(draft.blank || []).length > 0 && (
                    <div className="muted">
                      Left blank (not in your text): {(draft.blank || []).map((k: string) => questions.find((q: any) => q.key === k)?.text?.replace(/\?$/, '') || k).join('; ')}.
                    </div>
                  )}
                </div>
              </AiCard>
            )}
          </div>
        </Card>
      )}
      <Questionnaire act={a} questions={questions} readOnly={!R.team} drafted={apply} onDraftApplied={() => setApply(null)} onSave={(values, unknown) => runAction('ropa', 'saveAnswers', { activityId: rec.id, values, unknown })} />
    </div>
  )
}

function SystemsTab({ rec }: { rec: any }) {
  const a = rec.data
  const C = useCatalog()
  const { items: systems } = useRecords('system')
  const { items: vendors } = useRecords('vendor')
  const { name } = usePeopleMap()
  const [sys, setSys] = useState<string[] | null>(null)
  const [ven, setVen] = useState<string[] | null>(null)
  const s = sys ?? a.systemIds ?? []
  const v = ven ?? a.vendorIds ?? []
  const dirty = sys !== null || ven !== null
  const cn = (c: string) => C.countries.find((x: any) => x.code === c)?.name || c
  return (
    <div className="stack">
      <Card title="Systems" subtitle="Where the data is stored or processed.">
        <MultiSelect value={s} onChange={setSys} options={systems.map((x: any) => ({ value: x.id, label: x.data.name }))} />
        <Table
          className="mt-16"
          rows={systems.filter((x: any) => s.includes(x.id))}
          empty="No systems linked."
          columns={[
            { key: 'name', label: 'System', render: (r: any) => <span className="strong">{r.data.name}</span> },
            { key: 'kind', label: 'Kind', render: (r: any) => String(r.data.kind || '').replace(/_/g, ' ') },
            { key: 'where', label: 'Where', render: (r: any) => r.data.region || cn(r.data.country) },
            { key: 'owner', label: 'Owner', render: (r: any) => name(r.data.ownerPersonId) || '—' },
            { key: 'source', label: 'Found by', render: (r: any) => <Badge tone={r.data.source === 'discovery' ? 'info' : 'neutral'} size="sm">{r.data.source || 'manual'}</Badge> },
          ]}
        />
      </Card>
      <Card title="Vendors" subtitle="Organisations that receive or process the data for this activity.">
        <MultiSelect value={v} onChange={setVen} options={vendors.map((x: any) => ({ value: x.id, label: x.data.name }))} />
        <Table
          className="mt-16"
          rows={vendors.filter((x: any) => v.includes(x.id))}
          empty="No vendors linked."
          columns={[
            { key: 'name', label: 'Vendor', render: (r: any) => <span className="strong">{r.data.name}</span> },
            { key: 'role', label: 'Role', render: (r: any) => String(r.data.role || '').replace(/_/g, ' ') },
            { key: 'country', label: 'Country', render: (r: any) => cn(r.data.country) },
            { key: 'dpa', label: 'DPA', render: (r: any) => <StatusPill status={r.data.dpaStatus} /> },
          ]}
        />
      </Card>
      {dirty && (
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="ghost" onClick={() => { setSys(null); setVen(null) }}>
            Undo
          </Button>
          <Button variant="primary" onClick={async () => { await runAction('ropa', 'saveLinks', { activityId: rec.id, systemIds: s, vendorIds: v }); setSys(null); setVen(null); toast('Systems and vendors saved') }}>
            Save
          </Button>
        </div>
      )}
    </div>
  )
}

function EvaluationTab({ rec, ev, go }: { rec: any; ev: any; go: (t: string) => void }) {
  const p = useOrgPath()
  const navigate = useNavigate()
  const R = useRoles()
  const [role, setRole] = useState('')
  if (!ev) return <LoadingBlock />
  const item = (b: any, tone: 'danger' | 'warning', i: number) => (
    <Callout
      key={i}
      tone={tone}
      action={
        b.fix === 'confirm_role' && R.team ? (
          <div className="row" style={{ gap: 6 }}>
            <Select value={role || (rec.data.recordType !== 'unknown' ? rec.data.recordType : '')} onChange={setRole} options={[{ value: 'controller', label: 'Controller' }, { value: 'processor', label: 'Processor' }, { value: 'joint_controller', label: 'Joint controller' }]} placeholder="Role…" />
            <Button size="sm" variant="primary" onClick={async () => { await runAction('ropa', 'confirmRole', { activityId: rec.id, recordType: role || rec.data.recordType }); toast('Role confirmed') }}>Confirm</Button>
          </div>
        ) : b.href ? (
          <Button size="sm" onClick={() => { const m = /[?&]tab=([a-z]+)/.exec(b.href); if (b.href.includes(`/ropa/${rec.id}`) && m) go(m[1]); else navigate(b.href) }}>
            Open
          </Button>
        ) : undefined
      }
    >
      {b.text}
    </Callout>
  )
  return (
    <div className="stack">
      <Card tone={ev.blockers.length ? 'danger' : 'success'} compact>
        <div className="row" style={{ gap: 10 }}>
          {ev.blockers.length ? <Lock size={18} /> : <CheckCircle2 size={18} />}
          <div>
            <div className="strong">{ev.blockers.length ? `Approval is blocked by ${ev.blockers.length} item${ev.blockers.length > 1 ? 's' : ''}` : 'Nothing blocks approval'}</div>
            <div className="small muted">The app refuses approval while the role is unconfirmed, required answers are missing, the DPIA decision is missing or out of date, a required TIA has no conclusion, AI-suggested risks are unreviewed, or an audit finding is open.</div>
          </div>
        </div>
      </Card>
      {ev.blockers.length > 0 && (
        <Card title="What blocks approval" compact>
          <div className="stack-sm">{ev.blockers.map((b: any, i: number) => item(b, 'danger', i))}</div>
        </Card>
      )}
      {ev.warnings.length > 0 && (
        <Card title="Warnings — they don't block approval" compact>
          <div className="stack-sm">{ev.warnings.map((b: any, i: number) => item(b, 'warning', i))}</div>
        </Card>
      )}
      <Grid cols={2}>
        <Card title="DPIA" compact actions={<Button size="sm" to={p(`dpia/${rec.id}`)}>Open DPIA</Button>}>
          {ev.dpia ? (
            <KeyValue cols={2} items={[{ label: 'Score', value: <ScoreBadge score={ev.dpia.score} /> }, { label: 'Decision', value: { not_required: 'Not required', recommended: 'Recommended', required: 'Required' }[ev.dpia.decision as string] }, { label: 'Process', value: `${ev.dpia.processDone} of 11 steps` }, { label: 'Next review', value: ev.dpia.nextReviewAt ? fmtDate(ev.dpia.nextReviewAt) : '—' }]} />
          ) : (
            <span className="small muted">Not assessed yet.</span>
          )}
        </Card>
        <Card title="Transfers" compact actions={<Button size="sm" onClick={() => go('flows')}>Data flows</Button>}>
          {ev.flows.length ? (
            <div className="stack-sm">
              {ev.flows.map((f: any) => (
                <div key={f.id} className="row-between small" style={{ gap: 8 }}>
                  <span>{f.countries}</span>
                  <span className="row" style={{ gap: 6 }}>
                    <Badge tone={{ allowed: 'success', allowed_with_safeguards: 'info', tia_required: 'warning', restricted: 'danger', prohibited: 'danger' }[f.outcome as string] || 'neutral'} size="sm">{OUTCOME_LABEL[f.outcome]}</Badge>
                    {f.tiaId && <a className="clickable" href={p(`flows/tia/${f.tiaId}`)}>TIA</a>}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className="small muted">No flows mapped yet.</span>
          )}
        </Card>
      </Grid>
    </div>
  )
}

function FindingsTab({ rec }: { rec: any }) {
  const R = useRoles()
  const { items } = useRecords('finding', { entityId: rec.id })
  const [f, setF] = useState({ title: '', text: '', severity: 'medium' })
  const [reply, setReply] = useState<Record<string, string>>({})
  const sorted = [...items].sort((a: any, b: any) => (a.data.status === 'closed' ? 1 : 0) - (b.data.status === 'closed' ? 1 : 0))
  return (
    <div className="stack">
      {(R.auditor || R.lead) && (
        <Card title="Raise a finding" subtitle="An open finding blocks approval until it is closed. The process owner can reply through their link." icon={Flag} compact>
          <div className="stack-sm">
            <div className="row-wrap" style={{ gap: 8 }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} placeholder="Short title" />
              </div>
              <Select value={f.severity} onChange={(v) => setF({ ...f, severity: v })} options={['low', 'medium', 'high']} allowEmpty={false} />
            </div>
            <TextArea value={f.text} onChange={(v) => setF({ ...f, text: v })} rows={3} placeholder="What did you find, and what evidence?" />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="primary" icon={Flag} disabled={f.text.trim().length < 10} onClick={async () => { await runAction('ropa', 'raiseFinding', { activityId: rec.id, ...f }); setF({ title: '', text: '', severity: 'medium' }); toast('Finding raised — approval is blocked until it is closed') }}>
                Raise finding
              </Button>
            </div>
          </div>
        </Card>
      )}
      {!sorted.length && (
        <Card>
          <EmptyState icon={Flag} title="No findings" text="The auditor raises findings here when the record does not match reality." />
        </Card>
      )}
      {sorted.map((x: any) => (
        <Card
          key={x.id}
          title={
            <span className="row-wrap" style={{ gap: 8 }}>
              {x.data.title || 'Audit finding'}
              <Badge tone={x.data.severity === 'high' ? 'danger' : x.data.severity === 'medium' ? 'warning' : 'info'} size="sm">
                {x.data.severity}
              </Badge>
              <StatusPill status={x.data.status} size="sm" />
            </span>
          }
          subtitle={`Raised by ${x.data.raisedBy || 'the auditor'} · ${fmtDate(x.createdAt)}`}
        >
          <div className="stack-sm">
            <div>{x.data.text}</div>
            {x.data.response && (
              <Callout tone="info" icon={MessageSquare} title={`Reply from ${x.data.respondedBy || 'the owner'}${x.data.respondedAt ? `, ${timeAgo(x.data.respondedAt)}` : ''}`}>
                {x.data.response}
              </Callout>
            )}
            {x.data.status === 'closed' && <div className="small muted">Closed by {x.data.closedBy} {x.data.closedAt ? timeAgo(x.data.closedAt) : ''}{x.data.closeNote ? ` — ${x.data.closeNote}` : ''}</div>}
            {x.data.status !== 'closed' && (
              <div className="stack-sm">
                <TextArea value={reply[x.id] || ''} onChange={(v) => setReply({ ...reply, [x.id]: v })} rows={2} placeholder={R.auditor ? 'Closing note (optional)' : 'Reply on behalf of the owner, or note what was fixed'} />
                <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                  {!R.auditor && (
                    <Button size="sm" disabled={(reply[x.id] || '').trim().length < 10} onClick={async () => { await runAction('ropa', 'respondFinding', { id: x.id, response: reply[x.id] }); setReply({ ...reply, [x.id]: '' }); toast('Reply saved') }}>
                      Reply
                    </Button>
                  )}
                  {(R.auditor || R.lead) && (
                    <Button size="sm" variant="primary" onClick={async () => { await runAction('ropa', 'closeFinding', { id: x.id, note: reply[x.id] || '' }); toast('Finding closed') }}>
                      Close finding
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </Card>
      ))}
    </div>
  )
}

function HistoryTab({ rec }: { rec: any }) {
  const { orgId } = useOrg()
  const { items: versions } = useRecords('ropa.version', { activityId: rec.id })
  const { items: flows } = useRecords('flow', { activityId: rec.id })
  const { items: findings } = useRecords('finding', { entityId: rec.id })
  const { items: risks } = useRecords('risk', { sourceId: rec.id })
  const { items: tias } = useRecords('flows.tia', { activityId: rec.id })
  const { items: dpias } = useRecords('dpia.assessment', { activityId: rec.id })
  const { data } = useApi<{ items: any[] }>(`/api/activity?orgId=${orgId}`)
  const [snap, setSnap] = useState<any>(null)
  const C = useCatalog()
  const related = new Set<string>([rec.id, ...[...flows, ...findings, ...risks, ...tias, ...dpias].map((x: any) => x.id)])
  const log = (data?.items || []).filter((x: any) => related.has(x.data.recId))
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 16 }}>
      <Card title="Versions" subtitle="Each workflow step keeps a snapshot of the record." padded={false}>
        <Table
          rows={versions}
          empty="No versions yet."
          onRowClick={setSnap}
          columns={[
            { key: 'version', label: 'Version', width: 80, render: (r: any) => <span className="mono">v{r.data.version}</span> },
            { key: 'kind', label: 'What happened', render: (r: any) => <div><div className="strong small">{KIND[r.data.kind]?.label || r.data.kind}</div><div className="tiny muted">{r.data.note}</div></div> },
            { key: 'by', label: 'By', width: 140, render: (r: any) => <span className="small">{r.data.by}</span> },
            { key: 'at', label: 'When', width: 110, render: (r: any) => <span className="small muted" title={fmtDateTime(r.createdAt)}>{timeAgo(r.createdAt)}</span>, sort: (r: any) => r.createdAt },
          ]}
        />
      </Card>
      <Card title="Activity log">
        <Timeline items={log.slice(0, 25).map((x: any) => ({ title: x.data.summary, actor: x.data.actor, time: x.createdAt, tone: x.data.action === 'sign' ? 'success' : undefined, icon: History }))} empty="Nothing logged yet." />
      </Card>
      <Modal open={!!snap} onClose={() => setSnap(null)} title={snap ? `Snapshot — v${snap.data.version}, ${KIND[snap.data.kind]?.label || snap.data.kind}` : ''} subtitle={snap ? `${snap.data.by}, ${fmtDateTime(snap.createdAt)}` : ''} width={680}>
        {snap && (
          <KeyValue
            items={[
              { label: 'Purpose', value: snap.data.snapshot?.purpose, full: true },
              { label: 'Kinds of data', value: labelList(C.dataCategories, snap.data.snapshot?.dataCategories), full: true },
              { label: 'People', value: labelList(C.subjectCategories, snap.data.snapshot?.subjectCategories), full: true },
              { label: 'Retention', value: snap.data.snapshot?.retentionPeriod, full: true },
              { label: 'Security', value: snap.data.snapshot?.securityMeasures, full: true },
              { label: 'Internal recipients', value: snap.data.snapshot?.answers?.internal_recipients, full: true },
            ]}
          />
        )}
      </Modal>
    </div>
  )
}

function SignatureTab({ rec }: { rec: any }) {
  const a = rec.data
  const sig = signatureState(a)
  const sum = useLiveAction('ropa', 'summary', { activityId: rec.id })
  const { name } = usePeopleMap()
  const now = sum.data?.fingerprintPreview
  const changes = sig === 'signed_then_edited' ? changedSince(a.signedSnapshot, a) : []
  return (
    <div className="stack">
      {sig === 'signed' && (
        <Callout tone="success" icon={ShieldCheck} title={`Signed by ${a.signedBy} on ${fmtDate(a.signedAt)}`}>
          The fingerprint stored at signing matches the record exactly. Any edit to the answers, systems or vendors would show here as “signed, then edited”.
        </Callout>
      )}
      {sig === 'signed_then_edited' && (
        <Callout tone="warning" icon={AlertTriangle} title="Signed, then edited">
          {a.signedBy} signed this record on {fmtDate(a.signedAt)}, but it has changed since: <strong>{changes.join(', ')}</strong>. The signature covers the old version — send it for signing again.
        </Callout>
      )}
      {!sig && (
        <Callout tone="info" icon={FileSignature} title={a.status === 'approved' ? `Approved — waiting for ${name(a.signingAuthorityPersonId) || 'the signing authority'}` : 'Not signed yet'}>
          {a.status === 'approved' ? 'Use “Send to signing authority” above. They get a private link with a summary of the record and a signing box.' : `A record is signed after it is approved. Current stage: ${STATUS_LABEL[a.status] || a.status}.`}
        </Callout>
      )}
      <Card title="Fingerprint" subtitle="A SHA-256 hash of the exact record content: answers, systems and vendors.">
        <KeyValue
          cols={1}
          items={[
            { label: 'At signing', value: a.signedHash ? <span className="mono small">{a.signedHash}</span> : '—' },
            { label: 'Now', value: now ? <span className="mono small" style={{ color: a.signedHash && a.signedHash !== now ? 'var(--warning)' : undefined }}>{now}</span> : '…' },
            { label: 'Statement', value: a.signStatement ? `“${a.signStatement}”` : '—' },
            { label: 'Signing authority', value: name(a.signingAuthorityPersonId) },
            { label: 'Version', value: `v${a.version || 1}` },
          ]}
        />
      </Card>
      {a.previousSignature?.signedAt && (
        <Card title="Earlier signature" compact>
          <div className="small">
            Signed by {a.previousSignature.signedBy} on {fmtDate(a.previousSignature.signedAt)} · <span className="mono">{String(a.previousSignature.signedHash || '').slice(0, 16)}…</span>
          </div>
        </Card>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ page
export function ActivityPage() {
  const { activityId } = useParams()
  const p = useOrgPath()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'overview'
  const go = (t: string) => setParams((s) => { const n = new URLSearchParams(s); n.set('tab', t); return n }, { replace: true })
  const { rec, loading } = useRecord('activity', activityId)
  const ev = useLiveAction<any>('ropa', 'evaluate', { activityId }, { skip: !activityId })
  const { items: findings } = useRecords('finding', { entityId: activityId })
  const { name: depName } = useDepartmentsMap()
  const { name } = usePeopleMap()
  const current = useMemo(() => {
    const s = rec?.data?.status
    if (s === 'needs_update') return 2
    return Math.max(0, WORKFLOW_STEPS.findIndex((x) => x.key === s))
  }, [rec?.data?.status])
  if (loading && !rec) return <LoadingBlock />
  if (!rec) return <Page title="Activity not found" back={p('ropa')} />
  const a = rec.data
  const openFindings = findings.filter((f: any) => f.data.status !== 'closed').length
  return (
    <Page
      title={`${a.ref || ''} ${a.name}`}
      badge={<ActivityStatus act={a} />}
      subtitle={`${depName(a.departmentId) || 'No department'} · process owner ${name(a.processOwnerPersonId) || 'not assigned'} · ${String(a.recordType || 'controller').replace(/_/g, ' ')}`}
      back={{ to: p('ropa'), label: 'Register' }}
      actions={
        <Button icon={Download} onClick={async () => { const r = await runAction('ropa', 'exportCsv', { activityId: rec.id }); downloadCsv(r.filename, r.csv); toast(`Downloaded ${r.filename}`) }}>
          CSV
        </Button>
      }
    >
      <Card compact>
        <Stepper steps={WORKFLOW_STEPS} current={a.status === 'signed' ? WORKFLOW_STEPS.length : current} />
        {a.status === 'needs_update' && <div className="small mt-8" style={{ color: 'var(--warning)' }}>Needs update — sent back to the owner, who fixes and resubmits.</div>}
      </Card>
      <NextStep rec={rec} ev={ev.data} />
      <div className="mt-16">
        <Tabs
          value={tab}
          onChange={go}
          tabs={[
            { key: 'overview', label: 'Overview' },
            { key: 'questionnaire', label: 'Questionnaire', badge: ev.data?.progress ? <span className="tab-count">{ev.data.progress.answered}/{ev.data.progress.total}</span> : undefined },
            { key: 'systems', label: 'Systems & vendors' },
            { key: 'flows', label: 'Data flows', count: ev.data?.flows?.length },
            { key: 'evaluation', label: 'Evaluation', badge: ev.data?.blockers?.length ? <Badge tone="danger" size="sm">{ev.data.blockers.length}</Badge> : undefined },
            { key: 'findings', label: 'Findings', badge: openFindings ? <Badge tone="warning" size="sm">{openFindings}</Badge> : undefined },
            { key: 'history', label: 'History' },
            { key: 'signature', label: 'Signature' },
          ]}
        />
      </div>
      <div className="mt-16">
        {tab === 'overview' && <OverviewTab rec={rec} ev={ev.data} go={go} />}
        {tab === 'questionnaire' && <QuestionnaireTab rec={rec} />}
        {tab === 'systems' && <SystemsTab rec={rec} />}
        {tab === 'flows' && <ActivityFlows activityId={rec.id} />}
        {tab === 'evaluation' && <EvaluationTab rec={rec} ev={ev.data} go={go} />}
        {tab === 'findings' && <FindingsTab rec={rec} />}
        {tab === 'history' && <HistoryTab rec={rec} />}
        {tab === 'signature' && <SignatureTab rec={rec} />}
      </div>
    </Page>
  )
}

