// RACI chart — privacy tasks × departments, drafted by AI from the department tree, editable cell by cell, approved by leadership.
import { AlertTriangle, CheckCircle2, Download, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, EmptyState, Field, IconButton, LoadingBlock, Modal, Page, StatusPill, Tag, TextInput, fmtDate, toast, useDepartmentsMap, usePeopleMap } from '../../ui'
import { downloadCsv, RACI_CYCLE, RACI_META } from './shared'

export function RaciPage() {
  const { items: rows, loading } = useRecords('governance.raci')
  const { departments } = useDepartmentsMap()
  const { name: personName } = usePeopleMap()
  const draft = useAction('governance', 'draftRaci')
  const setCell = useAction('governance', 'setRaciCell')
  const approve = useAction('governance', 'approveRaci')
  const addRow = useAction('governance', 'addRaciRow')
  const removeRow = useAction('governance', 'removeRaciRow')
  const [addOpen, setAddOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busyCell, setBusyCell] = useState('')

  const cols = useMemo(() => {
    const tops = departments.filter((d) => !d.data.parentId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return [...tops.map((d) => ({ key: d.id, name: d.data.name, head: personName(d.data.headPersonId) })), { key: 'leadership', name: 'Leadership', head: 'CEO and board' }]
  }, [departments, personName])
  const sorted = [...rows].sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0))
  const pending = sorted.filter((r) => r.data.state !== 'approved')
  const approvedRows = sorted.filter((r) => r.data.state === 'approved')
  const lastApproval = approvedRows.map((r) => r.data.approvedAt).filter(Boolean).sort().pop()
  const approver = approvedRows.find((r) => r.data.approvedAt === lastApproval)?.data.approvedBy
  const countA = (cells: any) => Object.values(cells || {}).filter((v) => v === 'A').length

  const cycle = async (row: any, col: string) => {
    const cur = row.data.cells?.[col] || ''
    const next = RACI_CYCLE[(RACI_CYCLE.indexOf(cur) + 1) % RACI_CYCLE.length]
    setBusyCell(`${row.id}:${col}`)
    try {
      await setCell({ id: row.id, col, value: next })
    } finally {
      setBusyCell('')
    }
  }

  const exportCsv = () => {
    downloadCsv('raci-chart.csv', [['Privacy task', ...cols.map((c) => c.name), 'Status'], ...sorted.map((r) => [r.data.title, ...cols.map((c) => r.data.cells?.[c.key] || ''), r.data.state])])
    toast('RACI chart exported as CSV', 'success')
  }

  return (
    <Page
      title="RACI chart"
      subtitle="Who is Responsible, Accountable, Consulted and Informed for each privacy task. Click a cell to change it — each task needs exactly one Accountable."
      actions={
        <>
          {rows.length ? (
            <ConfirmButton variant="ai" icon={Sparkles} title="Redraft with AI" confirm="The AI redrafts every row that is not approved yet. Approved rows stay as they are." confirmLabel="Redraft" confirmVariant="primary" onConfirm={async () => {
              const r = await draft({})
              toast(`AI redrafted ${r.drafted} rows`, 'ai')
            }}>
              Draft with AI
            </ConfirmButton>
          ) : null}
          <Button icon={Plus} onClick={() => setAddOpen(true)}>
            Add a task
          </Button>
          <Button icon={Download} onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
          {pending.length > 0 && (
            <Button variant="primary" icon={CheckCircle2} onClick={async () => {
              const r = await approve({})
              toast(r.skipped?.length ? `Approved ${r.approved} rows — ${r.skipped.length} need exactly one A first` : `Approved ${r.approved} rows`, r.skipped?.length ? 'warning' : 'success')
            }}>
              Approve all ({pending.length})
            </Button>
          )}
        </>
      }
    >
      {loading && !rows.length ? (
        <LoadingBlock />
      ) : !rows.length ? (
        <EmptyState icon={Sparkles} title="No RACI chart yet" text="The AI drafts one from your department tree and the privacy tasks every programme needs. You then edit it and approve it." action={<Button variant="ai" icon={Sparkles} onClick={async () => {
          const r = await draft({})
          toast(`AI drafted ${r.drafted} rows — check them, then approve`, 'ai')
        }}>Draft with AI</Button>} />
      ) : (
        <>
          {pending.length ? (
            <Callout tone="ai" title={`${pending.length} of ${sorted.length} rows are waiting for approval`} icon={Sparkles}>
              {approvedRows.length ? `${approvedRows.length} rows were approved by ${approver || 'leadership'}${lastApproval ? ` on ${fmtDate(lastApproval)}` : ''}. ` : ''}Rows drafted by AI or edited since are marked below. Check them, then approve — the Phase 1 checklist needs the whole chart approved.
            </Callout>
          ) : (
            <Callout tone="success" title="The whole RACI chart is approved" icon={CheckCircle2}>
              Approved by {approver || 'leadership'}{lastApproval ? ` on ${fmtDate(lastApproval)}` : ''}. Editing a cell sends that row back for approval.
            </Callout>
          )}
          <Card padded={false}>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ minWidth: 900, tableLayout: 'fixed', width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: 270 }}>Privacy task</th>
                    {cols.map((c) => (
                      <th key={c.key} style={{ textAlign: 'center', padding: '8px 3px', whiteSpace: 'normal' }}>
                        <div style={{ lineHeight: 1.25 }}>{c.name}</div>
                        <div className="tiny muted" style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
                          {c.head}
                        </div>
                      </th>
                    ))}
                    <th style={{ width: 128 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => {
                    const a = countA(r.data.cells)
                    return (
                      <tr key={r.id} style={r.data.state !== 'approved' ? { background: 'color-mix(in srgb, var(--ai-bg) 55%, white)' } : undefined}>
                        <td>
                          <div className="strong" style={{ lineHeight: 1.35 }}>
                            {r.data.title}
                          </div>
                          <div className="row-wrap" style={{ gap: 4, marginTop: 4 }}>
                            <Tag>{r.data.area}</Tag>
                            {r.data.origin === 'ai' && r.data.state !== 'approved' && (
                              <Badge tone="ai" size="sm" icon={Sparkles}>
                                AI draft
                              </Badge>
                            )}
                            {r.data.editedBy && <span className="tiny muted">edited by {r.data.editedBy}</span>}
                            {a !== 1 && (
                              <Badge tone="danger" size="sm" icon={AlertTriangle}>
                                {a === 0 ? 'No Accountable' : `${a} Accountables`}
                              </Badge>
                            )}
                          </div>
                        </td>
                        {cols.map((c) => {
                          const v = r.data.cells?.[c.key] || ''
                          const m = RACI_META[v]
                          const busy = busyCell === `${r.id}:${c.key}`
                          return (
                            <td key={c.key} style={{ textAlign: 'center', padding: '6px 2px' }}>
                              <button
                                type="button"
                                onClick={() => cycle(r, c.key)}
                                title={m ? `${m.label} — ${m.text}. Click to change.` : 'Not involved. Click to add.'}
                                style={{ width: 40, height: 34, borderRadius: 8, border: '1px solid', borderColor: (m?.style as any)?.borderColor || 'var(--border)', background: m ? (m.style as any).background : 'transparent', color: m ? (m.style as any).color : 'var(--muted-2)', fontWeight: 750, fontSize: 14, cursor: 'pointer', opacity: busy ? 0.5 : 1, font: 'inherit' }}
                              >
                                {v || '·'}
                              </button>
                            </td>
                          )
                        })}
                        <td>
                          <div className="stack-sm" style={{ alignItems: 'flex-start' }}>
                            {r.data.state === 'approved' ? <StatusPill status="approved" label="Approved" /> : <StatusPill status={r.data.state === 'draft' ? 'needs_update' : 'proposed'} label={r.data.state === 'draft' ? 'Edited' : 'Waiting'} />}
                            <div className="row" style={{ gap: 4 }}>
                              {r.data.state !== 'approved' && (
                                <Button size="sm" variant="secondary" icon={CheckCircle2} disabled={a !== 1} onClick={async () => {
                                  await approve({ id: r.id })
                                  toast('Row approved', 'success')
                                }}>
                                  Approve
                                </Button>
                              )}
                              {String(r.data.key).startsWith('custom_') && <IconButton icon={Trash2} label="Remove this task" size="sm" onClick={async () => {
                                await removeRow({ id: r.id })
                                toast('Task removed')
                              }} />}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="row-wrap" style={{ gap: 16 }}>
            {Object.entries(RACI_META).map(([k, m]) => (
              <span key={k} className="row small" style={{ gap: 8 }}>
                <span style={{ ...m.style, width: 26, height: 22, borderRadius: 6, border: '1px solid', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 750 }}>{k}</span>
                <span>
                  <strong>{m.label}</strong> <span className="muted">— {m.text}</span>
                </span>
              </span>
            ))}
          </div>
        </>
      )}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add a privacy task" icon={Plus} footer={
        <>
          <Button variant="ghost" onClick={() => setAddOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={title.trim().length < 4} onClick={async () => {
            await addRow({ title })
            setTitle('')
            setAddOpen(false)
            toast('Task added — fill in the cells, then approve', 'success')
          }}>
            Add task
          </Button>
        </>
      }>
        <Field label="Task" hint="For example: Review access to the analytics warehouse every quarter">
          <TextInput value={title} onChange={setTitle} autoFocus placeholder="Describe the privacy task" />
        </Field>
      </Modal>
    </Page>
  )
}
