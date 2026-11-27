// Retention rules: system × data × how long × what happens next, built from the register. Rule editor with the
// DPDP one-year floor for logs.
import { Archive, Clock, Plus, Scale, Trash2, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { labelOf, useAction, useCatalog, useOrgPath, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { Badge, Button, Callout, Card, Field, FormRow, Grid, Modal, NumberInput, Page, PersonName, RadioCards, Select, Stat, StatusPill, Table, TextInput, timeAgo, Toggle, toast } from '../../ui'
import { ACTION_LABEL, ACTION_TONE, DAY, daysText, LOG_CATEGORIES, RetentionTabs, TRIGGER_OPTIONS, TRIGGERS } from './shared'

export function RulesPage() {
  const { items: rules, loading } = useRecords('retention.rule')
  const { items: systems } = useRecords('system')
  const { items: records } = useRecords('retention.record')
  const { items: runs } = useRecords('retention.run')
  const { items: activities } = useRecords('activity')
  const catalog = useCatalog()
  const suggest = useAction('retention', 'suggestRules')
  const navigate = useNavigate()
  const p = useOrgPath()
  const [editing, setEditing] = useState<Rec<any> | 'new' | null>(null)

  const sysMap = useMemo(() => Object.fromEntries(systems.map((s) => [s.id, s])), [systems])
  const now = Date.now()
  const pastFor = (r: Rec<any>) => records.filter((x) => x.data.ruleId === r.id && !x.data.anonymised && !x.data.legalHold && !r.data.legalHold && Date.parse(x.data.eventAt) < now - r.data.retentionDays * DAY).length
  const lastExec = (r: Rec<any>) => runs.filter((x) => x.data.ruleId === r.id && x.data.mode === 'execute').sort((a, b) => String(b.data.runAt).localeCompare(String(a.data.runAt)))[0]
  const withPD = systems.filter((s) => (s.data.dataCategories || []).length && s.data.source !== 'ai_proposed')
  const uncovered = withPD.filter((s) => !rules.some((r) => r.data.systemId === s.id && r.data.status !== 'rejected'))
  const approved = rules.filter((r) => r.data.status === 'approved')
  const pastTotal = approved.reduce((n, r) => n + pastFor(r), 0)
  const deleted90 = runs.filter((x) => x.data.mode === 'execute' && Date.parse(x.data.runAt) > now - 90 * DAY).reduce((n, x) => n + (x.data.deleted || 0) + (x.data.anonymised || 0), 0)
  const sorted = [...rules].sort((a, b) => (a.data.status === 'proposed' ? -1 : 0) - (b.data.status === 'proposed' ? -1 : 0) || String(sysMap[a.data.systemId]?.data?.name || '').localeCompare(String(sysMap[b.data.systemId]?.data?.name || '')))

  const whyUncovered = (s: Rec<any>) => {
    const acts = activities.filter((a) => (a.data.systemIds || []).includes(s.id))
    if (!acts.length) return 'No activity in the register uses this system yet'
    const withDays = acts.find((a) => a.data.retentionDays)
    if (withDays) return `Can be suggested from ${withDays.data.ref} (${daysText(withDays.data.retentionDays)})`
    return `${acts.map((a) => a.data.ref).join(', ')} ${acts.length === 1 ? 'has' : 'have'} no retention period yet`
  }

  return (
    <Page
      title="Retention and deletion"
      subtitle="How long each system keeps personal data, and what happens after. Nothing is deleted without an approved rule and a person's sign-off on each run — and every run leaves a deletion certificate."
      actions={
        <>
          <Button
            icon={Wand2}
            onClick={async () => {
              const r = await suggest()
              toast(r.created ? `${r.created} rule${r.created === 1 ? '' : 's'} suggested from the register — approve them to start` : 'No new rules to suggest from the register', r.created ? 'success' : 'info')
              if (r.gaps?.length) setTimeout(() => toast(`Still missing a retention period: ${r.gaps.join('; ')}`, 'warning'), 400)
            }}
          >
            Suggest rules from the register
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>
            Add rule
          </Button>
        </>
      }
    >
      <RetentionTabs active="rules" />
      <Grid cols={4}>
        <Stat label="Approved rules" value={approved.length} icon={Scale} hint={`${rules.length - approved.length} waiting or rejected`} />
        <Stat label="Systems with personal data and no rule" value={uncovered.length} tone={uncovered.length ? 'warning' : 'success'} icon={Archive} hint={`of ${withPD.length} systems`} />
        <Stat label="Records past retention" value={pastTotal} tone={pastTotal ? 'danger' : 'success'} icon={Clock} hint="Under approved rules" />
        <Stat label="Deleted or anonymised (90 days)" value={deleted90} icon={Trash2} />
      </Grid>

      <Callout tone="info" title="DPDP's one-year floor for logs">
        Logs, traffic data and the personal data in them must be kept for at least one year (DPDP Rules 6(1)(e) and 8(3)) so breaches can be investigated — a log rule shorter than 365 days is refused. CERT-In also expects ICT logs kept in India for 180 days. Everything else follows the shortest period that serves its purpose.
      </Callout>

      <Card title="Rules" padded={false}>
        <Table
          loading={loading}
          rows={sorted}
          onRowClick={(r) => navigate(p(`retention/rule/${r.id}`))}
          empty="No rules yet — press “Suggest rules from the register”."
          columns={[
            {
              key: 'system',
              label: 'System',
              render: (r) => (
                <span className="stack-sm" style={{ gap: 0 }}>
                  <strong>{sysMap[r.data.systemId]?.data?.name || '—'}</strong>
                  <span className="tiny muted">
                    <PersonName id={sysMap[r.data.systemId]?.data?.ownerPersonId} />
                  </span>
                </span>
              ),
              sort: (r) => sysMap[r.data.systemId]?.data?.name,
            },
            {
              key: 'name',
              label: 'What',
              render: (r) => (
                <span className="stack-sm" style={{ gap: 0 }}>
                  <span>{r.data.name}</span>
                  <span className="tiny muted">{labelOf(catalog.dataCategories, r.data.dataCategory)}</span>
                </span>
              ),
            },
            { key: 'retentionDays', label: 'Keep for', width: 170, render: (r) => <span className="small">{daysText(r.data.retentionDays)} {r.data.isLog ? <Badge size="sm" tone="info">log · 1-year floor</Badge> : null}<br /><span className="muted">{TRIGGERS[r.data.trigger] || ''}</span></span> },
            { key: 'action', label: 'Then', width: 100, render: (r) => <Badge tone={ACTION_TONE[r.data.action]}>{ACTION_LABEL[r.data.action]}</Badge> },
            { key: 'status', label: 'Status', width: 120, render: (r) => <span className="stack-sm" style={{ gap: 2 }}><StatusPill status={r.data.status === 'proposed' ? 'pending' : r.data.status} label={r.data.status === 'proposed' ? 'Needs approval' : undefined} />{r.data.legalHold && <Badge size="sm" tone="warning">Legal hold</Badge>}</span> },
            { key: 'past', label: 'Past retention', width: 110, sort: (r) => pastFor(r), render: (r) => { const n = pastFor(r); return n ? <Badge tone="danger">{n} record{n === 1 ? '' : 's'}</Badge> : <span className="small muted">None</span> } },
            { key: 'lastRun', label: 'Last run', width: 110, render: (r) => { const x = lastExec(r); return x ? <span className="small">{timeAgo(x.data.runAt)}</span> : <span className="small muted">Never</span> } },
          ]}
        />
      </Card>

      {uncovered.length > 0 && (
        <Card title="Systems that hold personal data but have no rule" subtitle="Each needs a rule before Phase 4 can close.">
          <div className="stack-sm">
            {uncovered.map((s) => (
              <div key={s.id} className="row-between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span>
                  <strong>{s.data.name}</strong> <span className="muted">· {(s.data.dataCategories || []).map((c: string) => labelOf(catalog.dataCategories, c).split(' (')[0]).join(', ')}</span>
                </span>
                <span className="muted">{whyUncovered(s)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {editing && <RuleEditor rule={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(id) => navigate(p(`retention/rule/${id}`))} />}
    </Page>
  )
}

export function RuleEditor({ rule, onClose, onSaved }: { rule: Rec<any> | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const { items: systems } = useRecords('system')
  const catalog = useCatalog()
  const save = useAction('retention', 'saveRule')
  const [f, setF] = useState<any>(() => ({ systemId: '', name: '', dataCategory: '', retentionDays: 365, trigger: 'from_collection', action: 'delete', legalHold: false, legalHoldReason: '', ...(rule?.data || {}) }))
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }))
  const sys = systems.find((s) => s.id === f.systemId)
  const cats = catalog.dataCategories.map((c: any) => ({ value: c.key, label: c.label, hint: (sys?.data?.dataCategories || []).includes(c.key) ? 'In this system' : undefined }))
  const sortedCats = [...cats].sort((a, b) => Number(!!b.hint) - Number(!!a.hint))
  const isLog = LOG_CATEGORIES.includes(f.dataCategory)
  const tooShort = isLog && Number(f.retentionDays) < 365
  return (
    <Modal
      open
      onClose={onClose}
      width={640}
      title={rule ? 'Edit retention rule' : 'Add a retention rule'}
      subtitle={rule ? 'Changing how long or what happens needs approval again.' : 'New rules start as "needs approval".'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={async () => {
              const r = await save({ ...(rule ? { id: rule.id } : {}), systemId: f.systemId, name: f.name, dataCategory: f.dataCategory, retentionDays: f.retentionDays, trigger: f.trigger, action: f.action, legalHold: f.legalHold, legalHoldReason: f.legalHoldReason })
              toast(r.data.status === 'approved' ? 'Rule saved' : 'Rule saved — it needs approval before anything is deleted', 'success')
              onClose()
              if (!rule) onSaved?.(r.id)
            }}
          >
            Save rule
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="System" required>
            <Select value={f.systemId} onChange={(v) => set('systemId', v)} options={systems.map((s) => ({ value: s.id, label: s.data.name }))} placeholder="Choose a system…" />
          </Field>
          <Field label="Data" required>
            <Select value={f.dataCategory} onChange={(v) => set('dataCategory', v)} options={sortedCats} placeholder="Choose the data…" />
          </Field>
        </FormRow>
        <Field label="Name" hint="Leave empty to name it after the data and system.">
          <TextInput value={f.name} onChange={(v) => set('name', v)} placeholder="e.g. Cycle logs of closed accounts" />
        </Field>
        <FormRow cols={2}>
          <Field label="Keep for (days)" hint={daysText(Number(f.retentionDays) || 0)} error={tooShort ? 'Logs must be kept at least 365 days (DPDP one-year floor)' : undefined}>
            <NumberInput value={f.retentionDays} onChange={(v) => set('retentionDays', v)} min={1} suffix="days" />
          </Field>
          <Field label="The clock starts">
            <Select value={f.trigger} onChange={(v) => set('trigger', v)} options={TRIGGER_OPTIONS} allowEmpty={false} />
          </Field>
        </FormRow>
        <Field label="Then">
          <RadioCards
            value={f.action}
            onChange={(v) => set('action', v)}
            cols={3}
            options={[
              { value: 'delete', label: 'Delete', hint: 'Removed for good, with a certificate' },
              { value: 'anonymise', label: 'Anonymise', hint: 'Identifiers removed, statistics kept' },
              { value: 'review', label: 'Review', hint: 'A person decides record by record' },
            ]}
          />
        </Field>
        <Toggle checked={!!f.legalHold} onChange={(v) => set('legalHold', v)} label="Legal hold" hint="Overrides the rule: nothing is deleted while a claim, complaint or investigation is open." />
        {f.legalHold && (
          <Field label="Why the hold applies" required>
            <TextInput value={f.legalHoldReason} onChange={(v) => set('legalHoldReason', v)} placeholder="e.g. Consumer complaint CC-2026-114" />
          </Field>
        )}
        {tooShort && (
          <Callout tone="danger" title="Too short for logs">
            DPDP needs logs and the personal data in them kept for at least one year, to detect and investigate unauthorised access. Saving will be refused below 365 days.
          </Callout>
        )}
      </div>
    </Modal>
  )
}
