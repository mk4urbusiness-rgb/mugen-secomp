// One retention rule: details, demo records, dry run → approve and execute → deletion certificate.
import { CheckCircle2, FileCheck2, Pencil, Search, ShieldAlert, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { labelOf, useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Checkbox, ConfirmButton, EmptyState, Field, fmtDate, fmtDateTime, Grid, KeyValue, LoadingBlock, Modal, Page, PersonName, ProgressBar, Stat, StatusPill, Table, TextInput, Timeline, timeAgo, toast } from '../../ui'
import { RuleEditor } from './Rules'
import { ACTION_LABEL, ACTION_TONE, DAY, daysText, ruleSummary, TRIGGERS } from './shared'

export function RulePage() {
  const { ruleId } = useParams()
  const p = useOrgPath()
  const navigate = useNavigate()
  const catalog = useCatalog()
  const { rec: rule, loading } = useRecord('retention.rule', ruleId)
  const { items: records } = useRecords('retention.record', { ruleId })
  const { items: runs } = useRecords('retention.run', { ruleId })
  const { rec: sys } = useRecord('system', rule?.data?.systemId)
  const { items: activities } = useRecords('activity')
  const approve = useAction('retention', 'approveRule')
  const reject = useAction('retention', 'rejectRule')
  const dryRun = useAction('retention', 'dryRun')
  const explain = useAction('retention', 'explainRun')
  const [editing, setEditing] = useState(false)
  const [approving, setApproving] = useState(false)
  const [explaining, setExplaining] = useState(false)

  if (loading && !rule) return <LoadingBlock height={300} />
  if (!rule)
    return (
      <Page title="Rule not found" back={p('retention')}>
        <Card>
          <EmptyState title="This retention rule does not exist" text="It may have been removed." />
        </Card>
      </Page>
    )

  const d = rule.data
  const now = Date.now()
  const cutoff = now - d.retentionDays * DAY
  const live = records.filter((r) => !r.data.anonymised)
  const past = live.filter((r) => Date.parse(r.data.eventAt) < cutoff)
  const onHold = past.filter((r) => r.data.legalHold || d.legalHold)
  const anonymised = records.filter((r) => r.data.anonymised).length
  const sortedRuns = [...runs].sort((a, b) => String(b.data.runAt).localeCompare(String(a.data.runAt)))
  const pending = sortedRuns.find((r) => r.data.mode === 'dry_run' && r.data.status === 'dry_run')
  const acts = activities.filter((a) => (d.activityIds || []).includes(a.id))

  const doDryRun = async () => {
    const r = await dryRun({ ruleId: rule.id })
    toast(r.data.candidates ? `Dry run: ${r.data.candidates} record${r.data.candidates === 1 ? '' : 's'} would be ${d.action === 'anonymise' ? 'anonymised' : d.action === 'review' ? 'sent for review' : 'deleted'}. Nothing has been changed yet.` : 'Dry run: nothing is past retention', r.data.candidates ? 'info' : 'success')
  }

  return (
    <Page
      title={d.name}
      back={{ to: p('retention'), label: 'Retention rules' }}
      badge={<StatusPill status={d.status === 'proposed' ? 'pending' : d.status} label={d.status === 'proposed' ? 'Needs approval' : undefined} />}
      subtitle={`${sys?.data?.name || 'System'} · ${ruleSummary(d)}`}
      actions={
        <>
          <Button icon={Pencil} onClick={() => setEditing(true)}>
            Edit
          </Button>
          {d.status === 'proposed' && (
            <>
              <ConfirmButton variant="ghost" title="Reject this rule?" confirm="The rule will not be used. You can add a new one later." confirmLabel="Reject rule" onConfirm={async () => { await reject({ id: rule.id }); toast('Rule rejected') }}>
                Reject
              </ConfirmButton>
              <Button variant="primary" icon={CheckCircle2} onClick={async () => { await approve({ id: rule.id }); toast('Rule approved — dry runs can now be executed', 'success') }}>
                Approve rule
              </Button>
            </>
          )}
          <Button variant={d.status === 'approved' ? 'primary' : 'secondary'} icon={Search} onClick={doDryRun}>
            Dry run
          </Button>
        </>
      }
    >
      {d.status === 'proposed' && (
        <Callout tone="warning" title="Waiting for approval">
          You can do a dry run to see what it would catch, but nothing can be deleted under this rule until a privacy manager approves it.
        </Callout>
      )}
      {d.legalHold && (
        <Callout tone="warning" title="Legal hold" icon={ShieldAlert}>
          {d.legalHoldReason || 'A legal hold is in place.'} Nothing is deleted under this rule while the hold applies.
        </Callout>
      )}

      <Grid cols={4}>
        <Stat label="Records in scope (demo connector)" value={live.length} />
        <Stat label="Past retention" value={past.length - onHold.length} tone={past.length - onHold.length ? 'danger' : 'success'} hint={`Older than ${fmtDate(cutoff)}`} />
        <Stat label="On legal hold" value={onHold.length} tone={onHold.length ? 'warning' : undefined} />
        <Stat label={d.action === 'anonymise' ? 'Already anonymised' : 'Runs executed'} value={d.action === 'anonymise' ? anonymised : runs.filter((r) => r.data.mode === 'execute').length} />
      </Grid>

      {pending && (
        <Card
          tone="info"
          icon={Search}
          title={`Dry run: ${pending.data.candidates} record${pending.data.candidates === 1 ? '' : 's'} would be ${d.action === 'anonymise' ? 'anonymised' : d.action === 'review' ? 'sent for review' : 'deleted'}`}
          subtitle={`Run ${timeAgo(pending.data.runAt)} by ${pending.data.requestedBy}. Cut-off: anything whose clock started before ${fmtDate(pending.data.cutoff)}. Nothing has been changed yet.`}
          actions={
            <>
              <Button
                variant="ai"
                size="sm"
                icon={Sparkles}
                loading={explaining}
                onClick={async () => {
                  setExplaining(true)
                  try {
                    await explain({ runId: pending.id })
                  } finally {
                    setExplaining(false)
                  }
                }}
              >
                Explain with AI
              </Button>
              <Button variant="danger" size="sm" icon={Trash2} disabled={!pending.data.candidates} onClick={() => setApproving(true)}>
                {d.action === 'anonymise' ? 'Approve and anonymise…' : d.action === 'review' ? 'Approve and send for review…' : 'Approve and delete…'}
              </Button>
            </>
          }
        >
          <div className="stack">
            {(pending.data.explanation || explaining) && <AiCard title="What this run means" body={pending.data.explanation} loading={explaining} confidence={0.85} />}
            {pending.data.candidates ? (
              <Table
                dense
                maxHeight={340}
                rows={pending.data.sample || []}
                rowKey={(r: any) => r.id || r.ref}
                columns={[
                  { key: 'ref', label: 'Reference', width: 160, render: (r: any) => <span className="mono small">{r.ref}</span> },
                  { key: 'label', label: 'Record' },
                  { key: 'eventAt', label: 'Clock started', width: 120, render: (r: any) => <span className="small">{fmtDate(r.eventAt)}</span> },
                  { key: 'over', label: 'Over the limit by', width: 130, render: (r: any) => <Badge tone="danger">{Math.max(1, Math.round((Date.parse(pending.data.runAt) - Date.parse(r.eventAt)) / DAY - d.retentionDays))} days</Badge> },
                ]}
              />
            ) : (
              <EmptyState compact icon={CheckCircle2} title="Nothing past retention" text="Every record in this system is still within its retention period." />
            )}
            {pending.data.onHold > 0 && (
              <Callout tone="warning" title={`${pending.data.onHold} record${pending.data.onHold === 1 ? '' : 's'} kept because of a legal hold`}>
                {(pending.data.onHoldSample || []).map((h: any) => `${h.ref}: ${h.reason}`).join(' · ')}
              </Callout>
            )}
          </div>
        </Card>
      )}

      <Grid cols={2}>
        <Card title="The rule">
          <KeyValue
            cols={1}
            items={[
              { label: 'System', value: <span>{sys?.data?.name} <span className="muted">· {sys?.data?.provider} · {sys?.data?.country}</span></span> },
              { label: 'System owner', value: <PersonName id={sys?.data?.ownerPersonId} /> },
              { label: 'Data', value: labelOf(catalog.dataCategories, d.dataCategory) },
              { label: 'Keep for', value: <span>{daysText(d.retentionDays)} {TRIGGERS[d.trigger] || ''} {d.isLog && <Badge size="sm" tone="info">log · 1-year floor applies</Badge>}</span> },
              { label: 'Then', value: <Badge tone={ACTION_TONE[d.action]}>{ACTION_LABEL[d.action]}</Badge> },
              { label: 'From the register', value: acts.length ? <span className="row-wrap gap-4">{acts.map((a) => <Link key={a.id} to={p(`ropa/${a.id}`)}>{a.data.ref} {a.data.name}</Link>)}</span> : null },
              { label: 'Basis', value: d.basis },
              { label: 'Approved', value: d.approvedBy ? `${d.approvedBy} · ${fmtDate(d.approvedAt)}` : null },
              { label: 'Next scheduled run', value: d.nextRunAt ? fmtDate(d.nextRunAt) : null },
            ]}
          />
        </Card>
        <Card title={`Records in ${sys?.data?.name || 'the system'}`} subtitle="Demo connector: pseudonymous references and the date each clock started.">
          <div className="stack">
            <ProgressBar value={live.length - past.length} max={Math.max(1, live.length)} label="Within the retention period" tone="success" />
            <ProgressBar value={past.length - onHold.length} max={Math.max(1, live.length)} label="Past retention" tone="danger" />
            <Table
              dense
              maxHeight={260}
              rows={[...live].sort((a, b) => Date.parse(a.data.eventAt) - Date.parse(b.data.eventAt))}
              columns={[
                { key: 'label', label: 'Record', render: (r) => <span className="small">{r.data.label}</span> },
                { key: 'eventAt', label: 'Clock started', width: 110, render: (r) => <span className="small">{fmtDate(r.data.eventAt)}</span> },
                { key: 'state', label: '', width: 110, render: (r) => (r.data.legalHold ? <Badge size="sm" tone="warning">Legal hold</Badge> : Date.parse(r.data.eventAt) < cutoff ? <Badge size="sm" tone="danger">Past limit</Badge> : <Badge size="sm" tone="success">Keep</Badge>) },
              ]}
            />
          </div>
        </Card>
      </Grid>

      <Card title="Run history" padded={false}>
        <Table
          rows={sortedRuns}
          empty="No runs yet. Start with a dry run — it changes nothing."
          onRowClick={(r) => r.data.certificateId && navigate(p(`retention/certificates/${r.data.certificateId}`))}
          columns={[
            { key: 'runAt', label: 'When', width: 150, render: (r) => <span className="small" title={fmtDateTime(r.data.runAt)}>{fmtDateTime(r.data.runAt)}</span> },
            { key: 'mode', label: 'Type', width: 120, render: (r) => (r.data.mode === 'execute' ? <Badge tone="danger">Executed</Badge> : <Badge>Dry run</Badge>) },
            { key: 'candidates', label: 'Records', width: 90 },
            { key: 'who', label: 'By', render: (r) => <span className="small">{r.data.mode === 'execute' ? `Approved by ${r.data.approvedBy}` : `Requested by ${r.data.requestedBy}`}</span> },
            { key: 'status', label: 'Result', width: 140, render: (r) => (r.data.mode === 'execute' ? <StatusPill status="done" label={`${r.data.deleted || r.data.anonymised || r.data.reviewed || 0} ${r.data.deleted ? 'deleted' : r.data.anonymised ? 'anonymised' : 'for review'}`} /> : r.data.status === 'executed' ? <span className="small muted">Executed</span> : <StatusPill status="pending" label="Awaiting approval" />) },
            { key: 'cert', label: 'Certificate', width: 120, render: (r) => (r.data.certificateId ? <Link to={p(`retention/certificates/${r.data.certificateId}`)} onClick={(e) => e.stopPropagation()}><FileCheck2 size={13} /> View</Link> : <span className="muted">—</span>) },
          ]}
        />
      </Card>

      {(d.history || []).length > 0 && (
        <Card title="Rule history">
          <Timeline items={[...d.history].reverse().map((h: any) => ({ title: h.text, actor: h.by, time: h.at }))} />
        </Card>
      )}

      {editing && <RuleEditor rule={rule} onClose={() => setEditing(false)} />}
      {approving && pending && <ApproveModal rule={rule} run={pending} systemName={sys?.data?.name || 'the system'} onClose={() => setApproving(false)} onDone={(certId) => navigate(p(`retention/certificates/${certId}`))} />}
    </Page>
  )
}

function ApproveModal({ rule, run, systemName, onClose, onDone }: { rule: any; run: any; systemName: string; onClose: () => void; onDone: (certId: string) => void }) {
  const execute = useAction('retention', 'execute')
  const [ok, setOk] = useState(false)
  const [note, setNote] = useState('')
  const verb = rule.data.action === 'anonymise' ? 'anonymising' : rule.data.action === 'review' ? 'sending for review' : 'permanently deleting'
  return (
    <Modal
      open
      onClose={onClose}
      icon={Trash2}
      title="Approve this deletion run"
      subtitle={`${run.data.candidates} record${run.data.candidates === 1 ? '' : 's'} from ${systemName}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            disabled={!ok}
            onClick={async () => {
              const r = await execute({ runId: run.id, approve: true, note })
              toast(`Done — certificate ${r.certificate.data.no} issued`, 'success')
              onClose()
              onDone(r.certificate.id)
            }}
          >
            Approve and run
          </Button>
        </>
      }
    >
      <div className="stack">
        <KeyValue
          cols={1}
          items={[
            { label: 'Rule', value: `${rule.data.name} — ${ruleSummary(rule.data)}` },
            { label: 'Approved by', value: rule.data.approvedBy ? `${rule.data.approvedBy} (rule), you (this run)` : 'The rule is not approved yet' },
            { label: 'Records', value: `${run.data.candidates}, all older than ${fmtDate(run.data.cutoff)}` },
            { label: 'Kept', value: run.data.onHold ? `${run.data.onHold} on legal hold` : 'Nothing on hold' },
          ]}
        />
        {rule.data.status !== 'approved' && <Callout tone="danger" title="The rule itself is not approved">The run will be refused. Approve the rule first.</Callout>}
        <Checkbox checked={ok} onChange={setOk} label={`I approve ${verb} these ${run.data.candidates} records from ${systemName}.`} hint="I have checked the dry-run list. A deletion certificate will be issued with a hash of what was removed." />
        <Field label="Note (optional)">
          <TextInput value={note} onChange={setNote} placeholder="e.g. Monthly run" />
        </Field>
      </div>
    </Modal>
  )
}
