// pbd — purchase requests: intake with a live vendor-tier preview, and a PO gate that needs an assessment + a signed DPA.
import { CheckCircle2, Circle, ClipboardCheck, FileSignature, Lock, Plus, Send, ShoppingCart, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { Badge, Button, Callout, Card, Checkbox, EmptyState, Field, fmtDate, fmtNumber, FormRow, Grid, KeyValue, LoadingBlock, Modal, MultiSelect, Page, PersonSelect, Select, Stat, Table, TextArea, TextInput, timeAgo, toast, Toggle } from '../../ui'
import { purchaseChecklist, TIER_CADENCE, VOLUME_OPTIONS, vendorTier } from './rules'
import { COMMON_COUNTRIES, PbdTabs, TierBadge } from './shared'

function usePurchaseData() {
  const { items, loading } = useRecords('pbd.procurement')
  const { items: vendors } = useRecords('vendor')
  const { items: assessments } = useRecords('vendors.assessment')
  return { items, loading, vendors, assessments }
}

export function ProcurementPage() {
  const { items, loading, vendors, assessments } = usePurchaseData()
  const { items: people } = useRecords('person')
  const nav = useNavigate()
  const p = useOrgPath()
  const [open, setOpen] = useState(false)
  const rows = useMemo(
    () =>
      [...items]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((r) => ({ ...r, check: purchaseChecklist(r, vendors.find((v) => v.id === r.data.vendorId), assessments) })),
    [items, vendors, assessments],
  )
  const blocked = rows.filter((r) => !r.check.approved && !r.check.ready).length
  const ready = rows.filter((r) => !r.check.approved && r.check.ready).length
  const approved = rows.filter((r) => r.check.approved).length
  const personName = (id: string) => people.find((x) => x.id === id)?.data?.name || '—'

  return (
    <Page
      title="Privacy by design"
      subtitle="Anyone buying software that touches personal data raises a purchase request here. The vendor gets a tier by rules, and the purchase order can only be approved once the vendor is assessed and a data processing agreement is signed."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
          New purchase request
        </Button>
      }
    >
      <PbdTabs active="procurement" />
      <Grid cols={4}>
        <Stat label="Purchase requests" value={rows.length} tone="primary" />
        <Stat label="Blocked" value={blocked} tone={blocked ? 'danger' : 'success'} hint="Waiting for an assessment or a DPA" />
        <Stat label="Ready for PO approval" value={ready} tone={ready ? 'success' : undefined} />
        <Stat label="Purchase orders approved" value={approved} />
      </Grid>
      <Card padded={false}>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={(r: any) => nav(p(`pbd/procurement/${r.id}`))}
          empty={<EmptyState icon={ShoppingCart} title="No purchase requests yet" text="Raise one when a team wants to buy a tool that will touch personal data." compact />}
          columns={[
            { key: 'ref', label: 'Ref', width: 110, render: (r) => <span className="mono">{r.data.ref}</span> },
            {
              key: 'title',
              label: 'Request',
              render: (r) => (
                <div style={{ minWidth: 220 }}>
                  <div className="cell-title">{r.data.title}</div>
                  <div className="cell-sub truncate" style={{ maxWidth: 360 }}>{r.data.purpose}</div>
                </div>
              ),
            },
            {
              key: 'vendorName',
              label: 'Vendor',
              render: (r) => (
                <div className="stack-sm" style={{ gap: 3 }}>
                  <span className="small strong">
                    {r.data.vendorName} {r.data.vendorIsNew && <Badge size="sm" tone="info">New</Badge>}
                  </span>
                  <TierBadge tier={r.data.tier} />
                </div>
              ),
            },
            { key: 'requestedByPersonId', label: 'Requested by', render: (r) => <span className="small">{personName(r.data.requestedByPersonId)}</span> },
            { key: 'status', label: 'Status', render: (r: any) => <Badge tone={r.check.tone} icon={r.check.ready || r.check.approved ? CheckCircle2 : Lock}>{r.check.label}</Badge>, sort: (r: any) => r.check.label },
            { key: 'createdAt', label: 'Raised', render: (r) => <span className="small muted nowrap">{timeAgo(r.createdAt)}</span>, sort: (r) => r.createdAt },
          ]}
        />
      </Card>
      <NewPurchaseModal open={open} onClose={() => setOpen(false)} vendors={vendors} />
    </Page>
  )
}

