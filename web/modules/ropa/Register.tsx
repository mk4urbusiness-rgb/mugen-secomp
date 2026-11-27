// The register of processing activities, grouped by department, with AI proposals, AI review and CSV export.
import { AlertTriangle, BookOpen, CheckCircle2, Download, FileSearch, Plus, Sparkles, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { runAction, useOrgPath, useRecords } from '../../api'
import { AiCard, Badge, Button, Card, Checkbox, DepartmentSelect, EmptyState, Field, Grid, LoadingBlock, Modal, PersonSelect, ProgressBar, SearchInput, Section, Select, Stat, Table, TextArea, TextInput, Toolbar, toast, useDepartmentsMap, usePeopleMap } from '../../ui'
import { Page } from '../../ui'
import { ActivityStatus, downloadCsv, ScoreBadge, useLiveAction } from './common'
import { signatureState, STATUS_LABEL } from './logic'

const TIER: Record<string, { label: string; conf: number; tone: string }> = {
  certain: { label: 'Certainly applies', conf: 0.92, tone: 'success' },
  likely: { label: 'Likely', conf: 0.7, tone: 'warning' },
  ask: { label: 'Worth asking about', conf: 0.45, tone: 'neutral' },
}

function Proposals() {
  const { items } = useRecords('ropa.proposal', { status: 'proposed' })
  const { name: depName } = useDepartmentsMap()
  const [sel, setSel] = useState<string[]>([])
  const navigate = useNavigate()
  const p = useOrgPath()
  if (!items.length) return null
  const toggle = (id: string, on: boolean) => setSel((s) => (on ? [...s, id] : s.filter((x) => x !== id)))
  return (
    <Card
      title="Proposed by AI — tick the ones that apply"
      subtitle="Nothing is created until you press “Create selected”. Each proposal shows why the AI thinks it exists."
      icon={Sparkles}
      tone="ai"
      className="mt-16"
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={async () => { for (const x of items) await runAction('ropa', 'dismissProposal', { id: x.id }); toast('Proposals dismissed', 'info') }}>
            Dismiss all
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!sel.length}
            onClick={async () => {
              const r = await runAction('ropa', 'createProposed', { ids: sel })
              setSel([])
              toast(`Created ${r.items.length} draft record${r.items.length > 1 ? 's' : ''}`)
              if (r.items.length === 1) navigate(p(`ropa/${r.items[0].id}`))
            }}
          >
            Create selected ({sel.length})
          </Button>
        </>
      }
    >
      <Grid min={320} gap={12}>
        {items.map((x: any) => {
          const t = TIER[x.data.tier] || TIER.likely
          return (
            <AiCard
              key={x.id}
              compact
              title={
                <span className="row-wrap" style={{ gap: 6 }}>
                  {x.data.name}
                  <Badge tone={t.tone} size="sm">
                    {t.label}
                  </Badge>
                </span>
              }
              confidence={x.data.confidence ?? t.conf}
              onDismiss={async () => { await runAction('ropa', 'dismissProposal', { id: x.id }); toast('Dismissed', 'info') }}
              footer={<Checkbox checked={sel.includes(x.id)} onChange={(on) => toggle(x.id, on)} label="Select" />}
            >
              <div className="small">{x.data.purpose}</div>
              <ul className="small muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {(x.data.evidence || []).map((e: string, i: number) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              {x.data.departmentId && <div className="tiny muted mt-8">Department: {depName(x.data.departmentId)}</div>}
            </AiCard>
          )
        })}
      </Grid>
    </Card>
  )
}

function ReviewCard() {
  const { items } = useRecords('ropa.review', { status: 'proposed' })
  const r = items[0]
  if (!r) return null
  return (
    <div className="mt-16">
      <AiCard
        title="AI review of the register"
        body={r.data.body}
        confidence={0.75}
        reason="Built from every record's answers, its checks, and the inventory."
        acceptLabel="Got it"
        onAccept={async () => { await runAction('ropa', 'dismissReview', { id: r.id, accepted: true }); toast('Review noted') }}
        onDismiss={async () => { await runAction('ropa', 'dismissReview', { id: r.id }); toast('Review dismissed', 'info') }}
      />
    </div>
  )
}

