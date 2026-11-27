// Flows building blocks shared by the flows pages and the ROPA activity page.
import { ArrowRight, Pencil, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { runAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Checkbox, ConfirmButton, EmptyState, Field, FormRow, Modal, MultiSelect, Select, Table, TextArea, TextInput, toast } from '../../ui'
import { assessFlow, countryName, MECHANISM_SHORT, MECHANISMS, OUTCOME_LABEL, OUTCOME_SHORT, OUTCOME_TONE } from './engine'
import type { FlowAssessment } from './engine'

export function OutcomeBadge({ outcome, size }: { outcome: string; size?: 'sm' | 'md' }) {
  return (
    <Badge tone={OUTCOME_TONE[outcome] || 'neutral'} size={size}>
      {OUTCOME_LABEL[outcome] || outcome}
    </Badge>
  )
}

export function RegimeBadges({ a }: { a: FlowAssessment }) {
  return (
    <div className="row-wrap" style={{ gap: 4 }}>
      {a.regimes.map((r, i) => (
        <Badge key={i} tone={OUTCOME_TONE[r.outcome]} size="sm" title={r.reasons.join(' ')}>
          {r.label}: {OUTCOME_SHORT[r.outcome]}
        </Badge>
      ))}
    </div>
  )
}

/** Everything needed to judge flows on the client with the same engine the server uses. */
export function useFlowData() {
  const catalog = useCatalog()
  const { org } = useOrg()
  const { items: flows, loading } = useRecords('flow')
  const { items: tias } = useRecords('flows.tia')
  const { items: systems } = useRecords('system')
  const { items: vendors } = useRecords('vendor')
  const { items: entities } = useRecords('entity')
  const { items: activities } = useRecords('activity')
  const sector = org?.data?.sector
  const tiaFor = useMemo(() => {
    const m = new Map<string, any>()
    for (const t of tias) for (const id of t.data.flowIds || []) if (!m.has(id) || t.data.status === 'concluded') m.set(id, t)
    return m
  }, [tias])
  const assess = (f: any): FlowAssessment => assessFlow(f.data || f, { countries: catalog.countries, localisationRules: catalog.localisationRules, sector, tiaConcluded: f.id ? tiaFor.get(f.id)?.data?.status === 'concluded' : false })
  const actMap = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities])
  return { catalog, flows, tias, systems, vendors, entities, activities, actMap, tiaFor, assess, loading, cname: (c: string) => countryName(catalog.countries, c) }
}

export function countryOptions(catalog: any) {
  return [...(catalog.countries || [])].sort((a: any, b: any) => a.name.localeCompare(b.name)).map((c: any) => ({ value: c.code, label: c.name }))
}

const END_TYPES = [
  { value: 'system', label: 'A system' },
  { value: 'vendor', label: 'A vendor' },
  { value: 'entity', label: 'One of our entities' },
  { value: 'external', label: 'Something else (people, devices, a partner)' },
]

const EMPTY_FLOW = { activityId: '', sourceType: 'system', sourceId: '', sourceLabel: '', sourceCountry: '', destType: 'vendor', destId: '', destLabel: '', destCountry: '', dataCategories: [], mechanism: 'none', description: '', localCopy: false, contractRef: '' }

