// Consent purposes: what people are asked to say yes to, derived from the register's consent-basis activities.
import { CheckCircle2, ListChecks, Pencil, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAction, useOrgPath, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { AiCard, Badge, Button, Callout, Card, ConfirmButton, Drawer, Field, fmtDate, Grid, IconButton, KeyValue, Page, ProgressBar, Stat, Table, Tag, TextArea, TextInput, toast } from '../../ui'
import { CHANNEL_LABEL, ConsentTabs, isConsentBasis, latestBySubject } from './shared'

const RULES = [
  { title: 'Nothing is pre-ticked', text: 'Every optional purpose starts switched off.' },
  { title: 'Saying no is as easy as saying yes', text: '"Reject all" sits next to "Accept all", with the same weight.' },
  { title: 'One purpose per switch', text: 'People can agree to cycle predictions without agreeing to research.' },
  { title: 'Withdrawing is as easy as giving', text: 'DPDP s.6(4): one tap in the app settings or the cookie button.' },
  { title: 'Every record keeps the notice version', text: 'So you can show what the person saw when they agreed.' },
]

export function PurposesPage() {
  const { items: purposes, loading } = useRecords('consent.purpose')
  const { items: activities } = useRecords('activity')
  const { items: ledger } = useRecords('consent.ledger')
  const p = useOrgPath()
  const propose = useAction('consent', 'proposePurposes')
  const accept = useAction('consent', 'acceptPurpose')
  const dismiss = useAction('consent', 'dismissPurpose')
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState<Rec<any> | null>(null)

  const actById = useMemo(() => Object.fromEntries(activities.map((a) => [a.id, a])), [activities])
  const consentActs = activities.filter(isConsentBasis).sort((a, b) => String(a.data.ref).localeCompare(String(b.data.ref)))
  const approved = purposes.filter((x) => x.data.status === 'approved').sort((a, b) => String(actById[a.data.activityId]?.data.ref || 'Z').localeCompare(String(actById[b.data.activityId]?.data.ref || 'Z')))
  const proposed = purposes.filter((x) => x.data.status === 'proposed')
  const missing = consentActs.filter((a) => !purposes.some((x) => x.data.activityId === a.id && ['approved', 'proposed'].includes(x.data.status)))
  const latest = useMemo(() => latestBySubject(ledger), [ledger])
  const statsFor = (key: string) => {
    const seen = latest.filter((e) => e.data.purposes && key in e.data.purposes)
    return { seen: seen.length, yes: seen.filter((e) => e.data.purposes[key]).length }
  }

  const runPropose = async () => {
    setBusy(true)
    try {
      const r = await propose()
      toast(r.created ? `AI proposed ${r.created} purpose${r.created === 1 ? '' : 's'} — check the wording below` : r.message, r.created ? 'ai' : 'info')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      title="Consent purposes"
      subtitle="Each thing people are asked to say yes to. They come from the register: every activity whose lawful basis is consent needs its own purpose, with its own switch."
      actions={
        <Button variant="ai" icon={Sparkles} onClick={runPropose} loading={busy}>
          Propose purposes with AI
        </Button>
      }
    >
      <ConsentTabs active="purposes" />
      <Grid cols={4}>
        <Stat label="Approved purposes" value={approved.length} icon={CheckCircle2} tone="success" />
        <Stat label="Activities that rely on consent" value={consentActs.length} icon={ListChecks} hint="From the register (ROPA)" />
        <Stat label="Still need a purpose" value={missing.length} tone={missing.length ? 'warning' : 'success'} hint={missing.map((a) => a.data.ref).join(', ') || 'None'} />
        <Stat label="AI proposals to review" value={proposed.length} tone={proposed.length ? 'ai' : undefined} />
      </Grid>

      {missing.length > 0 && !busy && (
        <Callout
          tone="warning"
          title={`${missing.length} consent-based ${missing.length === 1 ? 'activity has' : 'activities have'} no purpose yet`}
          action={
            <Button variant="ai" size="sm" icon={Sparkles} onClick={runPropose}>
              Propose with AI
            </Button>
          }
        >
          {missing.map((a) => `${a.data.ref} ${a.data.name}`).join(' and ')} {missing.length === 1 ? 'relies' : 'rely'} on consent, so people need a separate yes or no for {missing.length === 1 ? 'it' : 'each'}.
        </Callout>
      )}

      {busy && !proposed.length && <AiCard title="Reading the register…" loading />}
      {proposed.map((x) => {
        const act = actById[x.data.activityId]
        return (
          <AiCard
            key={x.id}
            title={`${x.data.label}${act ? ` — for ${act.data.ref} ${act.data.name}` : ''}`}
            confidence={x.data.confidence}
            reason={x.data.reason}
            acceptLabel="Approve purpose"
            onAccept={async () => {
              await accept({ id: x.id })
              toast(`"${x.data.label}" approved — it can now be asked in the app and banner`, 'success')
            }}
            onDismiss={async () => {
              await dismiss({ id: x.id })
              toast('Proposal dismissed')
            }}
            footer={
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(x)}>
                Edit wording
              </Button>
            }
          >
            <KeyValue
              cols={1}
              items={[
                { label: 'What people read', value: x.data.description },
                { label: 'The switch says', value: <em>“{x.data.toggleText}”</em> },
              ]}
            />
          </AiCard>
        )
      })}

      <Card title="Approved purposes" subtitle="What the app, the website banner and the Consent Manager connector ask people about." padded={false}>
        <Table
          loading={loading}
          rows={approved}
          empty="No approved purposes yet. Use “Propose purposes with AI” to start from the register."
          columns={[
            {
              key: 'label',
              label: 'Purpose',
              render: (r) => (
                <div className="stack-sm" style={{ gap: 2 }}>
                  <strong>{r.data.label}</strong>
                  <span className="small muted">{r.data.description}</span>
                  {r.data.toggleText && <span className="tiny muted">Switch: “{r.data.toggleText}”</span>}
                </div>
              ),
            },
            {
              key: 'activityId',
              label: 'From the register',
              width: 170,
              render: (r) => {
                const a = actById[r.data.activityId]
                return a ? (
                  <Link to={p(`ropa/${a.id}`)} className="small">
                    <strong>{a.data.ref}</strong> {a.data.name}
                  </Link>
                ) : (
                  <span className="muted">—</span>
                )
              },
            },
            { key: 'channels', label: 'Asked in', width: 120, render: (r) => <span className="row-wrap gap-4">{(r.data.channels || []).map((c: string) => <Tag key={c}>{CHANNEL_LABEL[c] || c}</Tag>)}</span> },
            {
              key: 'yes',
              label: 'Said yes',
              width: 140,
              sort: (r) => statsFor(r.data.key).yes,
              render: (r) => {
                const s = statsFor(r.data.key)
                return s.seen ? <ProgressBar value={s.yes} max={s.seen} label={`${s.yes} of ${s.seen} people`} size="sm" /> : <span className="small muted">No answers yet</span>
              },
            },
            { key: 'version', label: 'Version', width: 70, render: (r) => <Badge>v{r.data.version || 1}</Badge> },
            { key: 'approvedAt', label: 'Approved', width: 130, render: (r) => <span className="small">{r.data.approvedBy}<br /><span className="muted">{fmtDate(r.data.approvedAt)}</span></span> },
            { key: 'edit', label: '', width: 44, sort: false, render: (r) => <IconButton icon={Pencil} label="Edit wording" onClick={() => setEdit(r)} /> },
          ]}
        />
      </Card>

      <Card title="The rules every purpose follows" subtitle="Checked when a purpose is approved and when the banner is published.">
        <Grid min={180} gap={12}>
          {RULES.map((r) => (
            <div key={r.title} className="row" style={{ alignItems: 'flex-start' }}>
              <CheckCircle2 size={18} style={{ color: 'var(--success)', flex: '0 0 auto', marginTop: 1 }} />
              <div>
                <strong className="small">{r.title}</strong>
                <div className="small muted">{r.text}</div>
              </div>
            </div>
          ))}
        </Grid>
      </Card>

      {edit && <EditPurpose rec={edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function EditPurpose({ rec, onClose }: { rec: Rec<any>; onClose: () => void }) {
  const [label, setLabel] = useState(rec.data.label || '')
  const [description, setDescription] = useState(rec.data.description || '')
  const [toggleText, setToggleText] = useState(rec.data.toggleText || '')
  const update = useAction('consent', 'updatePurpose')
  const accept = useAction('consent', 'acceptPurpose')
  const retire = useAction('consent', 'retirePurpose')
  const isProposal = rec.data.status === 'proposed'
  return (
    <Drawer
      open
      onClose={onClose}
      title={isProposal ? 'Edit and approve' : 'Edit purpose'}
      subtitle={isProposal ? 'AI draft — change anything before approving.' : `Version ${rec.data.version || 1} · approved by ${rec.data.approvedBy || '—'}`}
      footer={
        <div className="row-between" style={{ width: '100%' }}>
          {!isProposal ? (
            <ConfirmButton variant="ghost" confirm="Retired purposes are no longer asked. Existing records stay in the ledger." confirmLabel="Retire purpose" onConfirm={async () => { await retire({ id: rec.id }); toast('Purpose retired'); onClose() }}>
              Retire
            </ConfirmButton>
          ) : (
            <span />
          )}
          <div className="row">
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (isProposal) {
                  await accept({ id: rec.id, label, description, toggleText })
                  toast('Purpose approved', 'success')
                } else {
                  const r = await update({ id: rec.id, label, description, toggleText })
                  toast(r?.data?.version > (rec.data.version || 1) ? `Saved as version ${r.data.version}` : 'Saved', 'success')
                }
                onClose()
              }}
            >
              {isProposal ? 'Approve purpose' : 'Save'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="stack">
        <Field label="Name" required>
          <TextInput value={label} onChange={setLabel} />
        </Field>
        <Field label="What people read" hint="Plain words: what you do, with which data, and that saying no is fine.">
          <TextArea value={description} onChange={setDescription} rows={5} />
        </Field>
        <Field label="Text next to the switch">
          <TextInput value={toggleText} onChange={setToggleText} />
        </Field>
        {!isProposal && (
          <Callout tone="info" title="Changing approved wording makes a new version">
            People who already said yes keep their record under the old version. If the change is material, ask them again.
          </Callout>
        )}
      </div>
    </Drawer>
  )
}