function AddActivity({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ name: '', departmentId: '', purpose: '', processOwnerPersonId: '' })
  const navigate = useNavigate()
  const p = useOrgPath()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a processing activity"
      subtitle="One business process that uses personal data, such as “Payroll” or “Customer support tickets”."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!f.name.trim()}
            onClick={async () => {
              const r = await runAction('ropa', 'createActivity', f)
              toast(`Created ${r.data.ref} ${r.data.name}`)
              onClose()
              navigate(p(`ropa/${r.id}`))
            }}
          >
            Create draft
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Name" required>
          <TextInput value={f.name} onChange={(v) => setF({ ...f, name: v })} autoFocus placeholder="e.g. Payroll" />
        </Field>
        <Field label="Department" hint="Records belong to a sub-department; its head is the default signing authority.">
          <DepartmentSelect value={f.departmentId} onChange={(v) => setF({ ...f, departmentId: v })} />
        </Field>
        <Field label="Purpose">
          <TextArea value={f.purpose} onChange={(v) => setF({ ...f, purpose: v })} rows={2} />
        </Field>
        <Field label="Process owner" hint="You can assign later — they get a private link, no account needed.">
          <PersonSelect value={f.processOwnerPersonId} onChange={(v) => setF({ ...f, processOwnerPersonId: v })} employeesOnly />
        </Field>
      </div>
    </Modal>
  )
}