/** Add or edit a flow. Countries are required — the app never guesses them. */
export function FlowEditor({ open, onClose, flow, activityId }: { open: boolean; onClose: () => void; flow?: any; activityId?: string }) {
  const D = useFlowData()
  const [f, setF] = useState<any>(() => ({ ...EMPTY_FLOW, activityId: activityId || '', ...(flow?.data || {}) }))
  const [key, setKey] = useState(flow?.id || 'new')
  if ((flow?.id || 'new') !== key) {
    setKey(flow?.id || 'new')
    setF({ ...EMPTY_FLOW, activityId: activityId || '', ...(flow?.data || {}) })
  }
  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: v }))
  const pick = (side: 'source' | 'dest', id: string) => {
    const type = f[`${side}Type`]
    const list = type === 'system' ? D.systems : type === 'vendor' ? D.vendors : D.entities
    const r: any = list.find((x: any) => x.id === id)
    setF((s: any) => ({ ...s, [`${side}Id`]: id, [`${side}Label`]: r?.data?.name || '' }))
  }
  const optionsFor = (type: string) => (type === 'system' ? D.systems : type === 'vendor' ? D.vendors : type === 'entity' ? D.entities : []).map((r: any) => ({ value: r.id, label: `${r.data.name}${r.data.country ? ` (${D.cname(r.data.country)})` : ''}` }))
  const inventoryCountry = (side: 'source' | 'dest') => {
    const id = f[`${side}Id`]
    const r: any = [...D.systems, ...D.vendors, ...D.entities].find((x: any) => x.id === id)
    return r?.data?.country || ''
  }
  const preview = f.sourceCountry && f.destCountry ? D.assess({ id: flow?.id, data: f }) : null
  const save = async () => {
    await runAction('flows', 'saveFlow', { ...f, id: flow?.id })
    toast(flow ? 'Flow updated and re-checked' : 'Flow added and checked against the rules')
    onClose()
  }
  const countries = countryOptions(D.catalog)
  const end = (side: 'source' | 'dest', title: string) => {
    const hint = inventoryCountry(side)
    return (
      <div className="stack-sm" style={{ flex: 1, minWidth: 220 }}>
        <div className="strong small">{title}</div>
        <Select value={f[`${side}Type`]} onChange={(v) => setF((s: any) => ({ ...s, [`${side}Type`]: v, [`${side}Id`]: '', [`${side}Label`]: '' }))} options={END_TYPES} allowEmpty={false} />
        {f[`${side}Type`] !== 'external' && <Select value={f[`${side}Id`]} onChange={(v) => pick(side, v)} options={optionsFor(f[`${side}Type`])} placeholder="Choose…" />}
        <TextInput value={f[`${side}Label`]} onChange={(v) => set(`${side}Label`, v)} placeholder={f[`${side}Type`] === 'external' ? 'e.g. App on EU users’ phones' : 'Label shown on the map'} />
        <Field label="Country" required hint={hint && hint !== f[`${side}Country`] ? <span>Inventory says {D.cname(hint)} — <a className="clickable" onClick={() => set(`${side}Country`, hint)}>use it</a></span> : undefined}>
          <Select value={f[`${side}Country`]} onChange={(v) => set(`${side}Country`, v)} options={countries} placeholder="Choose a country…" />
        </Field>
      </div>
    )
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={760}
      title={flow ? 'Edit data flow' : 'Add a data flow'}
      subtitle="Where personal data starts and where it ends up. Both countries are required — the app never guesses a country."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={!f.sourceCountry || !f.destCountry || !f.sourceLabel || !f.destLabel}>
            {flow ? 'Save flow' : 'Add flow'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Processing activity">
          <Select value={f.activityId} onChange={(v) => set('activityId', v)} options={D.activities.map((a: any) => ({ value: a.id, label: `${a.data.ref || ''} ${a.data.name}` }))} placeholder="Not linked to an activity" />
        </Field>
        <div className="row" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {end('source', 'From')}
          <div style={{ paddingTop: 30 }} className="muted">
            <ArrowRight size={18} />
          </div>
          {end('dest', 'To')}
        </div>
        <Field label="Kinds of data">
          <MultiSelect value={f.dataCategories} onChange={(v) => set('dataCategories', v)} options={D.catalog.dataCategories} />
        </Field>
        <FormRow cols={2}>
          <Field label="Transfer mechanism" hint="Only matters when the countries differ.">
            <Select value={f.mechanism} onChange={(v) => set('mechanism', v)} options={MECHANISMS} allowEmpty={false} />
          </Field>
          <Field label="Contract reference" hint="e.g. the DPA or SCCs this flow relies on">
            <TextInput value={f.contractRef || ''} onChange={(v) => set('contractRef', v)} />
          </Field>
        </FormRow>
        {f.sourceCountry === 'IN' && f.destCountry && f.destCountry !== 'IN' && (f.dataCategories || []).includes('system_logs') && <Checkbox checked={!!f.localCopy} onChange={(v) => set('localCopy', v)} label="A copy stays in India" hint="CERT-In requires logs to be kept in India for 180 days." />}
        <Field label="What happens">
          <TextArea value={f.description || ''} onChange={(v) => set('description', v)} rows={2} />
        </Field>
        {preview ? (
          <Callout tone={preview.outcome === 'allowed' ? 'success' : preview.outcome === 'allowed_with_safeguards' ? 'info' : preview.outcome === 'tia_required' ? 'warning' : 'danger'} title={`What the rules say: ${OUTCOME_LABEL[preview.outcome]}`}>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {preview.regimes.map((r, i) => (
                <li key={i}>
                  <strong>{r.label}:</strong> {r.reasons[0]}
                </li>
              ))}
            </ul>
          </Callout>
        ) : (
          <Callout tone="info">Pick both countries to see what GDPR, UK GDPR, DPDP and the Indian sector rules say.</Callout>
        )}
      </div>
    </Modal>
  )
}

