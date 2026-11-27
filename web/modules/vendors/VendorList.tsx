import { Download, Plus, RefreshCw, Truck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Field, FormRow, Grid, Modal, MultiSelect, Page, SearchInput, Select, Stat, Table, Tabs, Tag, TextInput, Toggle, Toolbar, fmtDate, toast } from '../../ui'
import { BAND_LABEL, catLabel, computeTier, countryName, isSpecialCat, nextReassessment, ROLE_LABEL, TIER_CADENCE_LABEL } from './rules'
import { AssessmentPill, csvCell, DecisionPill, downloadText, DpaPill, dueTone, relDays, TierBadge, useSpine, VxStyles } from './shared'

export function VendorList() {
  const { items: vendors, loading } = useRecords('vendor')
  const { items: assessments } = useRecords('vendors.assessment')
  const { spine } = useSpine()
  const catalog = useCatalog()
  const nav = useNavigate()
  const p = useOrgPath()
  const retier = useAction('vendors', 'retier')
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('all')
  const [adding, setAdding] = useState(false)

  const rows = useMemo(
    () =>
      vendors.map((v) => {
        const t = computeTier(v, spine, catalog)
        const mine = assessments.filter((a) => a.data.vendorId === v.id)
        const reviewed = mine.filter((a) => a.data.status === 'reviewed' && a.data.reviewedAt).sort((a, b) => String(b.data.reviewedAt).localeCompare(String(a.data.reviewedAt)))[0]
        const open = mine.find((a) => ['draft', 'sent', 'in_progress', 'submitted'].includes(a.data.status))
        const lastAt = reviewed?.data.reviewedAt || v.data.lastAssessedAt || null
        const tier = v.data.tier || t.tier
        return { id: v.id, v, t, tier, reviewed, open, lastAt, next: nextReassessment(tier, lastAt) }
      }),
    [vendors, assessments, spine, catalog],
  )
  const active = rows.filter((r) => r.v.data.status !== 'offboarded')
  const t1 = active.filter((r) => r.tier === '1')
  const t1done = t1.filter((r) => r.next && new Date(r.next).getTime() > Date.now())
  const procs = active.filter((r) => ['processor', 'sub_processor'].includes(r.v.data.role) && r.v.data.dpaStatus !== 'not_required' && r.tier !== '3')
  const signed = procs.filter((r) => r.v.data.dpaStatus === 'signed')
  const mismatched = rows.filter((r) => r.v.data.tier && r.v.data.tier !== r.t.tier)

  const shown = rows.filter((r) => {
    if (tab !== 'all' && r.tier !== tab) return false
    if (!q) return true
    const s = q.toLowerCase()
    return [r.v.data.name, r.v.data.services, countryName(catalog, r.v.data.country)].some((x) => String(x || '').toLowerCase().includes(s))
  })

  async function recalc() {
    const res = await retier({})
    const n = res?.changed?.length || 0
    toast(n ? `${n} tier${n === 1 ? '' : 's'} changed: ${res.changed.map((c: any) => `${c.name} → Tier ${c.tier}`).join(', ')}` : 'All tiers already match the rules', n ? 'success' : 'info')
  }

  function exportCsv() {
    const head = ['Vendor', 'Services', 'Country', 'Role', 'Tier', 'Tier reason', 'DPA', 'Last assessment', 'Next reassessment', 'Decision', 'Residual risk']
    const lines = rows.map((r) =>
      [r.v.data.name, r.v.data.services, countryName(catalog, r.v.data.country), ROLE_LABEL[r.v.data.role] || r.v.data.role, r.tier, r.t.summary, r.v.data.dpaStatus, r.lastAt ? fmtDate(r.lastAt) : '', r.next ? fmtDate(r.next) : '', r.v.data.decision || '', r.v.data.residualRisk || '']
        .map(csvCell)
        .join(','),
    )
    downloadText('vendor-register.csv', [head.join(','), ...lines].join('\n'), 'text/csv')
    toast('Vendor register downloaded', 'success')
  }

  return (
    <Page
      title="Vendors"
      subtitle="Every supplier that touches personal data — its tier, its paperwork and when it is next checked."
      actions={
        <>
          <Button icon={Download} variant="ghost" onClick={exportCsv}>
            Export CSV
          </Button>
          <Button icon={RefreshCw} onClick={recalc}>
            Recalculate tiers
          </Button>
          <Button icon={Plus} variant="primary" onClick={() => setAdding(true)}>
            Add vendor
          </Button>
        </>
      }
    >
      <VxStyles />
      <Grid cols={4}>
        <Stat label="Vendors" value={active.length} icon={Truck} hint={`${t1.length} Tier 1 · ${active.filter((r) => r.tier === '2').length} Tier 2 · ${active.filter((r) => r.tier === '3').length} Tier 3`} />
        <Stat label="Tier 1 assessed" value={t1.length ? Math.round((100 * t1done.length) / t1.length) : 0} unit="%" tone={t1done.length === t1.length ? 'success' : 'warning'} hint={`${t1done.length} of ${t1.length} reviewed and up to date`} />
        <Stat label="Processors with a signed DPA" value={procs.length ? Math.round((100 * signed.length) / procs.length) : 0} unit="%" tone={signed.length === procs.length ? 'success' : 'danger'} hint={`${signed.length} of ${procs.length}`} to={p('contracts')} />
        <Stat label="Questionnaires out" value={assessments.filter((a) => ['sent', 'in_progress'].includes(a.data.status)).length} hint={`${assessments.filter((a) => a.data.status === 'submitted').length} answered, waiting for review`} />
      </Grid>

      <Callout tone="info" title="How tiers work" className="mt-16">
        Tier 1 if the vendor handles special or children&apos;s data, covers more than 100,000 people, has access to production systems, or receives data in a country without adequacy. Tier 3 if it handles no personal data.
        Everyone else is Tier 2. Tier 1 is reassessed {TIER_CADENCE_LABEL['1']}, Tier 2 {TIER_CADENCE_LABEL['2']}, Tier 3 {TIER_CADENCE_LABEL['3']}.
      </Callout>
      {mismatched.length > 0 && (
        <Callout tone="warning" className="mt-8" action={<Button size="sm" onClick={recalc}>Recalculate</Button>}>
          {mismatched.length} vendor{mismatched.length === 1 ? '' : 's'} have a stored tier that no longer matches the rules: {mismatched.map((r) => `${r.v.data.name} (Tier ${r.v.data.tier} → ${r.t.tier})`).join(', ')}.
        </Callout>
      )}

      <Toolbar className="mt-16" right={<SearchInput value={q} onChange={setQ} placeholder="Search vendors…" />}>
        <Tabs
          variant="pills"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'all', label: 'All', count: rows.length },
            { key: '1', label: 'Tier 1', count: rows.filter((r) => r.tier === '1').length },
            { key: '2', label: 'Tier 2', count: rows.filter((r) => r.tier === '2').length },
            { key: '3', label: 'Tier 3', count: rows.filter((r) => r.tier === '3').length },
          ]}
        />
      </Toolbar>

      <Table
        loading={loading}
        rows={shown}
        rowKey={(r) => r.id}
        onRowClick={(r) => nav(p(`vendors/${r.id}`))}
        empty="No vendors match."
        columns={[
          {
            key: 'name',
            label: 'Vendor',
            sort: (r) => r.v.data.name,
            render: (r) => (
              <div style={{ maxWidth: 250 }}>
                <div className="strong">
                  {r.v.data.name}
                  {r.v.data.role && r.v.data.role !== 'processor' && (
                    <>
                      {' '}
                      <Badge size="sm">{ROLE_LABEL[r.v.data.role] || r.v.data.role}</Badge>
                    </>
                  )}
                </div>
                <div className="muted small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.v.data.services}>
                  {countryName(catalog, r.v.data.country)} · {r.v.data.services || '—'}
                </div>
              </div>
            ),
          },
          { key: 'tier', label: 'Tier', width: 80, sort: (r) => r.tier, render: (r) => <TierBadge tier={r.tier} /> },
          {
            key: 'touches',
            label: 'Data it touches',
            sort: false,
            render: (r) => {
              const cats = r.t.facts.dataCategories
              if (!cats.length) return <span className="muted small">{r.t.facts.personalData ? 'Personal data (not mapped yet)' : 'No personal data'}</span>
              const sorted = [...cats].sort((a, b) => Number(isSpecialCat(catalog, b)) - Number(isSpecialCat(catalog, a)))
              return (
                <div className="row row-wrap gap-4" style={{ maxWidth: 250 }}>
                  {sorted.slice(0, 2).map((c) => (
                    <Tag key={c} tone={isSpecialCat(catalog, c) ? 'danger' : undefined}>
                      {catLabel(catalog, c)}
                    </Tag>
                  ))}
                  {sorted.length > 2 && <span className="muted tiny">+{sorted.length - 2} more</span>}
                  {r.t.facts.activities.length > 0 && (
                    <span className="muted tiny">
                      · {r.t.facts.activities.length > 2 ? `${r.t.facts.activities.length} activities` : r.t.facts.activities.map((a: any) => a.data.ref).join(', ')}
                    </span>
                  )}
                </div>
              )
            },
          },
          { key: 'dpa', label: 'DPA', width: 110, sort: (r) => r.v.data.dpaStatus, render: (r) => <DpaPill status={r.v.data.dpaStatus} /> },
          {
            key: 'assess',
            label: 'Assessment',
            width: 170,
            sort: (r) => r.next || (r.open ? 'y' : 'z'),
            render: (r) =>
              r.open ? (
                <div>
                  <AssessmentPill status={r.open.data.status} />
                  {r.open.data.dueAt && r.open.data.status !== 'submitted' && (
                    <div className="tiny" style={{ color: dueTone(r.open.data.dueAt, 3) === 'danger' ? 'var(--danger)' : 'var(--muted)' }}>
                      answers due {relDays(r.open.data.dueAt)}
                    </div>
                  )}
                </div>
              ) : r.lastAt ? (
                <div>
                  <div className="small">Reviewed {fmtDate(r.lastAt)}</div>
                  {r.next && (
                    <Badge size="sm" tone={dueTone(r.next)}>
                      next {relDays(r.next)}
                    </Badge>
                  )}
                </div>
              ) : (
                <span className="muted small">Never assessed</span>
              ),
          },
          { key: 'decision', label: 'Decision', width: 120, sort: (r) => r.v.data.decision || '', render: (r) => (r.v.data.decision ? <DecisionPill decision={r.v.data.decision} /> : <span className="muted small">—</span>) },
        ]}
      />
      <AddVendorModal open={adding} onClose={() => setAdding(false)} onCreated={(id) => nav(p(`vendors/${id}`))} />
    </Page>
  )
}

function AddVendorModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const catalog = useCatalog()
  const add = useAction('vendors', 'addVendor')
  const [f, setF] = useState<any>({ name: '', services: '', country: 'IN', role: 'processor', contactName: '', contactEmail: '', website: '', personalData: true, productionAccess: false, dataCategories: [], peopleBand: '' })
  const set = (k: string) => (v: any) => setF((x: any) => ({ ...x, [k]: v }))
  async function save() {
    const v = await add(f)
    toast(`${v.data.name} added as Tier ${v.data.tier}`, 'success')
    onClose()
    onCreated(v.id)
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a vendor"
      subtitle="The tier is worked out from these facts by the rules."
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={!f.name.trim()}>
            Add vendor
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="Name" required>
            <TextInput value={f.name} onChange={set('name')} placeholder="e.g. ChatReach Messaging Pte Ltd" autoFocus />
          </Field>
          <Field label="What they do for us">
            <TextInput value={f.services} onChange={set('services')} placeholder="e.g. WhatsApp campaigns" />
          </Field>
        </FormRow>
        <FormRow cols={3}>
          <Field label="Country">
            <Select value={f.country} onChange={set('country')} options={(catalog.countries || []).map((c: any) => ({ value: c.code, label: c.name }))} allowEmpty={false} />
          </Field>
          <Field label="Role">
            <Select value={f.role} onChange={set('role')} options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} allowEmpty={false} />
          </Field>
          <Field label="How many people">
            <Select value={f.peopleBand} onChange={set('peopleBand')} options={Object.entries(BAND_LABEL).map(([value, label]) => ({ value, label }))} placeholder="Not sure" />
          </Field>
        </FormRow>
        <FormRow cols={2}>
          <Field label="Contact name">
            <TextInput value={f.contactName} onChange={set('contactName')} />
          </Field>
          <Field label="Contact email">
            <TextInput value={f.contactEmail} onChange={set('contactEmail')} type="email" />
          </Field>
        </FormRow>
        <Field label="Kinds of personal data it will handle" hint="Special categories (health, biometrics …) make it Tier 1.">
          <MultiSelect value={f.dataCategories} onChange={set('dataCategories')} options={(catalog.dataCategories || []).map((c: any) => ({ value: c.key, label: catLabel(catalog, c.key) }))} />
        </Field>
        <FormRow cols={2}>
          <Toggle checked={f.personalData} onChange={set('personalData')} label="Handles personal data" hint="Off = Tier 3, no DPA needed." />
          <Toggle checked={f.productionAccess} onChange={set('productionAccess')} label="Has access to our production systems" hint="On = Tier 1." />
        </FormRow>
      </div>
    </Modal>
  )
}