function NewPurchaseModal({ open, onClose, vendors }: { open: boolean; onClose: () => void; vendors: Rec<any>[] }) {
  const catalog = useCatalog()
  const { org } = useOrgCountry()
  const create = useAction('pbd', 'createPurchase')
  const nav = useNavigate()
  const p = useOrgPath()
  const blank = { title: '', vendorId: '__new', vendorName: '', vendorWebsite: '', vendorCountry: '', vendorContactName: '', vendorContactEmail: '', vendorServices: '', purpose: '', requestedByPersonId: '', dataCategories: [] as string[], children: false, volume: '1k_100k', productionAccess: false, countries: [] as string[], amount: '' }
  const [f, setF] = useState(blank)
  const isNew = f.vendorId === '__new'
  const touches = f.dataCategories.length > 0
  const countryCodes = Array.from(new Set([...COMMON_COUNTRIES, ...(f.vendorCountry ? [f.vendorCountry] : [])]))
  const tier = vendorTier({ dataCategories: f.dataCategories, children: f.children, volume: touches ? (f.volume as any) : 'none', productionAccess: f.productionAccess, countries: f.countries, homeCountry: org }, catalog)
  const qCount = (catalog.vendorQuestionnaires?.[`tier${tier.tier}`] || []).length
  const existing = vendors.find((v) => v.id === f.vendorId)

  const submit = async () => {
    if (!f.title.trim()) return toast('Say what you want to buy', 'warning')
    if (isNew && !f.vendorName.trim()) return toast('Name the vendor', 'warning')
    const r = await create({ ...f, vendorId: isNew ? null : f.vendorId, volume: touches ? f.volume : 'none', amount: f.amount ? Number(f.amount) : null, requestedByPersonId: f.requestedByPersonId || null })
    toast(`${r.data.ref} raised — Tier ${r.data.tier}`, 'success')
    setF(blank)
    onClose()
    nav(p(`pbd/procurement/${r.id}`))
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={880}
      icon={ShoppingCart}
      title="New purchase request"
      subtitle="Tell us what you want to buy. The privacy checks start straight away."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit}>
            Raise request
          </Button>
        </>
      }
    >
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.5fr) minmax(240px, 1fr)', gap: 20, alignItems: 'start' }}>
        <div className="stack">
          <FormRow cols={2}>
            <Field label="What are you buying?" required>
              <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} placeholder="e.g. WhatsApp campaign tool" autoFocus />
            </Field>
            <Field label="Requested by">
              <PersonSelect value={f.requestedByPersonId} onChange={(v) => setF({ ...f, requestedByPersonId: v })} employeesOnly />
            </Field>
          </FormRow>
          <Field label="Vendor">
            <Select value={f.vendorId} onChange={(v) => setF({ ...f, vendorId: v || '__new' })} allowEmpty={false} options={[{ value: '__new', label: 'A new vendor (not in our register yet)' }, ...vendors.map((v) => ({ value: v.id, label: `${v.data.name}${v.data.tier ? ` · Tier ${v.data.tier}` : ''}` }))]} />
          </Field>
          {isNew && (
            <>
              <FormRow cols={2}>
                <Field label="Vendor name" required>
                  <TextInput value={f.vendorName} onChange={(v) => setF({ ...f, vendorName: v })} placeholder="e.g. ChatReach Messaging Pte Ltd" />
                </Field>
                <Field label="Vendor country">
                  <Select value={f.vendorCountry} onChange={(v) => setF({ ...f, vendorCountry: v, countries: v && !f.countries.includes(v) ? [...f.countries, v] : f.countries })} options={catalog.countries.map((c: any) => ({ value: c.code, label: c.name }))} placeholder="Choose…" />
                </Field>
              </FormRow>
              <FormRow cols={2}>
                <Field label="Vendor contact">
                  <TextInput value={f.vendorContactName} onChange={(v) => setF({ ...f, vendorContactName: v })} placeholder="Name" />
                </Field>
                <Field label="Contact email" hint="The questionnaire link goes here.">
                  <TextInput value={f.vendorContactEmail} onChange={(v) => setF({ ...f, vendorContactEmail: v })} placeholder="privacy@vendor.com" type="email" />
                </Field>
              </FormRow>
            </>
          )}
          {existing && (
            <Callout tone="info">
              {existing.data.name} is already in the register · Tier {existing.data.tier || '—'} · DPA {String(existing.data.dpaStatus || 'none').replace(/_/g, ' ')}.
            </Callout>
          )}
          <Field label="What will it be used for?">
            <TextArea value={f.purpose} onChange={(v) => setF({ ...f, purpose: v })} rows={2} placeholder="e.g. Send cycle-tip campaigns to opted-in users on WhatsApp" />
          </Field>
          <Field label="Will it touch personal data? Which?" hint="Leave empty if it will never see personal data.">
            <MultiSelect value={f.dataCategories} onChange={(v) => setF({ ...f, dataCategories: v })} options={catalog.dataCategories.map((c: any) => ({ value: c.key, label: c.special ? `${c.label} (sensitive)` : c.label }))} />
          </Field>
          {touches && (
            <>
              <FormRow cols={2}>
                <Field label="How many people?">
                  <Select value={f.volume} onChange={(v) => setF({ ...f, volume: v })} options={VOLUME_OPTIONS.filter((o) => o.value !== 'none')} allowEmpty={false} />
                </Field>
                <Field label="Budget (₹, optional)">
                  <TextInput value={f.amount} onChange={(v) => setF({ ...f, amount: v.replace(/[^\d]/g, '') })} placeholder="e.g. 1450000" />
                </Field>
              </FormRow>
              <Field label="Countries where the data will be stored or accessed">
                <MultiSelect value={f.countries} onChange={(v) => setF({ ...f, countries: v })} options={countryCodes.map((c) => ({ value: c, label: catalog.countries.find((x: any) => x.code === c)?.name || c }))} />
              </Field>
              <div className="row-wrap" style={{ gap: 20 }}>
                <Checkbox checked={f.children} onChange={(v) => setF({ ...f, children: v })} label="Includes children's data" />
                <Toggle checked={f.productionAccess} onChange={(v) => setF({ ...f, productionAccess: v })} label="Vendor gets access to our production systems" />
              </div>
            </>
          )}
        </div>
        <div className="stack" style={{ position: 'sticky', top: 0 }}>
          <Card title="Vendor tier preview" compact>
            <div className="stack-sm">
              <div>
                <TierBadge tier={tier.tier} size="md" />
              </div>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {tier.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <div className="tiny muted">
                {qCount ? `${qCount}-question Tier ${tier.tier} questionnaire · ` : ''}
                {TIER_CADENCE[tier.tier]}
              </div>
            </div>
          </Card>
          <Card title="Before the PO can be approved" compact>
            <div className="stack-sm small">
              <div className="row"><ClipboardCheck size={14} /> Vendor assessed (questionnaire reviewed)</div>
              <div className="row"><FileSignature size={14} /> Data processing agreement signed</div>
              <div className="row muted"><Circle size={14} /> Recommended: register updated</div>
            </div>
          </Card>
        </div>
      </div>
    </Modal>
  )
}