/** A table of flows with per-law outcome badges. */
export function FlowTable({ flows, showActivity = true, empty, onOpen }: { flows: any[]; showActivity?: boolean; empty?: ReactNode; onOpen?: (f: any) => void }) {
  const D = useFlowData()
  const p = useOrgPath()
  const navigate = useNavigate()
  const [edit, setEdit] = useState<any>(null)
  const rows = flows.map((f) => ({ ...f, _a: D.assess(f), _tia: D.tiaFor.get(f.id) }))
  return (
    <>
      <Table
        rows={rows}
        onRowClick={onOpen}
        empty={empty || 'No flows yet.'}
        columns={[
          ...(showActivity ? [{ key: 'activity', label: 'Activity', width: 90, render: (r: any) => <span className="mono small">{D.actMap.get(r.data.activityId)?.data?.ref || '—'}</span>, sort: (r: any) => D.actMap.get(r.data.activityId)?.data?.ref || '' }] : []),
          {
            key: 'route',
            label: 'From → to',
            render: (r: any) => (
              <div>
                <div className="strong">
                  {r.data.sourceLabel} <span className="muted">→</span> {r.data.destLabel}
                </div>
                <div className="small muted">
                  {D.cname(r.data.sourceCountry)} → {D.cname(r.data.destCountry)}
                </div>
              </div>
            ),
            sort: (r: any) => r.data.sourceLabel,
          },
          { key: 'mechanism', label: 'Mechanism', width: 120, render: (r: any) => <span className="small">{MECHANISM_SHORT[r.data.mechanism] || r.data.mechanism || '—'}</span> },
          { key: 'outcome', label: 'Outcome', width: 170, render: (r: any) => <OutcomeBadge outcome={r._a.outcome} />, sort: (r: any) => r._a.outcome },
          { key: 'laws', label: 'Per law', render: (r: any) => <RegimeBadges a={r._a} />, sort: false },
          {
            key: 'tia',
            label: 'TIA',
            width: 120,
            sort: false,
            render: (r: any) =>
              r._tia ? (
                <Button size="sm" variant="ghost" to={p(`flows/tia/${r._tia.id}`)}>
                  {r._tia.data.status === 'concluded' ? 'Concluded' : 'Draft'}
                </Button>
              ) : r._a.needsTia ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async (e) => {
                    e.stopPropagation()
                    const t = await runAction('flows', 'startTia', { flowId: r.id })
                    navigate(p(`flows/tia/${t.id}`))
                  }}
                >
                  Start TIA
                </Button>
              ) : (
                <span className="muted small">Not needed</span>
              ),
          },
          {
            key: 'edit',
            label: '',
            width: 80,
            sort: false,
            render: (r: any) => (
              <div className="row" style={{ gap: 2 }} onClick={(e) => e.stopPropagation()}>
                <Button size="sm" variant="ghost" icon={Pencil} title="Edit" onClick={() => setEdit(r)} />
                <ConfirmButton size="sm" variant="ghost" icon={Trash2} title="Delete this flow?" confirm="The flow is removed from the map and the transfer register." confirmLabel="Delete" onConfirm={async () => { await runAction('flows', 'deleteFlow', { id: r.id }); toast('Flow deleted') }} />
              </div>
            ),
          },
        ]}
      />
      {edit && <FlowEditor open={!!edit} onClose={() => setEdit(null)} flow={edit} />}
    </>
  )
}

