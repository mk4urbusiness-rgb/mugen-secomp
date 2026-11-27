// One policy: markdown editor + live preview, versions with diff, evidence check, approve and publish.
import { ArrowLeftRight, BadgeCheck, CheckCircle2, FileText, History, RotateCcw, Save, Send, ShieldAlert, Sparkles, Upload } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { records, useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, DateInput, EmptyState, Field, fmtDate, fmtDateTime, Grid, KeyValue, LoadingBlock, Markdown, Page, PersonSelect, Select, Stepper, StatusPill, Table, Tabs, TextArea, timeAgo, toast } from '../../ui'
import { ReviewDue } from './Library'
import { countFlags, DiffView, EXTRA_TEMPLATES, KIND_TONE, POLICY_STATUS } from './shared'

const STEPS = [
  { key: 'draft', label: 'Draft' },
  { key: 'in_review', label: 'In review' },
  { key: 'approved', label: 'Approved' },
  { key: 'published', label: 'Published' },
]

function TemplatePreview({ tkey }: { tkey: string }) {
  const catalog = useCatalog()
  const t = [...(catalog.policyTemplates || []), ...EXTRA_TEMPLATES].find((x: any) => x.key === tkey)
  const draftOne = useAction('policies', 'draftOne')
  const nav = useNavigate()
  const p = useOrgPath()
  if (!catalog.version) return <LoadingBlock />
  if (!t) return <Page title="Template not found" back={p('policies')}><EmptyState title="This template is not in the library" /></Page>
  return (
    <Page
      title={t.title}
      back={{ to: p('policies'), label: 'Policy library' }}
      badge={<StatusPill status="not_started" label="Not started" />}
      subtitle={t.summary}
      actions={
        <Button
          variant="ai"
          icon={Sparkles}
          onClick={async () => {
            const r = await draftOne({ key: t.key })
            toast(`Drafted ${t.title}${r.flags ? ` — ${r.flags} item${r.flags === 1 ? '' : 's'} need your input` : ''}`, 'ai')
            nav(p(`policies/${r.id}`), { replace: true })
          }}
        >
          Draft this policy with AI
        </Button>
      }
    >
      <Callout tone="ai" title="This is the template">
        Words in <code>{'{{double braces}}'}</code> are filled from your register when you draft it. Anything not in the register is left flagged for you.
      </Callout>
      <Card className="mt-16" title="Template text" icon={FileText}>
        <Markdown text={t.body} />
      </Card>
    </Page>
  )
}

export function PolicyPage() {
  const { id = '' } = useParams()
  if (id.startsWith('tpl:')) return <TemplatePreview tkey={id.slice(4)} />
  return <PolicyEditor key={id} id={id} />
}

