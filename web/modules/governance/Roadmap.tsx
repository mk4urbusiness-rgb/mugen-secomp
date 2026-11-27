// Roadmap — items by quarter (from gap actions, open work, risks and legal deadlines), with owners and status.
import { CalendarClock, CheckCircle2, Download, Flag, ListChecks, Map as MapIcon, Plus, Sparkles, Timer, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAction, useCatalog, useRecords } from '../../api'
import { AiCard, Avatar, Badge, Button, Callout, Card, ConfirmButton, DateInput, Drawer, EmptyState, Field, FormRow, fmtDate, Grid, LoadingBlock, Modal, Page, PersonSelect, Select, Stat, StatusPill, Tabs, Tag, TextArea, TextInput, toast, usePeopleMap } from '../../ui'
import { downloadCsv, nextQuarter, quarterLabel, quarterOf, quarterRange, SOURCE_LABEL } from './shared'

const STATUSES = [
  { value: 'planned', label: 'Planned' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'at_risk', label: 'At risk' },
  { value: 'done', label: 'Done' },
]
const PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
]
const EFFORTS = [
  { value: 'S', label: 'Small — days' },
  { value: 'M', label: 'Medium — a few weeks' },
  { value: 'L', label: 'Large — a quarter' },
]

export function RoadmapPage() {
  const { items, loading } = useRecords('governance.roadmap')
  const { items: summaries } = useRecords('governance.summary', { kind: 'roadmap' })
  const catalog = useCatalog()
  const { map } = usePeopleMap()
  const suggest = useAction('governance', 'suggestRoadmap')
  const decide = useAction('governance', 'decideRoadmap')
  const estimate = useAction('governance', 'estimateRoadmap')
  const decideNote = useAction('governance', 'decideSummaryNote')
  const [addOpen, setAddOpen] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [filter, setFilter] = useState('all')

  const agreed = items.filter((r) => r.data.status !== 'proposed')
  const proposed = items.filter((r) => r.data.status === 'proposed')
  const shown = agreed.filter((r) => filter === 'all' || (filter === 'open' ? r.data.status !== 'done' : filter === 'mine_high' ? r.data.priority === 'high' : true))
  const now = Date.now()
  const done = agreed.filter((r) => r.data.status === 'done').length
  const overdue = agreed.filter((r) => r.data.status !== 'done' && r.data.dueAt && new Date(r.data.dueAt).getTime() < now)
  const summary = summaries.find((s) => s.data.status === 'proposed')

  const quarters = useMemo(() => {
    const cur = quarterOf(new Date().toISOString())
    const qs = [cur]
    for (let i = 0; i < 3; i++) qs.push(nextQuarter(qs[qs.length - 1]))
    const extra = [...new Set(agreed.map((r) => r.data.quarter || quarterOf(r.data.dueAt)))].filter((q) => q !== 'later' && !qs.includes(q) && q > qs[qs.length - 1])
    return [...qs, ...(extra.length ? ['later'] : [])]
  }, [agreed])
  const colOf = (r: any) => {
    const q = r.data.quarter || quarterOf(r.data.dueAt)
    if (q < quarters[0]) return quarters[0] // earlier items show in the current quarter
    return quarters.includes(q) ? q : 'later'
  }
  const deadlines = (catalog.deadlines || []).filter((d: any) => d.status !== 'proposed')
  const nextDeadline = deadlines.filter((d: any) => new Date(d.date).getTime() > now).sort((a: any, b: any) => a.date.localeCompare(b.date))[0]
  const openRec = openId ? items.find((r) => r.id === openId) : null

  const exportCsv = () => {
    downloadCsv('privacy-roadmap.csv', [['Item', 'Quarter', 'Due', 'Owner', 'Status', 'Priority', 'Effort', 'Source'], ...agreed.map((r) => [r.data.title, quarterLabel(r.data.quarter), r.data.dueAt?.slice(0, 10), map.get(r.data.ownerPersonId)?.data?.name || '', r.data.status, r.data.priority, r.data.effort, SOURCE_LABEL[r.data.sourceType] || r.data.sourceType])])
    toast('Roadmap exported as CSV', 'success')
  }

  return (
    <Page
      title="Roadmap"
      subtitle="What the programme will do, quarter by quarter — built from the gap assessment, open work, risks and legal deadlines such as 13 May 2027."
      wide
      actions={
        <>
          <Button variant="ai" icon={Sparkles} onClick={async () => {
            const r = await suggest()
            toast(r.count ? `${r.count} items suggested from live work, risks and deadlines` : 'Nothing new to suggest — the roadmap already covers the open work', r.count ? 'ai' : 'info')
          }}>
            Suggest items
          </Button>
          <Button icon={Timer} onClick={async () => {
            await estimate()
            toast('Roadmap summary drafted', 'ai')
          }}>
            AI summary
          </Button>
          <Button icon={Download} onClick={exportCsv} disabled={!agreed.length}>
            Export CSV
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>
            Add item
          </Button>
        </>
      }
    >
      <Grid cols={4} gap={12}>
        <Stat label="Items" value={agreed.length} hint={`${agreed.filter((r) => r.data.status === 'in_progress').length} in progress`} icon={ListChecks} />
        <Stat label="Done" value={`${agreed.length ? Math.round((done / agreed.length) * 100) : 0}%`} hint={`${done} of ${agreed.length}`} icon={CheckCircle2} tone="success" />
        <Stat label="Overdue" value={overdue.length} hint={overdue.length ? overdue.map((r) => r.data.title).slice(0, 2).join('; ') : 'Nothing overdue'} icon={Timer} tone={overdue.length ? 'danger' : 'success'} />
        <Stat label="Next legal deadline" value={nextDeadline ? fmtDate(nextDeadline.date) : '—'} hint={nextDeadline?.title} icon={Flag} tone="warning" />
      </Grid>

      {summary && (
        <AiCard title="Roadmap summary for leadership" body={summary.data.body} confidence="medium" reason="Effort is estimated from the item sizes (S ≈ 1, M ≈ 3, L ≈ 8 person-weeks)." acceptLabel="Keep" onAccept={async () => {
          await decideNote({ id: summary.id, accept: true })
          toast('Summary kept', 'success')
        }} onDismiss={() => decideNote({ id: summary.id, accept: false })} />
      )}

      {proposed.length > 0 && (
        <Card title={`${proposed.length} items suggested by AI`} subtitle="From open work in every module, risks scoring 10 or more, missing appointments and legal deadlines" icon={Sparkles} tone="ai" actions={
          <div className="row">
            <Button size="sm" variant="ghost" onClick={async () => {
              await decide({ all: true, accept: false })
              toast('Suggestions dismissed')
            }}>
              Dismiss all
            </Button>
            <Button size="sm" variant="ai" onClick={async () => {
              await decide({ all: true, accept: true })
              toast(`${proposed.length} items added to the roadmap`, 'success')
            }}>
              Add all
            </Button>
          </div>
        }>
          <div className="stack-sm">
            {proposed.map((r) => (
              <div key={r.id} className="row-between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ minWidth: 0 }}>
                  <span className="strong">{r.data.title}</span> <span className="muted">· {SOURCE_LABEL[r.data.sourceType] || r.data.sourceType} · {quarterLabel(r.data.quarter)}</span>
                </span>
                <span className="row" style={{ gap: 4, flex: 'none' }}>
                  {r.data.priority === 'high' && <Badge tone="danger" size="sm">High</Badge>}
                  <Button size="sm" variant="ghost" onClick={() => decide({ id: r.id, accept: false })}>
                    Dismiss
                  </Button>
                  <Button size="sm" variant="secondary" onClick={async () => {
                    await decide({ id: r.id, accept: true })
                    toast('Added to the roadmap', 'success')
                  }}>
                    Add
                  </Button>
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Tabs variant="pills" value={filter} onChange={setFilter} tabs={[{ key: 'all', label: 'All items', count: agreed.length }, { key: 'open', label: 'Not done', count: agreed.length - done }, { key: 'mine_high', label: 'High priority', count: agreed.filter((r) => r.data.priority === 'high').length }]} />

      {loading && !items.length ? (
        <LoadingBlock />
      ) : !agreed.length ? (
        <EmptyState icon={MapIcon} title="No roadmap yet" text="Let the AI suggest items from the open work, risks and legal deadlines, or add your own." action={<Button variant="ai" icon={Sparkles} onClick={() => suggest()}>Suggest items</Button>} />
      ) : (
        <div style={{ overflowX: 'auto', paddingBottom: 6 }}>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${quarters.length}, minmax(220px, 1fr))`, gap: 12, minWidth: quarters.length * 230 }}>
            {quarters.map((q) => {
              const col = shown.filter((r) => colOf(r) === q).sort((a, b) => String(a.data.dueAt).localeCompare(String(b.data.dueAt)))
              const flags = q === 'later' ? [] : deadlines.filter((d: any) => quarterOf(d.date) === q)
              return (
                <div key={q} style={{ background: 'var(--surface-3)', borderRadius: 10, padding: 10, minWidth: 0 }}>
                  <div className="row-between" style={{ padding: '2px 4px 8px' }}>
                    <div>
                      <div className="strong">{quarterLabel(q)}</div>
                      <div className="tiny muted">{q === quarters[0] ? 'This quarter' : quarterRange(q)}</div>
                    </div>
                    <Badge size="sm">{col.length}</Badge>
                  </div>
                  {flags.map((d: any) => (
                    <div key={d.key} className="tiny" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: '#991b1b', borderRadius: 8, padding: '6px 8px', marginBottom: 8, display: 'flex', gap: 6 }}>
                      <Flag size={13} style={{ flex: 'none', marginTop: 1 }} />
                      <span>
                        <strong>{fmtDate(d.date)}</strong> — {d.title}
                      </span>
                    </div>
                  ))}
                  <div className="stack-sm" style={{ gap: 8 }}>
                    {col.map((r) => (
                      <RoadCard key={r.id} r={r} owner={map.get(r.data.ownerPersonId)?.data?.name} onOpen={() => setOpenId(r.id)} />
                    ))}
                    {!col.length && <div className="tiny muted" style={{ padding: '8px 4px' }}>Nothing planned.</div>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <AddItemModal open={addOpen} onClose={() => setAddOpen(false)} />
      <Drawer open={!!openRec} onClose={() => setOpenId(null)} title={openRec?.data.title} subtitle={openRec ? `${SOURCE_LABEL[openRec.data.sourceType] || openRec.data.sourceType}${openRec.data.origin === 'ai' ? ' · suggested by AI' : ''}` : ''} width={520}>
        {openRec && <ItemEditor r={openRec} onDone={() => setOpenId(null)} />}
      </Drawer>
    </Page>
  )
}

function RoadCard({ r, owner, onOpen }: { r: any; owner?: string; onOpen: () => void }) {
  const d = r.data
  const late = d.status !== 'done' && d.dueAt && new Date(d.dueAt).getTime() < Date.now()
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className="card card-clickable"
      style={{ padding: '10px 12px', boxShadow: 'var(--shadow-xs)', borderLeft: `3px solid ${d.status === 'done' ? 'var(--success)' : late || d.status === 'at_risk' ? 'var(--danger)' : d.priority === 'high' ? 'var(--warning)' : 'var(--accent-200)'}`, opacity: d.status === 'done' ? 0.75 : 1 }}
    >
      <div className="small strong" style={{ lineHeight: 1.35, textDecoration: d.status === 'done' ? 'line-through' : undefined }}>
        {d.title}
      </div>
      <div className="row-wrap" style={{ gap: 4, marginTop: 6 }}>
        <StatusPill status={d.status} size="sm" />
        {d.priority === 'high' && <Badge tone="danger" size="sm">High</Badge>}
        <Tag>{d.effort || 'M'}</Tag>
        {d.deadlineKey && <Tag tone="danger" icon={Flag}>Deadline</Tag>}
      </div>
      <div className="row-between" style={{ marginTop: 8 }}>
        <span className="row tiny muted" style={{ gap: 6, minWidth: 0 }}>
          {owner ? <Avatar name={owner} size={18} /> : null}
          <span className="truncate">{owner || 'No owner'}</span>
        </span>
        <span className="tiny" style={{ color: late ? 'var(--danger)' : 'var(--muted)', fontWeight: late ? 700 : 400, whiteSpace: 'nowrap' }}>
          <CalendarClock size={11} style={{ verticalAlign: '-1px' }} /> {fmtDate(d.dueAt)}
        </span>
      </div>
    </div>
  )
}

function ItemEditor({ r, onDone }: { r: any; onDone: () => void }) {
  const update = useAction('governance', 'updateRoadmapItem')
  const remove = useAction('governance', 'removeRoadmapItem')
  const [f, setF] = useState<any>({})
  useEffect(() => setF({ title: r.data.title, ownerPersonId: r.data.ownerPersonId || '', dueAt: (r.data.dueAt || '').slice(0, 10), status: r.data.status, priority: r.data.priority || 'normal', effort: r.data.effort || 'M', notes: r.data.notes || '' }), [r.id])
  return (
    <div className="stack">
      {r.data.href && (
        <Callout tone="info" action={<Button size="sm" to={r.data.href}>Open</Button>}>
          This item comes from {SOURCE_LABEL[r.data.sourceType]?.toLowerCase() || 'another module'}.
        </Callout>
      )}
      <Field label="Title">
        <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} />
      </Field>
      <Field label="Owner">
        <PersonSelect value={f.ownerPersonId} onChange={(v) => setF({ ...f, ownerPersonId: v })} />
      </Field>
      <FormRow cols={2}>
        <Field label="Due date" hint={`Quarter: ${quarterLabel(quarterOf(f.dueAt))}`}>
          <DateInput value={f.dueAt} onChange={(v) => setF({ ...f, dueAt: v })} />
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={STATUSES} allowEmpty={false} />
        </Field>
      </FormRow>
      <FormRow cols={2}>
        <Field label="Priority">
          <Select value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={PRIORITIES} allowEmpty={false} />
        </Field>
        <Field label="Effort">
          <Select value={f.effort} onChange={(v) => setF({ ...f, effort: v })} options={EFFORTS} allowEmpty={false} />
        </Field>
      </FormRow>
      <Field label="Notes">
        <TextArea value={f.notes} onChange={(v) => setF({ ...f, notes: v })} rows={3} />
      </Field>
      <div className="row-between">
        <Button variant="primary" onClick={async () => {
          await update({ id: r.id, ...f, ownerPersonId: f.ownerPersonId || null })
          toast('Roadmap item saved', 'success')
          onDone()
        }}>
          Save
        </Button>
        <ConfirmButton variant="ghost" icon={Trash2} confirm="Remove this item from the roadmap?" confirmLabel="Remove" onConfirm={async () => {
          await remove({ id: r.id })
          toast('Item removed')
          onDone()
        }}>
          Remove
        </ConfirmButton>
      </div>
    </div>
  )
}

function AddItemModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const add = useAction('governance', 'addRoadmapItem')
  const catalog = useCatalog()
  const blank = () => ({ title: '', ownerPersonId: '', dueAt: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10), priority: 'normal', effort: 'M', status: 'planned', deadlineKey: '' })
  const [f, setF] = useState<any>(blank)
  const deadlines = (catalog.deadlines || []).filter((d: any) => d.status === 'upcoming').map((d: any) => ({ value: d.key, label: `${fmtDate(d.date)} — ${d.title}` }))
  return (
    <Modal open={open} onClose={onClose} title="Add a roadmap item" icon={Plus} width={600} footer={
      <>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={f.title.trim().length < 4} onClick={async () => {
          await add({ ...f, ownerPersonId: f.ownerPersonId || null, deadlineKey: f.deadlineKey || null, sourceType: f.deadlineKey ? 'deadline' : 'manual' })
          toast('Added to the roadmap', 'success')
          setF(blank())
          onClose()
        }}>
          Add item
        </Button>
      </>
    }>
      <div className="stack">
        <Field label="What needs to happen" required>
          <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} placeholder="e.g. Publish the Hindi privacy notice" autoFocus />
        </Field>
        <Field label="Owner">
          <PersonSelect value={f.ownerPersonId} onChange={(v) => setF({ ...f, ownerPersonId: v })} />
        </Field>
        <FormRow cols={3}>
          <Field label="Due date" hint={quarterLabel(quarterOf(f.dueAt))}>
            <DateInput value={f.dueAt} onChange={(v) => setF({ ...f, dueAt: v })} />
          </Field>
          <Field label="Priority">
            <Select value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={PRIORITIES} allowEmpty={false} />
          </Field>
          <Field label="Effort">
            <Select value={f.effort} onChange={(v) => setF({ ...f, effort: v })} options={EFFORTS} allowEmpty={false} />
          </Field>
        </FormRow>
        <Field label="Linked legal deadline (optional)">
          <Select value={f.deadlineKey} onChange={(v) => setF({ ...f, deadlineKey: v })} options={deadlines} placeholder="None" />
        </Field>
      </div>
    </Modal>
  )
}