/** "Map this activity with AI": proposals with empty countries that a person completes. */
export function FlowProposals({ activityId }: { activityId: string }) {
  const D = useFlowData()
  const { items } = useRecords('flows.proposal', { activityId, status: 'proposed' })
  const [countries, setCountries] = useState<Record<string, { s: string; d: string }>>({})
  const opts = countryOptions(D.catalog)
  if (!items.length) return null
  return (
    <div className="stack">
      {items.map((p: any) => {
        const c = countries[p.id] || { s: '', d: '' }
        const set = (k: 's' | 'd', v: string) => setCountries((m) => ({ ...m, [p.id]: { ...c, [k]: v } }))
        const preview = c.s && c.d ? D.assess({ data: { ...p.data, sourceCountry: c.s, destCountry: c.d, mechanism: c.s === c.d ? 'intra_country' : c.s === 'IN' ? 'dpdp_permitted' : 'none' } }) : null
        return (
          <AiCard
            key={p.id}
            title={`${p.data.sourceLabel} → ${p.data.destLabel}`}
            reason={p.data.reason}
            confidence={0.7}
            acceptLabel="Add this flow"
            onAccept={async () => {
              if (!c.s || !c.d) {
                toast('Fill in both countries first — the AI never guesses them', 'warning')
                return
              }
              await runAction('flows', 'acceptProposal', { id: p.id, sourceCountry: c.s, destCountry: c.d })
              toast('Flow added and checked against the rules')
            }}
            onDismiss={async () => {
              await runAction('flows', 'dismissProposal', { id: p.id })
              toast('Proposal dismissed', 'info')
            }}
          >
            <div className="stack-sm">
              <div className="small muted">Data: {(p.data.dataCategories || []).map((k: string) => D.catalog.dataCategories.find((x: any) => x.key === k)?.label || k).join(', ') || '—'}</div>
              <FormRow cols={2}>
                <Field label="From country" required hint={p.data.hints?.sourceCountry ? <span>Inventory says {D.cname(p.data.hints.sourceCountry)} — <a className="clickable" onClick={() => set('s', p.data.hints.sourceCountry)}>use it</a></span> : 'Not in the inventory — ask the owner'}>
                  <Select value={c.s} onChange={(v) => set('s', v)} options={opts} placeholder="Choose…" />
                </Field>
                <Field label="To country" required hint={p.data.hints?.destCountry ? <span>Inventory says {D.cname(p.data.hints.destCountry)}{p.data.hints.destNote ? ` · ${p.data.hints.destNote}` : ''} — <a className="clickable" onClick={() => set('d', p.data.hints.destCountry)}>use it</a></span> : 'Not in the inventory — ask the owner'}>
                  <Select value={c.d} onChange={(v) => set('d', v)} options={opts} placeholder="Choose…" />
                </Field>
              </FormRow>
              {preview && (
                <div className="row-wrap" style={{ gap: 6 }}>
                  <span className="small muted">Rules:</span>
                  <OutcomeBadge outcome={preview.outcome} size="sm" />
                  <RegimeBadges a={preview} />
                </div>
              )}
            </div>
          </AiCard>
        )
      })}
    </div>
  )
}

export function MapWithAiButton({ activityId, label = 'Map this activity with AI' }: { activityId: string; label?: string }) {
  return (
    <Button
      variant="ai"
      icon={Wand2}
      onClick={async () => {
        const r = await runAction('flows', 'mapActivity', { activityId })
        toast(r.message, r.items?.length ? 'success' : 'info')
      }}
    >
      {label}
    </Button>
  )
}

/** The flows block on the ROPA activity page. */
export function ActivityFlows({ activityId }: { activityId: string }) {
  const D = useFlowData()
  const [adding, setAdding] = useState(false)
  const flows = D.flows.filter((f: any) => f.data.activityId === activityId)
  return (
    <div className="stack">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="muted small">Each flow is judged law by law: GDPR Chapter V, UK GDPR, DPDP s.16 and Indian sector rules (CERT-In, RBI).</div>
        <div className="row" style={{ gap: 8 }}>
          <MapWithAiButton activityId={activityId} />
          <Button icon={Plus} onClick={() => setAdding(true)}>
            Add flow
          </Button>
        </div>
      </div>
      <FlowProposals activityId={activityId} />
      <FlowTable flows={flows} showActivity={false} empty={<EmptyState compact icon={Sparkles} title="No flows mapped yet" text="Use “Map this activity with AI” — it proposes flows from the systems and vendors on this record. You add the countries." />} />
      {adding && <FlowEditor open={adding} onClose={() => setAdding(false)} activityId={activityId} />}
    </div>
  )
}