function PolicyEditor({ id }: { id: string }) {
  const p = useOrgPath()
  const { rec: pol, loading } = useRecord('policies.policy', id)
  const { items: versions } = useRecords('policies.version', { policyId: id })
  const sorted = useMemo(() => [...versions].sort((a, b) => b.data.version - a.data.version), [versions])
  const latest = sorted[0]
  const [text, setText] = useState('')
  const [base, setBase] = useState<string | null>(null)
  const [tab, setTab] = useState('edit')
  const save = useAction('policies', 'save')
  const submit = useAction('policies', 'submit')
  const approve = useAction('policies', 'approve')
  const publish = useAction('policies', 'publish')
  const backToDraft = useAction('policies', 'backToDraft')
  const newVersion = useAction('policies', 'newVersion')
  const redraft = useAction('policies', 'redraft')
  const checkEvidence = useAction('policies', 'checkEvidence')

  // load the latest version into the editor (unless the user has unsaved edits)
  const key = latest ? `${latest.id}:${latest.updatedAt}` : null
  useEffect(() => {
    if (!latest) return
    if (base === null || text === base) {
      setText(latest.data.bodyMd)
      setBase(latest.data.bodyMd)
    }
  }, [key])

  if (loading && !pol) return <LoadingBlock />
  if (!pol) return <Page title="Policy not found" back={p('policies')}><EmptyState title="This policy does not exist" /></Page>

  const d = pol.data
  const dirty = base !== null && text !== base
  const flags = countFlags(text)
  const locked = d.status === 'published' || d.status === 'approved'

  const doSave = async () => {
    const r = await save({ id, bodyMd: text })
    setBase(text)
    toast(r.changed ? `Saved as version ${r.version}` : 'No changes to save', 'success')
  }

  const actions = (
    <>
      {d.status === 'draft' && (
        <>
          <Button icon={Save} onClick={doSave} disabled={!dirty}>
            Save
          </Button>
          <Button
            icon={Send}
            onClick={async () => {
              if (dirty) await save({ id, bodyMd: text })
              await submit({ id })
              toast('Sent for approval — a task is waiting for the approver', 'success')
            }}
          >
            Send for review
          </Button>
        </>
      )}
      {(d.status === 'draft' || d.status === 'in_review') && (
        <Button
          variant="primary"
          icon={BadgeCheck}
          disabled={flags > 0}
          title={flags ? 'Fill the items marked ⚠ first' : undefined}
          onClick={async () => {
            if (dirty) {
              await save({ id, bodyMd: text })
              setBase(text)
            }
            await approve({ id })
            toast(`Approved ${d.title}`, 'success')
          }}
        >
          Approve
        </Button>
      )}
      {d.status === 'in_review' && (
        <Button variant="ghost" icon={RotateCcw} onClick={async () => { await backToDraft({ id }); toast('Moved back to draft') }}>
          Back to draft
        </Button>
      )}
      {d.status === 'approved' && (
        <ConfirmButton
          variant="primary"
          icon={Upload}
          title={`Publish ${d.title}?`}
          confirm={<>Version {d.currentVersion} becomes the live policy. It is saved as a document with a fingerprint (hash), and staff are asked to read and accept it in the employee portal. The next annual review is set for 12 months from today.</>}
          confirmLabel="Publish"
          confirmVariant="primary"
          onConfirm={async () => {
            await publish({ id })
            toast(`${d.title} is published`, 'success')
          }}
        >
          Publish
        </ConfirmButton>
      )}
      {d.status === 'published' && (
        <Button
          icon={FileText}
          onClick={async () => {
            await newVersion({ id, reason: 'annual review' })
            toast(`Started version ${d.currentVersion + 1}`, 'success')
          }}
        >
          Start a new version
        </Button>
      )}
    </>
  )

  const prev = sorted[1]
  return (
    <Page
      title={d.title}
      back={{ to: p('policies'), label: 'Policy library' }}
      badge={<StatusPill status={d.status} label={POLICY_STATUS[d.status]} />}
      subtitle={
        <span className="row-wrap">
          <Badge tone={KIND_TONE[d.kind] || 'neutral'} size="sm">
            {d.kind}
          </Badge>
          <span>Version {d.currentVersion}</span>
          {d.publishedVersion && <span>· version {d.publishedVersion} is live since {fmtDate(d.publishedAt)}</span>}
          {d.approvedBy && d.status !== 'draft' && <span>· approved by {d.approvedBy}</span>}
          <ReviewDue at={d.reviewDueAt} status={d.status} prefix="Next review" />
        </span>
      }
      actions={actions}
    >
      <Card compact>
        <Stepper steps={STEPS} current={d.status} />
      </Card>

      {flags > 0 && (
        <Callout tone="warning" title={`${flags} item${flags === 1 ? '' : 's'} need${flags === 1 ? 's' : ''} your input`} className="mt-16">
          The AI could not find these facts in your register, so it left them marked <strong>⚠ Needs your input</strong> instead of guessing. Replace each marker with the real answer (or delete the line), then approve.
          <ul style={{ margin: '6px 0 0 18px' }}>
            {text
              .split('\n')
              .filter((l) => l.includes('⚠ Needs your input'))
              .map((l, i) => (
                <li key={i} className="small">
                  {l.replace(/[*`]/g, '').replace(/^\s*-\s*/, '').replace(/\{\{[^}]+\}\}/g, '').trim()}
                </li>
              ))}
          </ul>
        </Callout>
      )}
      {d.status === 'in_review' && <Callout tone="ai" className="mt-16" title="Waiting for approval">Sent by {d.submittedBy} {timeAgo(d.submittedAt)}. The approver has a task for it.</Callout>}

      <Tabs
        className="mt-16"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'edit', label: locked ? 'Text' : 'Edit', icon: FileText },
          { key: 'versions', label: 'Versions', icon: History, count: sorted.length },
          { key: 'check', label: 'Check against evidence', icon: ShieldAlert, count: d.checks?.items?.length },
          { key: 'details', label: 'Details', icon: CheckCircle2 },
        ]}
      />

      {tab === 'edit' && locked && (
        <Card title={`Version ${latest?.data.version ?? d.currentVersion}`} subtitle="The text staff read and accept. Start a new version to change it." actions={<span className="tiny muted">{latest?.data.approvedBy ? `Approved by ${latest.data.approvedBy}` : ''}</span>}>
          <Markdown text={text} />
        </Card>
      )}

      {tab === 'edit' && !locked && (
        <Grid cols={2} gap={16}>
          <Card title={locked ? 'Markdown source' : 'Editor'} subtitle={locked ? 'Start a new version to change the text.' : 'Markdown — headings with #, lists with -'} actions={dirty ? <Badge tone="warning" size="sm">Unsaved</Badge> : latest ? <span className="tiny muted">v{latest.data.version} · {latest.data.origin === 'ai' ? 'AI draft' : latest.data.createdBy}</span> : null}>
            <TextArea value={text} onChange={setText} rows={30} mono disabled={locked} />
          </Card>
          <Card title="Preview" subtitle="How staff will read it">
            <div style={{ maxHeight: 640, overflow: 'auto' }}>
              <Markdown text={text} />
            </div>
          </Card>
        </Grid>
      )}

      {tab === 'versions' && <Versions versions={sorted} prev={prev} />}

      {tab === 'check' && (
        <Card
          title="Does the policy match what really happens?"
          subtitle="The AI compares the promises in this policy with your register: vendors, transfers, retention, DPIAs and open risks."
          icon={ShieldAlert}
          actions={
            <Button variant="ai" icon={Sparkles} onClick={async () => { const r = await checkEvidence({ id }); toast(r.items.length ? `${r.items.length} promise${r.items.length === 1 ? '' : 's'} not backed by evidence yet` : 'No contradictions found', r.items.length ? 'warning' : 'success') }}>
              {d.checks ? 'Check again' : 'Run the check'}
            </Button>
          }
        >
          {!d.checks ? (
            <EmptyState compact icon={ShieldAlert} title="Not checked yet" text="Run the check to find promises your evidence does not support yet." />
          ) : !d.checks.items.length ? (
            <Callout tone="success" title="No contradictions found">Checked version {d.checks.version} {timeAgo(d.checks.at)}.</Callout>
          ) : (
            <div className="stack">
              <div className="small muted">Checked version {d.checks.version} {timeAgo(d.checks.at)}.</div>
              {d.checks.items.map((it: any, i: number) => (
                <Callout key={i} tone={it.severity === 'high' ? 'danger' : it.severity === 'medium' ? 'warning' : 'info'} title={<>The policy says: “{it.promise}”</>} action={<Button size="sm" to={it.href}>Open</Button>}>
                  {it.evidence}
                </Callout>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'details' && <Details pol={pol} redraft={redraft} />}
    </Page>
  )
}

function Versions({ versions, prev }: { versions: any[]; prev?: any }) {
  const [a, setA] = useState<string>('')
  const [b, setB] = useState<string>('')
  const latest = versions[0]
  const from = versions.find((v) => v.id === a) || prev || latest
  const to = versions.find((v) => v.id === b) || latest
  const opts = versions.map((v) => ({ value: v.id, label: `Version ${v.data.version} — ${v.data.origin === 'ai' ? 'AI draft' : v.data.createdBy}` }))
  return (
    <div className="stack-lg">
      <Card padded={false} title="Version history" icon={History}>
        <Table
          rows={versions}
          dense
          columns={[
            { key: 'version', label: 'Version', width: 80, render: (v) => <strong>v{v.data.version}</strong> },
            { key: 'origin', label: 'Written by', width: 150, render: (v) => (v.data.origin === 'ai' ? <Badge tone="ai" size="sm" icon={Sparkles}>AI draft</Badge> : v.data.createdBy) },
            { key: 'changesSummary', label: 'What changed' },
            { key: 'approvedBy', label: 'Approved', width: 170, render: (v) => (v.data.approvedBy ? <span className="small">{v.data.approvedBy} · {fmtDate(v.data.approvedAt)}</span> : <span className="muted">—</span>) },
            { key: 'documentId', label: 'Published', width: 120, render: (v) => (v.data.publishedAt ? <StatusPill status="published" label={fmtDate(v.data.publishedAt)} size="sm" /> : <span className="muted">—</span>) },
            { key: 'createdAt', label: 'Saved', width: 150, render: (v) => <span className="small muted" title={fmtDateTime(v.createdAt)}>{timeAgo(v.updatedAt)}</span> },
          ]}
        />
      </Card>
      <Card title="Compare versions" icon={ArrowLeftRight}>
        {versions.length < 2 ? (
          <div className="muted small">There is only one version so far. Save an edit to compare.</div>
        ) : (
          <div className="stack">
            <Grid cols={2} gap={12}>
              <Field label="From">
                <Select value={from?.id} onChange={setA} options={opts} allowEmpty={false} />
              </Field>
              <Field label="To">
                <Select value={to?.id} onChange={setB} options={opts} allowEmpty={false} />
              </Field>
            </Grid>
            <DiffView from={from?.data.bodyMd || ''} to={to?.data.bodyMd || ''} fromLabel={`v${from?.data.version}`} toLabel={`v${to?.data.version}`} />
          </div>
        )}
      </Card>
    </div>
  )
}

function Details({ pol, redraft }: { pol: any; redraft: (b: any) => Promise<any> }) {
  const d = pol.data
  const p = useOrgPath()
  return (
    <Grid cols={2} gap={16}>
      <Card title="Ownership and review">
        <div className="stack">
          <Field label="Policy owner" hint="Keeps the policy accurate and runs the annual review.">
            <PersonSelect value={d.ownerPersonId} onChange={async (v) => { await records.update('policies.policy', pol.id, { ownerPersonId: v }); toast('Owner updated', 'success') }} employeesOnly />
          </Field>
          <Field label="Next review" hint="Set automatically to 12 months after publishing.">
            <DateInput value={d.reviewDueAt ? String(d.reviewDueAt).slice(0, 10) : ''} onChange={async (v) => { await records.update('policies.policy', pol.id, { reviewDueAt: v ? new Date(v).toISOString() : null }); toast('Review date updated', 'success') }} />
          </Field>
        </div>
      </Card>
      <Card title="Record">
        <KeyValue
          cols={1}
          items={[
            { label: 'Template', value: d.templateKey },
            { label: 'Published document', value: d.documentId ? <span className="mono">{d.documentId}</span> : null },
            { label: 'Fingerprint (SHA-256)', value: d.contentHash ? <span className="mono" title={d.contentHash}>{String(d.contentHash).slice(0, 20)}…</span> : null },
            { label: 'Staff acceptance', value: d.documentId ? <Button size="sm" variant="link" to={p('training')}>Track in Training</Button> : 'After publishing' },
          ]}
        />
        <div className="mt-16">
          <ConfirmButton
            variant="secondary"
            icon={Sparkles}
            title="Redraft from the template?"
            confirm="The AI fills the template again with today's register and saves it as a new version. Your current text stays in the version history."
            confirmLabel="Redraft"
            confirmVariant="ai"
            onConfirm={async () => {
              await redraft({ id: pol.id })
              toast('Redrafted as a new version', 'ai')
            }}
          >
            Redraft with AI
          </ConfirmButton>
        </div>
      </Card>
    </Grid>
  )
}

