// Security safeguards: DPDP Rule 6 minimums + CERT-In 180-day logs + GDPR Art. 32, with status, evidence,
// attestation, demo auto-checks and AI-recommended protections from discovery findings.
import { BadgeCheck, CheckCircle2, CircleDashed, CircleSlash, PlayCircle, Sparkles, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { AiCard, Badge, Button, Callout, Card, Drawer, Field, fmtDate, Grid, KeyValue, Page, RadioCards, Ring, Stat, StatusPill, Table, Tag, TextArea, timeAgo, toast } from '../../ui'
import { RetentionTabs } from './shared'

const STATUS_LABEL: Record<string, string> = { implemented: 'In place', partial: 'Partly in place', missing: 'Missing', na: 'Not applicable' }
const STATUS_PILL: Record<string, string> = { implemented: 'pass', partial: 'at_risk', missing: 'fail', na: 'inactive' }
const CHECK_TONE: Record<string, any> = { pass: 'success', warn: 'warning', fail: 'danger' }

export function SafeguardsPage() {
  const { items, loading } = useRecords('retention.safeguard')
  const { items: pets } = useRecords('retention.pet')
  const { items: systems } = useRecords('system')
  const recommend = useAction('retention', 'recommendPets')
  const acceptPet = useAction('retention', 'acceptPet')
  const dismissPet = useAction('retention', 'dismissPet')
  const runChecks = useAction('retention', 'runChecks')
  const [open, setOpen] = useState<Rec<any> | null>(null)
  const [busy, setBusy] = useState(false)

  const rows = useMemo(() => [...items].sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0)), [items])
  const attested = items.filter((s) => s.data.attestedBy).length
  const pct = items.length ? Math.round((100 * attested) / items.length) : 0
  const count = (k: string) => items.filter((s) => s.data.status === k).length
  const proposed = pets.filter((x) => x.data.status === 'proposed').sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0))
  const accepted = pets.filter((x) => x.data.status === 'accepted')
  const sysName = (id: string) => systems.find((s) => s.id === id)?.data?.name || ''
  const current = open ? items.find((i) => i.id === open.id) || open : null

  return (
    <Page
      title="Security safeguards"
      subtitle="The minimum security DPDP Rule 6 asks for, CERT-In's 180-day log rule and GDPR Art. 32. Each item needs a status, a note on the evidence and a named person who attests it. Engineers build the protections — Secomp keeps the proof."
      actions={
        <>
          <Button icon={PlayCircle} onClick={async () => { const r = await runChecks(); toast(`${r.checked} automatic checks refreshed`, 'success') }}>
            Run automatic checks
          </Button>
          <Button
            variant="ai"
            icon={Sparkles}
            loading={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const r = await recommend()
                toast(`${r.created} protection${r.created === 1 ? '' : 's'} recommended${r.source === 'discovery' ? ' from the discovery findings' : ' from the system inventory'}`, 'ai')
              } finally {
                setBusy(false)
              }
            }}
          >
            Recommend protections with AI
          </Button>
        </>
      }
    >
      <RetentionTabs active="safeguards" />
      <Grid cols={4}>
        <Card compact>
          <div className="row" style={{ gap: 14 }}>
            <Ring value={pct} label={`${pct}%`} tone={pct >= 100 ? 'success' : pct >= 60 ? 'primary' : 'warning'} />
            <div>
              <strong>{attested} of {items.length} attested</strong>
              <div className="small muted">A named person confirmed each one</div>
            </div>
          </div>
        </Card>
        <Stat label="In place" value={count('implemented')} icon={CheckCircle2} tone="success" />
        <Stat label="Partly in place" value={count('partial')} icon={CircleDashed} tone={count('partial') ? 'warning' : undefined} />
        <Stat label="Missing" value={count('missing')} icon={XCircle} tone={count('missing') ? 'danger' : 'success'} />
      </Grid>

      {busy && !proposed.length && <AiCard title="Reading discovery findings and the system inventory…" loading />}
      {proposed.map((x) => (
        <AiCard
          key={x.id}
          title={x.data.title}
          confidence={x.data.confidence}
          reason={x.data.reason}
          acceptLabel="Create task for the system owner"
          onAccept={async () => {
            await acceptPet({ id: x.id })
            toast(`Task created for the owner of ${sysName(x.data.systemId) || 'the system'}`, 'success')
          }}
          onDismiss={() => dismissPet({ id: x.id })}
        >
          <div className="stack-sm small">
            <span className="row-wrap gap-4">
              <Tag tone="ai">{x.data.technique}</Tag>
              {sysName(x.data.systemId) && <Tag>{sysName(x.data.systemId)}</Tag>}
            </span>
            <span>
              <strong>Found:</strong> {x.data.finding}
            </span>
            <span>{x.data.body}</span>
          </div>
        </AiCard>
      ))}

      <Card title="Checklist" subtitle="Click an item to update its status, evidence or attestation." padded={false}>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={setOpen}
          columns={[
            {
              key: 'title',
              label: 'Safeguard',
              render: (r) => (
                <span className="stack-sm" style={{ gap: 1 }}>
                  <strong>{r.data.title}</strong>
                  <span className="tiny muted">
                    {r.data.area} · {r.data.ref}
                  </span>
                </span>
              ),
            },
            { key: 'status', label: 'Status', width: 140, render: (r) => <StatusPill status={STATUS_PILL[r.data.status]} label={STATUS_LABEL[r.data.status]} /> },
            { key: 'evidenceNote', label: 'Evidence', render: (r) => <span className="small">{r.data.evidenceNote ? (r.data.evidenceNote.length > 110 ? `${r.data.evidenceNote.slice(0, 110)}…` : r.data.evidenceNote) : <span className="muted">No note yet</span>}</span> },
            { key: 'autoCheck', label: 'Automatic check', width: 150, render: (r) => (r.data.autoCheck ? <Badge tone={CHECK_TONE[r.data.autoCheck.result]} title={r.data.autoCheck.detail}>{r.data.autoCheck.result === 'pass' ? 'Passing' : r.data.autoCheck.result === 'warn' ? 'Needs a look' : 'Failing'}</Badge> : <span className="tiny muted">Manual</span>) },
            { key: 'attestedBy', label: 'Attested', width: 140, render: (r) => (r.data.attestedBy ? <span className="small"><BadgeCheck size={13} style={{ color: 'var(--success)', verticalAlign: -2 }} /> {r.data.attestedBy}<br /><span className="muted">{fmtDate(r.data.attestedAt)}</span></span> : <span className="small muted">Not yet</span>) },
          ]}
        />
      </Card>

      {accepted.length > 0 && (
        <Card title="Protections being built" subtitle="Accepted recommendations — each is a task for the system owner.">
          <div className="stack-sm">
            {accepted.map((x) => (
              <div key={x.id} className="row-between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span>
                  <Tag tone="ai">{x.data.technique}</Tag> {x.data.title}
                </span>
                <span className="muted">accepted by {x.data.acceptedBy} {timeAgo(x.data.acceptedAt)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {current && <SafeguardDrawer rec={current} onClose={() => setOpen(null)} />}
    </Page>
  )
}

function SafeguardDrawer({ rec, onClose }: { rec: Rec<any>; onClose: () => void }) {
  const update = useAction('retention', 'updateSafeguard')
  const attest = useAction('retention', 'attestSafeguard')
  const [status, setStatus] = useState(rec.data.status)
  const [note, setNote] = useState(rec.data.evidenceNote || '')
  const dirty = status !== rec.data.status || note !== (rec.data.evidenceNote || '')
  const d = rec.data
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      title={d.title}
      subtitle={`${d.area} · ${d.ref}`}
      footer={
        <div className="row-between" style={{ width: '100%' }}>
          <Button
            icon={BadgeCheck}
            disabled={dirty || !(status === 'implemented' || status === 'na')}
            onClick={async () => {
              await attest({ id: rec.id })
              toast('Attested — your name and the date are recorded', 'success')
            }}
          >
            {d.attestedBy ? 'Attest again' : 'Attest'}
          </Button>
          <Button
            variant="primary"
            disabled={!dirty}
            onClick={async () => {
              await update({ id: rec.id, status, evidenceNote: note })
              toast(status !== d.status && d.attestedBy ? 'Saved — the status changed, so it needs a new attestation' : 'Saved', 'success')
            }}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="stack">
        <div className="small">{d.description}</div>
        <Field label="Status">
          <RadioCards
            value={status}
            onChange={setStatus}
            cols={2}
            options={[
              { value: 'implemented', label: 'In place', hint: 'Working today' },
              { value: 'partial', label: 'Partly in place', hint: 'Some systems still missing' },
              { value: 'missing', label: 'Missing', hint: 'Not done yet' },
              { value: 'na', label: 'Not applicable', hint: 'Explain why in the note' },
            ]}
          />
        </Field>
        <Field label="Evidence" hint="Where the proof lives: a config, a report, a contract clause, a test date.">
          <TextArea value={note} onChange={setNote} rows={5} />
        </Field>
        {d.autoCheck && (
          <Callout tone={d.autoCheck.result === 'pass' ? 'success' : d.autoCheck.result === 'warn' ? 'warning' : 'danger'} title={`Automatic check: ${d.autoCheck.result === 'pass' ? 'passing' : d.autoCheck.result === 'warn' ? 'needs a look' : 'failing'}`}>
            {d.autoCheck.detail} <span className="muted">· {timeAgo(d.autoCheck.at)} (demo connector)</span>
          </Callout>
        )}
        <KeyValue
          cols={1}
          items={[
            { label: 'Attested by', value: d.attestedBy ? `${d.attestedBy} · ${fmtDate(d.attestedAt)}` : <span className="muted"><CircleSlash size={13} style={{ verticalAlign: -2 }} /> Not attested</span> },
          ]}
        />
        {dirty && <span className="tiny muted">Save your changes before attesting.</span>}
      </div>
    </Drawer>
  )
}