export function Register() {
  const { items: acts, loading } = useRecords('activity')
  const { map: depMap } = useDepartmentsMap()
  const { name: personName } = usePeopleMap()
  const reg = useLiveAction<{ items: any[] }>('ropa', 'register', {})
  const p = useOrgPath()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [dep, setDep] = useState('')
  const [adding, setAdding] = useState(false)
  const extra = useMemo(() => new Map((reg.data?.items || []).map((i: any) => [i.id, i])), [reg.data])

  const depLabel = (id: string) => {
    const d = depMap.get(id)
    if (!d) return 'No department'
    const parent = d.data.parentId ? depMap.get(d.data.parentId) : null
    return parent ? `${parent.data.name} › ${d.data.name}` : d.data.name
  }
  const filtered = acts
    .filter((a: any) => {
      const sig = signatureState(a.data)
      if (status === 'signed_then_edited' ? sig !== 'signed_then_edited' : status && a.data.status !== status) return false
      if (dep && a.data.departmentId !== dep && depMap.get(a.data.departmentId)?.data?.parentId !== dep) return false
      if (q && !`${a.data.ref} ${a.data.name} ${a.data.purpose}`.toLowerCase().includes(q.toLowerCase())) return false
      return true
    })
    .sort((a: any, b: any) => String(a.data.ref).localeCompare(String(b.data.ref), undefined, { numeric: true }))
  const groups = new Map<string, any[]>()
  for (const a of filtered) {
    const k = a.data.departmentId || ''
    groups.set(k, [...(groups.get(k) || []), a])
  }
  const groupList = Array.from(groups.entries()).sort((a, b) => (a[0] ? depLabel(a[0]) : '~').localeCompare(b[0] ? depLabel(b[0]) : '~'))
  const signed = acts.filter((a: any) => signatureState(a.data) === 'signed').length
  const attention = acts.filter((a: any) => signatureState(a.data) === 'signed_then_edited' || (extra.get(a.id)?.blockers || 0) > 0 && ['evaluation', 'flow_mapping'].includes(a.data.status)).length

  return (
    <Page
      title="Register of processing activities"
      subtitle="Every business process that uses personal data (GDPR Art. 30, DPDP). Each record moves from draft to signed; unsigned records export as DRAFT."
      actions={
        <>
          <Button variant="ai" icon={Wand2} onClick={async () => { const r = await runAction('ropa', 'proposeActivities'); toast(`AI proposed ${r.items.length} activities — tick the ones that apply`, 'info') }}>
            Propose activities
          </Button>
          <Button variant="ai" icon={FileSearch} onClick={async () => { await runAction('ropa', 'reviewRegister'); toast('AI review ready', 'info') }}>
            AI review register
          </Button>
          <Button
            icon={Download}
            onClick={async () => {
              const r = await runAction('ropa', 'exportCsv')
              downloadCsv(r.filename, r.csv)
              toast(r.unsigned ? `Downloaded ${r.filename} — ${r.unsigned} unsigned record${r.unsigned > 1 ? 's are' : ' is'} marked DRAFT` : `Downloaded ${r.filename}`)
            }}
          >
            Export CSV
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
            Add activity
          </Button>
        </>
      }
    >
      <Grid cols={4}>
        <Stat label="Processing activities" value={acts.length} icon={BookOpen} />
        <Stat label="Signed" value={`${signed} of ${acts.length}`} icon={CheckCircle2} tone="success" />
        <Stat label="Being worked on" value={acts.filter((a: any) => !['signed', 'approved'].includes(a.data.status)).length} tone="info" />
        <Stat label="Need attention" value={attention} icon={AlertTriangle} tone={attention ? 'warning' : 'success'} hint="Blocked in evaluation or changed after signing" />
      </Grid>
      <ReviewCard />
      <Proposals />
      <Toolbar className="mt-16" right={<span className="small muted">{filtered.length} of {acts.length} shown</span>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search activities…" />
        <Select value={status} onChange={setStatus} options={[...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })), { value: 'signed_then_edited', label: 'Signed, then edited' }]} placeholder="Any status" />
        <Select value={dep} onChange={setDep} options={Array.from(depMap.values()).map((d: any) => ({ value: d.id, label: depLabel(d.id) })).sort((a, b) => a.label.localeCompare(b.label))} placeholder="All departments" />
      </Toolbar>
      {loading && !acts.length ? (
        <LoadingBlock />
      ) : !filtered.length ? (
        <Card className="mt-8">
          <EmptyState icon={BookOpen} title="No activities match" text="Clear the filters, add one by hand, or let the AI propose the ones you probably need." />
        </Card>
      ) : (
        groupList.map(([depId, rows]) => (
          <Section key={depId || 'none'} title={depId ? depLabel(depId) : 'No department'} subtitle={`${rows.length} record${rows.length > 1 ? 's' : ''}${depMap.get(depId)?.data?.headPersonId ? ` · head: ${personName(depMap.get(depId)!.data.headPersonId)}` : ''}`} className="mt-16">
            <Card padded={false}>
              <Table
                rows={rows}
                onRowClick={(r: any) => navigate(p(`ropa/${r.id}`))}
                columns={[
                  { key: 'ref', label: 'Ref', width: 72, render: (r: any) => <span className="mono small strong">{r.data.ref}</span> },
                  {
                    key: 'name',
                    label: 'Activity',
                    render: (r: any) => (
                      <div style={{ minWidth: 180 }}>
                        <div className="strong">
                          {r.data.name} {r.data.origin === 'ai' && <Badge tone="ai" size="sm">AI-proposed</Badge>}
                          {r.data.origin === 'discovery' && <Badge tone="info" size="sm">From discovery</Badge>}
                        </div>
                        <div className="small muted truncate" style={{ maxWidth: 340 }}>
                          {r.data.purpose}
                        </div>
                      </div>
                    ),
                  },
                  { key: 'status', label: 'Status', width: 150, render: (r: any) => <ActivityStatus act={r.data} />, sort: (r: any) => r.data.status },
                  { key: 'owner', label: 'Process owner', width: 150, render: (r: any) => <span className="small">{personName(r.data.processOwnerPersonId) || <span className="muted">Not assigned</span>}</span> },
                  {
                    key: 'answers',
                    label: 'Answers',
                    width: 96,
                    render: (r: any) => {
                      const e = extra.get(r.id)
                      return e ? <ProgressBar value={e.progress.answered} max={e.progress.total} size="sm" label={<span className="tiny">{e.progress.answered}/{e.progress.total}</span>} showValue={false} /> : <span className="muted small">…</span>
                    },
                    sort: (r: any) => extra.get(r.id)?.progress?.answered || 0,
                  },
                  { key: 'dpia', label: 'DPIA', width: 64, render: (r: any) => <ScoreBadge score={extra.get(r.id)?.dpia?.score ?? r.data.dpiaScore} />, sort: (r: any) => r.data.dpiaScore || 0 },
                  {
                    key: 'checks',
                    label: 'Checks',
                    width: 150,
                    render: (r: any) => {
                      const e = extra.get(r.id)
                      if (!e) return <span className="muted small">…</span>
                      if (e.signature === 'signed') return <Badge tone="success" icon={CheckCircle2}>Signature OK</Badge>
                      if (e.signature === 'signed_then_edited') return <Badge tone="warning" icon={AlertTriangle}>Edited after signing</Badge>
                      if (e.blockers) return <Badge tone={r.data.status === 'evaluation' ? 'danger' : 'neutral'}>{e.blockers} blocker{e.blockers > 1 ? 's' : ''}</Badge>
                      return <Badge tone="success">Nothing blocks</Badge>
                    },
                    sort: (r: any) => extra.get(r.id)?.blockers || 0,
                  },
                ]}
              />
            </Card>
          </Section>
        ))
      )}
      {adding && <AddActivity open={adding} onClose={() => setAdding(false)} />}
    </Page>
  )
}