function useOrgCountry() {
  const { items } = useRecords('entity')
  const parent = items.find((e) => e.data.kind === 'parent') || items[0]
  return { org: parent?.data?.country || 'IN' }
}

// ------------------------------------------------------------------ one purchase request
export function PurchasePage() {
  const { id = '' } = useParams()
  const p = useOrgPath()
  const catalog = useCatalog()
  const { rec: r, loading } = useRecord('pbd.procurement', id)
  const { rec: vendor } = useRecord('vendor', r?.data?.vendorId)
  const { items: assessments } = useRecords('vendors.assessment')
  const { items: activities } = useRecords('activity')
  const { items: people } = useRecords('person')
  const sendQ = useAction('pbd', 'sendQuestionnaire')
  const recordAssessment = useAction('pbd', 'recordAssessment')
  const requestDpa = useAction('pbd', 'requestDpa')
  const recordDpa = useAction('pbd', 'recordDpa')
  const linkActivity = useAction('pbd', 'linkActivity')
  const approvePo = useAction('pbd', 'approvePo')
  const [qOpen, setQOpen] = useState(false)
  const [qf, setQf] = useState({ name: '', email: '' })
  const [regOpen, setRegOpen] = useState(false)
  const [actId, setActId] = useState('')

  if (loading && !r) return <LoadingBlock />
  if (!r) return <EmptyState title="Purchase request not found" action={<Button to={p('pbd/procurement')}>Back</Button>} />
  const d = r.data
  const check = purchaseChecklist(r, vendor, assessments)
  const v = vendor?.data || {}
  const person = people.find((x) => x.id === d.requestedByPersonId)
  const linkedAct = activities.find((a) => a.id === d.activityId)
  const catLabel = (k: string) => catalog.dataCategories.find((c: any) => c.key === k)?.label || k

  const doSend = async (body: any = {}) => {
    const res = await sendQ({ id, ...body })
    toast('Questionnaire link emailed to the vendor', 'success')
    setQOpen(false)
    return res
  }

  const actionFor = (key: string) => {
    if (check.approved) return null
    if (key === 'questionnaire' && !d.questionnaireSentAt && !check.items.find((i) => i.key === 'questionnaire')!.ok)
      return (
        <Button size="sm" icon={Send} onClick={() => (v.contactEmail ? doSend() : setQOpen(true))}>
          Send questionnaire
        </Button>
      )
    if (key === 'assessment' && !check.items.find((i) => i.key === 'assessment')!.ok)
      return (
        <Button size="sm" icon={ClipboardCheck} onClick={() => recordAssessment({ id }).then(() => toast('Assessment recorded as reviewed', 'success'))}>
          Mark reviewed
        </Button>
      )
    if (key === 'dpa' && !check.items.find((i) => i.key === 'dpa')!.ok)
      return (
        <span className="row">
          {(!v.dpaStatus || v.dpaStatus === 'none') && (
            <Button size="sm" variant="ghost" icon={Send} onClick={() => requestDpa({ id }).then(() => toast('DPA requested from the vendor', 'success'))}>
              Request DPA
            </Button>
          )}
          <Button size="sm" icon={FileSignature} onClick={() => recordDpa({ id }).then(() => toast('DPA recorded as signed', 'success'))}>
            Mark signed
          </Button>
        </span>
      )
    if (key === 'register' && !d.activityId)
      return (
        <Button size="sm" variant="ghost" onClick={() => setRegOpen(true)}>
          Add to register
        </Button>
      )
    return null
  }

  return (
    <Page
      title={`${d.ref} · ${d.title}`}
      back={{ to: p('pbd/procurement'), label: 'Purchase requests' }}
      badge={<Badge tone={check.tone} icon={check.ready || check.approved ? CheckCircle2 : Lock}>{check.label}</Badge>}
      subtitle={`Raised by ${person?.data?.name || 'someone'} · ${timeAgo(r.createdAt)}${d.amount ? ` · budget ₹${fmtNumber(d.amount)}` : ''}`}
    >
      {check.approved ? (
        <Callout tone="success" title="Purchase order approved" icon={CheckCircle2}>
          Approved by {d.poApprovedBy} on {fmtDate(d.poApprovedAt)}. {v.name} is now an active vendor.
        </Callout>
      ) : check.ready ? (
        <Callout
          tone="success"
          title="Ready for PO approval"
          icon={CheckCircle2}
          action={
            <Button variant="primary" icon={CheckCircle2} onClick={() => approvePo({ id }).then(() => toast('Purchase order approved', 'success'))}>
              Approve purchase order
            </Button>
          }
        >
          The vendor is assessed and the data processing agreement is signed. Finance can raise the purchase order.
        </Callout>
      ) : (
        <Callout tone="danger" title={check.label} icon={Lock}>
          The purchase order can't be approved yet. Still to do: {check.items.filter((i) => i.blocking && !i.ok).map((i) => i.label.toLowerCase()).join(' and ')}.
        </Callout>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <Card title="Checklist" subtitle="Items marked “blocks the PO” must be done before the purchase order is approved.">
          <div className="stack-sm">
            {check.items.map((it) => (
              <div key={it.key} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'center' }}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  {it.ok ? <CheckCircle2 size={18} color="var(--success)" /> : it.blocking ? <XCircle size={18} color="var(--danger)" /> : <Circle size={18} color="var(--muted-2)" />}
                  <div>
                    <div className="strong small">
                      {it.label} {it.blocking && !it.ok && <Badge size="sm" tone="danger">Blocks the PO</Badge>}
                    </div>
                    <div className="tiny muted">{it.detail}</div>
                  </div>
                </div>
                {actionFor(it.key)}
              </div>
            ))}
          </div>
          {!check.approved && !check.ready && <div className="tiny muted mt-8">“Mark reviewed” and “Mark signed” stand in for the vendor assessment and contract steps, which normally happen on the vendor's own page.</div>}
        </Card>
        <div className="stack-lg">
          <Card title="Vendor tier" subtitle="Same rules as the vendor register.">
            <div className="stack-sm">
              <div className="row">
                <TierBadge tier={d.tier} size="md" />
                <span className="tiny muted">{TIER_CADENCE[d.tier]}</span>
              </div>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {(d.tierReasons || []).map((x: string) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </Card>
          <Card title="Request">
            <KeyValue
              cols={1}
              items={[
                { label: 'Vendor', value: vendor ? <Link to={p(`vendors/${vendor.id}`)}>{v.name}</Link> : d.vendorName },
                { label: 'Used for', value: d.purpose || '—' },
                { label: 'Personal data', value: d.dataCategories?.length ? d.dataCategories.map(catLabel).join(', ') : 'None' },
                { label: 'People affected', value: VOLUME_OPTIONS.find((o) => o.value === d.volume)?.label || '—' },
                { label: 'Countries', value: (d.countries || []).map((c: string) => catalog.countries.find((x: any) => x.code === c)?.name || c).join(', ') || '—' },
                { label: 'Production access', value: d.productionAccess ? 'Yes' : 'No' },
                d.screeningId ? { label: 'Privacy screening', value: <Link to={p(`pbd/${d.screeningId}`)}>{d.screeningRef || 'Open'}</Link> } : null,
                linkedAct ? { label: 'Register', value: <Link to={p(`ropa/${linkedAct.id}`)}>{linkedAct.data.ref} {linkedAct.data.name}</Link> } : null,
              ]}
            />
          </Card>
        </div>
      </div>

      <Modal
        open={qOpen}
        onClose={() => setQOpen(false)}
        title="Send the questionnaire"
        subtitle="The vendor gets a private link — no account needed."
        footer={
          <>
            <Button variant="ghost" onClick={() => setQOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" icon={Send} onClick={() => doSend(qf)} disabled={!qf.email.includes('@')}>
              Send link
            </Button>
          </>
        }
      >
        <FormRow cols={2}>
          <Field label="Contact name">
            <TextInput value={qf.name} onChange={(x) => setQf({ ...qf, name: x })} />
          </Field>
          <Field label="Contact email" required>
            <TextInput value={qf.email} onChange={(x) => setQf({ ...qf, email: x })} type="email" autoFocus />
          </Field>
        </FormRow>
      </Modal>

      <Modal
        open={regOpen}
        onClose={() => setRegOpen(false)}
        title="Add to the register"
        subtitle={`Record ${v.name || 'the vendor'} on the processing activity it will support, or open a new draft activity.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRegOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                await linkActivity({ id, activityId: actId || null })
                toast(actId ? 'Vendor added to the activity' : 'Draft activity created', 'success')
                setRegOpen(false)
              }}
            >
              {actId ? 'Add vendor' : 'Create draft activity'}
            </Button>
          </>
        }
      >
        <Field label="Processing activity" hint="Leave empty to create a new draft activity from this request.">
          <Select value={actId} onChange={setActId} options={activities.map((a) => ({ value: a.id, label: `${a.data.ref} ${a.data.name}` }))} placeholder="A new draft activity" />
        </Field>
      </Modal>
    </Page>
  )
}
