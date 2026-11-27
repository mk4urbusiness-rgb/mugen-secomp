// Link pages for people without an account: head of department, process owner, signing authority.
import { CheckCircle2, FileSignature, Inbox, MessageSquare, Send, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { linkApi, useCatalog } from '../../api'
import type { LinkInfo } from '../../shell/types'
import { Badge, Button, Callout, Card, CopyButton, DateInput, EmptyState, Field, fmtDate, FormRow, KeyValue, LoadingBlock, Modal, ProgressBar, Select, StatusPill, Table, TextArea, TextInput, timeAgo, toast } from '../../ui'
import { OUTCOME_LABEL, OUTCOME_TONE } from '../flows/engine'
import { ActivityStatus, basisLabel, Questionnaire, ScoreBadge, useLiveAction } from './common'
import { progressOf, STATUS_LABEL } from './logic'

const firstName = (n: string) => String(n || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0] || 'there'

// ------------------------------------------------------------------ signing box (signer link and HOD link)
function SignBox({ token, activityId, onDone }: { token: string; activityId?: string; onDone?: () => void }) {
  const L = linkApi(token)
  const [s, setS] = useState('')
  return (
    <div className="stack-sm">
      <Field label="Your statement" required hint={`${s.trim().length} characters — at least 20. For example: “I confirm this record is complete and accurate.”`}>
        <TextArea value={s} onChange={setS} rows={3} placeholder="I confirm this record is complete and accurate." />
      </Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button
          variant="primary"
          icon={FileSignature}
          disabled={s.trim().length < 20}
          onClick={async () => {
            await L.action('ropa', 'sign', { statement: s, activityId })
            toast('Signed — thank you. A fingerprint of the record is stored.')
            onDone?.()
          }}
        >
          Sign
        </Button>
      </div>
    </div>
  )
}

function Summary({ sum }: { sum: any }) {
  const C = useCatalog()
  const a = sum.activity.data
  const lab = (list: any[], keys: string[]) => (keys || []).map((k) => list.find((x: any) => x.key === k)?.label || k).join(', ')
  return (
    <div className="stack">
      <KeyValue
        items={[
          { label: 'Purpose', value: a.purpose, full: true },
          { label: 'What happens', value: a.description, full: true },
          { label: 'Department', value: sum.department },
          { label: 'Process owner', value: sum.owner },
          { label: 'People concerned', value: lab(C.subjectCategories, a.subjectCategories), full: true },
          { label: 'Kinds of data', value: lab(C.dataCategories, a.dataCategories), full: true },
          { label: 'Lawful basis (GDPR)', value: basisLabel(C, a.lawfulBasisGdpr) },
          { label: 'Lawful basis (DPDP)', value: basisLabel(C, a.lawfulBasisDpdp) },
          { label: 'Retention', value: a.retentionPeriod, full: true },
          { label: 'Security', value: a.securityMeasures, full: true },
          { label: 'Systems', value: sum.systems.map((s: any) => `${s.name} (${s.where})`).join('; '), full: true },
          { label: 'Vendors', value: sum.vendors.map((v: any) => `${v.name} (${String(v.role || '').replace(/_/g, ' ')}, ${v.country})`).join('; '), full: true },
        ]}
      />
      <div className="stack-sm">
        <div className="strong small">Where the data goes</div>
        {sum.flows.length ? (
          sum.flows.map((f: any) => (
            <div key={f.id} className="row-between small" style={{ gap: 8 }}>
              <span>
                {f.title} <span className="muted">({f.countries})</span>
              </span>
              <Badge tone={OUTCOME_TONE[f.outcome]} size="sm">
                {OUTCOME_LABEL[f.outcome]}
              </Badge>
            </div>
          ))
        ) : (
          <span className="small muted">No flows recorded.</span>
        )}
      </div>
      <div className="row-wrap" style={{ gap: 8 }}>
        <span className="small strong">DPIA:</span>
        {sum.dpia ? (
          <>
            <ScoreBadge score={sum.dpia.score} />
            <span className="small">{{ not_required: 'not required', recommended: 'recommended', required: 'required' }[sum.dpia.decision as string]}</span>
          </>
        ) : (
          <span className="small muted">not assessed</span>
        )}
      </div>
      {a.approvedBy && (
        <Callout tone="success" title={`Approved by ${a.approvedBy}${a.approvedAt ? `, ${fmtDate(a.approvedAt)}` : ''}`}>
          {a.approvalComment || 'Approved by the privacy team.'}
        </Callout>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ signer
export function SignerPage({ link }: { link: LinkInfo }) {
  const sum = useLiveAction<any>('ropa', 'summary', {}, { link: link.token })
  if (!sum.data) return <LoadingBlock text="Loading the record…" />
  const a = sum.data.activity.data
  if (a.status === 'signed')
    return (
      <Card>
        <EmptyState icon={CheckCircle2} title={`${a.ref} ${a.name} is signed`} text={`Signed by ${a.signedBy} on ${fmtDate(a.signedAt)}. Fingerprint ${String(a.signedHash || '').slice(0, 16)}… — thank you, there is nothing else to do.`} />
      </Card>
    )
  return (
    <div className="stack">
      <Card title={`Please sign: ${a.ref} ${a.name}`} subtitle={`Hi ${firstName(link.name)} — as the signing authority, you vouch that this record describes how the process really works. Read the summary, then sign below.`}>
        <Summary sum={sum.data} />
      </Card>
      {a.status !== 'approved' ? (
        <Callout tone="warning" title="This record is not ready to sign">
          Its current stage is “{STATUS_LABEL[a.status] || a.status}”. The privacy team will send it again once it is approved.
        </Callout>
      ) : (
        <Card title="Sign" subtitle="We store your statement and a fingerprint of the exact record. If anyone edits it later, it shows as “signed, then edited”." icon={FileSignature}>
          <SignBox token={link.token} onDone={sum.reload} />
        </Card>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ process owner
export function ProcessOwnerPage({ link }: { link: LinkInfo }) {
  const L = linkApi(link.token)
  const C = useCatalog()
  const { rec } = L.useRecord('activity', link.subjectId)
  const { items: findings } = L.useRecords('finding', { entityId: link.subjectId })
  const [reply, setReply] = useState<Record<string, string>>({})
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    L.action('ropa', 'ownerOpened').catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!rec) return <LoadingBlock text="Loading your record…" />
  const a = rec.data
  const questions = C.ropaQuestions || []
  const editable = ['draft', 'assigned', 'in_progress', 'needs_update'].includes(a.status)
  const openFindings = findings.filter((f: any) => f.data.status === 'open')
  const prog = progressOf(a, questions)
  return (
    <div className="stack">
      <Card
        title={`${a.ref} ${a.name}`}
        subtitle={`Hi ${firstName(link.name)} — you know how this process works day to day. Answer what you can; “I don’t know” is fine, the privacy team will follow up. You only see this one record.`}
        actions={<ActivityStatus act={a} />}
      >
        <div className="row-wrap" style={{ gap: 16 }}>
          <div style={{ flex: '1 1 260px' }}>
            <ProgressBar value={prog.answered} max={prog.total} label={<strong>{prog.answered} of {prog.total} answered</strong>} />
          </div>
          {a.ownerDueAt && editable && <Badge tone={new Date(a.ownerDueAt).getTime() < Date.now() ? 'danger' : 'info'}>Due {fmtDate(a.ownerDueAt)}</Badge>}
        </div>
      </Card>
      {a.status === 'needs_update' && a.sendBack && (
        <Callout tone="warning" title={`${a.sendBack.by} sent this back ${timeAgo(a.sendBack.at)}:`}>
          {a.sendBack.note}
        </Callout>
      )}
      {!editable && (
        <Callout tone="success" icon={CheckCircle2} title="Submitted — thank you">
          The privacy team is reviewing it (stage: {STATUS_LABEL[a.status] || a.status}). If anything needs changing they will send it back with a note, and you will see it here.
        </Callout>
      )}
      {openFindings.map((f: any) => (
        <Card key={f.id} title={`The auditor asks: ${f.data.title || 'audit finding'}`} subtitle={`Raised by ${f.data.raisedBy} · ${fmtDate(f.createdAt)}`} tone="warning" icon={MessageSquare}>
          <div className="stack-sm">
            <div>{f.data.text}</div>
            <TextArea value={reply[f.id] || ''} onChange={(v) => setReply({ ...reply, [f.id]: v })} rows={3} placeholder="Explain what happened and what you changed." />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="primary" icon={Send} disabled={(reply[f.id] || '').trim().length < 10} onClick={async () => { await L.action('ropa', 'respondFinding', { id: f.id, response: reply[f.id] }); toast('Reply sent to the auditor') }}>
                Send reply
              </Button>
            </div>
          </div>
        </Card>
      ))}
      {findings
        .filter((f: any) => f.data.status === 'responded')
        .map((f: any) => (
          <Callout key={f.id} tone="info" title={`You replied to “${f.data.title || 'audit finding'}”`}>
            {f.data.response} — waiting for the auditor to close it.
          </Callout>
        ))}
      <Questionnaire
        act={a}
        questions={questions}
        readOnly={!editable}
        onSave={(values, unknown) => L.action('ropa', 'saveAnswers', { values, unknown })}
        footer={({ dirty, complete, save }) => (
          <>
            <Button disabled={!dirty} onClick={async () => { await save(); toast('Saved — you can come back to this link any time') }}>
              Save for later
            </Button>
            <Button
              variant="primary"
              icon={Send}
              disabled={!complete}
              title={complete ? undefined : 'Answer every required question first (or tick “I don’t know”)'}
              onClick={async () => {
                if (dirty) await save()
                await L.action('ropa', 'submit')
                toast('Submitted — thank you!')
              }}
            >
              Submit
            </Button>
          </>
        )}
      />
    </div>
  )
}

// ------------------------------------------------------------------ head of department
function AllocateModal({ token, act, people, onClose }: { token: string; act: any; people: any[]; onClose: () => void }) {
  const L = linkApi(token)
  const [pid, setPid] = useState(act.owner?.id || '')
  const [name, setName] = useState(act.owner?.name || '')
  const [email, setEmail] = useState(act.owner?.email || '')
  const [due, setDue] = useState(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10))
  const [url, setUrl] = useState<string | null>(null)
  const choose = (id: string) => {
    setPid(id)
    const p = people.find((x) => x.id === id)
    if (p) {
      setName(p.name)
      setEmail(p.email)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Give ${act.ref} ${act.name} to a process owner`}
      subtitle="Choose the person who runs this process day to day. They get their own private link that opens only this record."
      icon={UserPlus}
      footer={
        url ? (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" icon={Send} disabled={!name.trim() || !email.includes('@') || !due} onClick={async () => { const r = await L.action('ropa', 'allocate', { activityId: act.id, name, email, dueAt: due }); setUrl(r.url); toast(`Link created for ${name}`) }}>
              Create their link
            </Button>
          </>
        )
      }
    >
      {url ? (
        <div className="stack-sm">
          <Callout tone="success" title={`Done — ${name} has a private link`}>
            We emailed it to {email}. You can also copy it and send it yourself.
          </Callout>
          <div className="row" style={{ gap: 8 }}>
            <TextInput value={window.location.origin + url} onChange={() => {}} />
            <CopyButton text={url} />
          </div>
        </div>
      ) : (
        <div className="stack">
          {people.length > 0 && (
            <Field label="Someone in your department">
              <Select value={pid} onChange={choose} options={people.map((p) => ({ value: p.id, label: `${p.name}${p.title ? ' — ' + p.title : ''}` }))} placeholder="Choose, or type a new person below" />
            </Field>
          )}
          <FormRow cols={2}>
            <Field label="Name" required>
              <TextInput value={name} onChange={(v) => { setName(v); setPid('') }} />
            </Field>
            <Field label="Email" required>
              <TextInput value={email} onChange={(v) => { setEmail(v); setPid('') }} type="email" />
            </Field>
          </FormRow>
          <Field label="Due date" required>
            <DateInput value={due} onChange={setDue} />
          </Field>
        </div>
      )}
    </Modal>
  )
}

export function HodPage({ link }: { link: LinkInfo }) {
  const view = useLiveAction<any>('ropa', 'hodView', {}, { link: link.token })
  const [alloc, setAlloc] = useState<any>(null)
  const [signing, setSigning] = useState<string | null>(null)
  if (!view.data) return <LoadingBlock text="Loading your department…" />
  const d = view.data
  const toSign = d.activities.filter((a: any) => a.canSign)
  return (
    <div className="stack">
      <Card title={`${d.department?.name || 'Your department'}: records of processing`} subtitle={`Hi ${firstName(link.name)} — you are responsible for these records. Give each one to the person who runs the process; they answer the questions through their own private link.`}>
        <div className="row-wrap" style={{ gap: 8 }}>
          <Badge tone="info">{d.activities.length} records</Badge>
          <Badge tone={d.activities.some((a: any) => !a.owner) ? 'warning' : 'success'}>{d.activities.filter((a: any) => a.owner).length} with a process owner</Badge>
          {toSign.length > 0 && <Badge tone="ai">{toSign.length} waiting for your signature</Badge>}
        </div>
      </Card>
      <Card padded={false}>
        <Table
          rows={d.activities}
          empty={<EmptyState icon={Inbox} title="No records in your department yet" />}
          columns={[
            { key: 'ref', label: 'Ref', width: 70, render: (r: any) => <span className="mono small strong">{r.ref}</span> },
            { key: 'name', label: 'Record', render: (r: any) => <div><div className="strong">{r.name}</div><div className="small muted truncate" style={{ maxWidth: 260 }}>{r.purpose}</div></div> },
            { key: 'status', label: 'Stage', width: 140, render: (r: any) => (r.signature === 'signed_then_edited' ? <StatusPill status="needs_update" label="Signed, then edited" /> : <StatusPill status={r.status} label={STATUS_LABEL[r.status]} />) },
            { key: 'owner', label: 'Process owner', render: (r: any) => (r.owner ? <div><div className="small">{r.owner.name}</div><div className="tiny muted">{r.owner.email}{r.dueAt ? ` · due ${fmtDate(r.dueAt)}` : ''}</div></div> : <span className="muted small">Not given to anyone yet</span>) },
            { key: 'progress', label: 'Answers', width: 90, render: (r: any) => <ProgressBar value={r.progress.answered} max={r.progress.total} size="sm" showValue={false} label={<span className="tiny">{r.progress.answered}/{r.progress.total}</span>} /> },
            {
              key: 'act',
              label: '',
              width: 190,
              render: (r: any) => (
                <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                  {r.linkUrl && <CopyButton text={r.linkUrl} label="Link" />}
                  {['draft', 'assigned', 'in_progress', 'needs_update'].includes(r.status) && (
                    <Button size="sm" variant={r.owner ? 'secondary' : 'primary'} icon={UserPlus} onClick={() => setAlloc(r)}>
                      {r.owner ? 'Reassign' : 'Allocate'}
                    </Button>
                  )}
                  {r.canSign && (
                    <Button size="sm" variant="primary" icon={FileSignature} onClick={() => setSigning(r.id)}>
                      Sign
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
      {signing && <HodSign token={link.token} activityId={signing} onClose={() => setSigning(null)} />}
      {alloc && <AllocateModal token={link.token} act={alloc} people={d.people} onClose={() => setAlloc(null)} />}
    </div>
  )
}

function HodSign({ token, activityId, onClose }: { token: string; activityId: string; onClose: () => void }) {
  const sum = useLiveAction<any>('ropa', 'summary', { activityId }, { link: token })
  return (
    <Modal open onClose={onClose} width={720} title="Sign this record" subtitle="You are the signing authority for this record. Read the summary, then sign." icon={FileSignature}>
      {!sum.data ? (
        <LoadingBlock />
      ) : (
        <div className="stack">
          <div className="strong">
            {sum.data.activity.data.ref} {sum.data.activity.data.name}
          </div>
          <Summary sum={sum.data} />
          <SignBox token={token} activityId={activityId} onDone={onClose} />
        </div>
      )}
    </Modal>
  )
}
