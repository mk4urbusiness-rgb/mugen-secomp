import { FileText, Layers, Network, Plus, Signature } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { runAction, useAction, useCatalog, useOrgPath, useRecords } from '../../api'
import { Button, Card, DateInput, Field, FormRow, Grid, Modal, NumberInput, Page, ProgressBar, SearchInput, Select, Stat, Table, Tabs, TextArea, TextInput, Toolbar, fmtDate, toast } from '../../ui'
import { DpaPill, TierBadge, VxStyles } from '../vendors/shared'
import { countryName } from '../vendors/rules'
import { flowCoverage, KIND_LONG } from './rules'
import { ContractStatus, KindBadge, RenewalBadge } from './shared'

const TABS: Array<{ key: string; label: string; kinds: string[] | null }> = [
  { key: 'all', label: 'All', kinds: null },
  { key: 'dpa', label: 'DPAs', kinds: ['dpa'] },
  { key: 'transfer', label: 'Transfer clauses', kinds: ['scc', 'idta', 'uk_addendum', 'intra_group'] },
  { key: 'msa', label: 'MSAs', kinds: ['msa'] },
  { key: 'other', label: 'Other', kinds: ['other'] },
]

export function ContractRegister() {
  const { items: contracts, loading } = useRecords('contracts.contract')
  const { items: vendors } = useRecords('vendor')
  const { items: flows } = useRecords('flow')
  const catalog = useCatalog()
  const nav = useNavigate()
  const p = useOrgPath()
  const [tab, setTab] = useState('all')
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const vById = useMemo(() => new Map(vendors.map((v) => [v.id, v])), [vendors])

  const procs = vendors.filter((v) => ['processor', 'sub_processor'].includes(v.data.role) && v.data.personalData !== false && v.data.tier !== '3' && v.data.dpaStatus !== 'not_required' && v.data.status !== 'offboarded')
  const missing = procs.filter((v) => v.data.dpaStatus !== 'signed').sort((a, b) => String(a.data.tier).localeCompare(String(b.data.tier)))
  const needing = flows.map((f) => ({ f, cov: flowCoverage(f, contracts, catalog) })).filter((x) => x.cov.needs)
  const uncovered = needing.filter((x) => !x.cov.coveredBy)
  const in90 = contracts.filter((c) => c.data.status === 'signed' && c.data.expiryDate && new Date(c.data.expiryDate).getTime() - Date.now() <= 90 * 86400000 && new Date(c.data.expiryDate).getTime() >= Date.now())

  const kinds = TABS.find((t) => t.key === tab)?.kinds
  const shown = contracts.filter((c) => (!kinds || kinds.includes(c.data.kind)) && (!q || [c.data.title, c.data.counterpartyName].some((x) => String(x || '').toLowerCase().includes(q.toLowerCase()))))

  async function startDpa(v: any) {
    if (v.data.dpaContractId) return nav(p(`contracts/${v.data.dpaContractId}`))
    const c = await runAction('contracts', 'startDpa', { vendorId: v.id })
    toast(`Draft DPA for ${v.data.name} started from your template`, 'success')
    nav(p(`contracts/${c.id}`))
  }

  return (
    <Page
      title="Contracts"
      subtitle="DPAs, transfer clauses and other agreements — who signed what, and when it needs renewing."
      actions={
        <>
          <Button icon={Network} to={p('contracts/intragroup')}>
            Intra-group agreement
          </Button>
          <Button icon={Layers} to={p('contracts/scc')}>
            SCC assembler
          </Button>
          <Button icon={Plus} variant="primary" onClick={() => setCreating(true)}>
            New contract
          </Button>
        </>
      }
    >
      <VxStyles />
      <Grid cols={4}>
        <Stat label="Contracts" value={contracts.length} icon={FileText} hint={`${contracts.filter((c) => c.data.status === 'signed').length} signed`} />
        <Stat label="Processors with a signed DPA" value={procs.length ? Math.round((100 * (procs.length - missing.length)) / procs.length) : 0} unit="%" tone={missing.length ? 'danger' : 'success'} hint={`${procs.length - missing.length} of ${procs.length}`} />
        <Stat label="Transfers covered by clauses" value={`${needing.length - uncovered.length}/${needing.length}`} tone={uncovered.length ? 'warning' : 'success'} hint="EU/UK data to countries without adequacy" to={p('contracts/scc')} />
        <Stat label="Ending in 90 days" value={in90.length} tone={in90.length ? 'warning' : undefined} hint={`${contracts.filter((c) => ['in_review', 'negotiating', 'sent_for_signature'].includes(c.data.status)).length} in review or out for signature`} />
      </Grid>

      <Grid cols={2} className="mt-16">
        <Card title="DPA coverage" icon={Signature} subtitle="Every processor that handles personal data needs a signed DPA (GDPR Art. 28, DPDP s.8(2)).">
          <ProgressBar value={procs.length - missing.length} max={procs.length || 1} tone={missing.length ? 'warning' : 'success'} label={`${procs.length - missing.length} of ${procs.length} processors signed`} />
          <div className="stack-sm mt-16">
            {missing.length === 0 && <div className="muted small">All processors have a signed DPA.</div>}
            {missing.map((v) => (
              <div key={v.id} className="row row-between" style={{ gap: 8 }}>
                <div className="row gap-4" style={{ minWidth: 0 }}>
                  <TierBadge tier={v.data.tier} size="sm" />
                  <span className="small strong clickable" onClick={() => nav(p(`vendors/${v.id}`))}>
                    {v.data.name}
                  </span>
                </div>
                <div className="row gap-4">
                  <DpaPill status={v.data.dpaStatus} />
                  <Button size="sm" onClick={() => startDpa(v)}>
                    {v.data.dpaContractId ? 'Open DPA' : 'Start DPA'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Transfer clauses" icon={Layers} subtitle="EU or UK data going to a country without adequacy needs SCCs (or the IDTA for UK data).">
          <ProgressBar value={needing.length - uncovered.length} max={needing.length || 1} tone={uncovered.length ? 'warning' : 'success'} label={`${needing.length - uncovered.length} of ${needing.length} transfers covered`} />
          <div className="stack-sm mt-16">
            {needing.length === 0 && <div className="muted small">No transfers from the EU or UK need clauses.</div>}
            {needing.map(({ f, cov }) => (
              <div key={f.id} className="row row-between" style={{ gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div className="small strong">
                    {f.data.sourceLabel} → {f.data.destLabel}
                  </div>
                  <div className="muted tiny">
                    {countryName(catalog, f.data.sourceCountry)} → {countryName(catalog, f.data.destCountry)}
                  </div>
                </div>
                {cov.coveredBy ? (
                  <Button size="sm" variant="ghost" onClick={() => nav(p(`contracts/${cov.coveredBy!.id}`))}>
                    Signed ✓
                  </Button>
                ) : cov.pending ? (
                  <Button size="sm" onClick={() => nav(p(`contracts/${cov.pending!.id}`))}>
                    Draft — open
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => nav(p(`contracts/scc?flow=${f.id}`))}>
                    Assemble SCCs
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      </Grid>

      <Toolbar className="mt-16" right={<SearchInput value={q} onChange={setQ} placeholder="Search contracts…" />}>
        <Tabs variant="pills" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: t.kinds ? contracts.filter((c) => t.kinds!.includes(c.data.kind)).length : contracts.length }))} />
      </Toolbar>
      <Table
        loading={loading}
        rows={shown}
        onRowClick={(c) => nav(p(`contracts/${c.id}`))}
        empty="No contracts here yet."
        columns={[
          {
            key: 'title',
            label: 'Contract',
            sort: (c: any) => c.data.title,
            render: (c: any) => (
              <div style={{ maxWidth: 380 }}>
                <div className="strong">{c.data.title}</div>
                <div className="row gap-4" style={{ marginTop: 4 }}>
                  <KindBadge kind={c.data.kind} module={c.data.sccModule} />
                  {c.data.kind === 'dpa' && c.data.playbook && (
                    <span className="muted tiny" style={{ color: c.data.playbook.missing ? 'var(--danger)' : undefined }}>
                      Playbook {c.data.playbook.present}/{c.data.playbook.present + c.data.playbook.missing}
                      {c.data.playbook.missing ? ` · ${c.data.playbook.missing} missing` : ' · complete'}
                    </span>
                  )}
                </div>
              </div>
            ),
          },
          {
            key: 'cp',
            label: 'Counterparty',
            sort: (c: any) => c.data.counterpartyName,
            render: (c: any) => {
              const v = c.data.counterpartyVendorId ? vById.get(c.data.counterpartyVendorId) : null
              return <span className="small">{v?.data?.name || c.data.counterpartyName || '—'}</span>
            },
          },
          { key: 'status', label: 'Status', width: 140, sort: (c: any) => c.data.status, render: (c: any) => <ContractStatus status={c.data.status} /> },
          { key: 'eff', label: 'Effective', width: 120, sort: (c: any) => c.data.effectiveDate || '', render: (c: any) => <span className="small">{c.data.effectiveDate ? fmtDate(c.data.effectiveDate) : '—'}</span> },
          {
            key: 'exp',
            label: 'Ends',
            width: 200,
            sort: (c: any) => c.data.expiryDate || 'z',
            render: (c: any) => (
              <div>
                <div className="small">{c.data.expiryDate ? fmtDate(c.data.expiryDate) : 'No end date'}</div>
                <RenewalBadge c={c.data} />
              </div>
            ),
          },
          {
            key: 'sig',
            label: 'Signatures',
            width: 110,
            sort: false,
            render: (c: any) => {
              const s = c.data.signers || []
              if (!s.length) return <span className="muted small">{c.data.status === 'signed' ? 'On file' : '—'}</span>
              return (
                <span className="small">
                  {s.filter((x: any) => x.signedAt).length} of {s.length}
                </span>
              )
            },
          },
        ]}
      />
      <NewContractModal open={creating} onClose={() => setCreating(false)} vendors={vendors} onCreated={(id) => nav(p(`contracts/${id}`))} />
    </Page>
  )
}

function NewContractModal({ open, onClose, vendors, onCreated }: { open: boolean; onClose: () => void; vendors: any[]; onCreated: (id: string) => void }) {
  const create = useAction('contracts', 'create')
  const blank = { kind: 'dpa', title: '', counterpartyVendorId: '', counterpartyName: '', effectiveDate: '', expiryDate: '', renewalNoticeDays: 60, text: '' }
  const [f, setF] = useState<any>(blank)
  const set = (k: string) => (v: any) => setF((x: any) => ({ ...x, [k]: v }))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New contract"
      subtitle="Paste the text now or later — the playbook check runs as soon as there is text."
      width={680}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!f.counterpartyVendorId && !f.counterpartyName.trim()}
            onClick={async () => {
              const c = await create(f)
              toast(c.data.playbook ? `Saved — playbook found ${c.data.playbook.present} of ${c.data.playbook.present + c.data.playbook.missing} clauses` : 'Contract saved', 'success')
              setF(blank)
              onClose()
              onCreated(c.id)
            }}
          >
            Save contract
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormRow cols={2}>
          <Field label="Kind">
            <Select value={f.kind} onChange={set('kind')} options={Object.entries(KIND_LONG).map(([value, label]) => ({ value, label }))} allowEmpty={false} />
          </Field>
          <Field label="Vendor">
            <Select value={f.counterpartyVendorId} onChange={set('counterpartyVendorId')} options={vendors.map((v) => ({ value: v.id, label: v.data.name }))} placeholder="Not a vendor" />
          </Field>
        </FormRow>
        {!f.counterpartyVendorId && (
          <Field label="Counterparty name">
            <TextInput value={f.counterpartyName} onChange={set('counterpartyName')} placeholder="e.g. Pune University Hospital" />
          </Field>
        )}
        <Field label="Title" hint="Leave empty to name it automatically.">
          <TextInput value={f.title} onChange={set('title')} />
        </Field>
        <FormRow cols={3}>
          <Field label="Effective">
            <DateInput value={f.effectiveDate} onChange={set('effectiveDate')} />
          </Field>
          <Field label="Ends">
            <DateInput value={f.expiryDate} onChange={set('expiryDate')} />
          </Field>
          <Field label="Notice period">
            <NumberInput value={f.renewalNoticeDays} onChange={set('renewalNoticeDays')} min={0} suffix="days" />
          </Field>
        </FormRow>
        <Field label="Contract text (optional)">
          <TextArea value={f.text} onChange={set('text')} rows={6} mono placeholder="Paste the DPA or MSA text here…" />
        </Field>
      </div>
    </Modal>
  )
}
