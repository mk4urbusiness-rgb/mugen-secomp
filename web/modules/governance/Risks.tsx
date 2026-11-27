// Risk method (5 × 5 matrix, bands, appetite and escalation) and the organisation-wide risk register
// over the shared `risk` records, with accept / mitigate / close decisions.
import { CheckCircle2, Gauge, PenLine, Plus, RotateCcw, ShieldAlert, ShieldCheck, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAction, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, Card, Drawer, Dropdown, EmptyState, Field, FormRow, fmtDate, Grid, HeatMap, LoadingBlock, Markdown, MenuItem, Modal, NumberInput, Page, PersonName, PersonSelect, Select, Stat, StatusPill, Table, Tabs, Tag, TextArea, TextInput, toast } from '../../ui'
import { BAND_LEVEL, BAND_STYLE, bandOf, DEFAULT_BANDS, MODULE_LABEL, scoreOf } from './shared'

const DEFAULT_L = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain']
const DEFAULT_I = ['Minimal', 'Minor', 'Moderate', 'Major', 'Severe']

export function RisksPage() {
  const { items: methods, loading: mLoading } = useRecords('governance.risk_method')
  const { items: risks, loading } = useRecords('risk')
  const saveMethod = useAction('governance', 'saveRiskMethod')
  const approveMethod = useAction('governance', 'approveRiskMethod')
  const draftAppetite = useAction('governance', 'draftAppetite')
  const decide = useAction('governance', 'decideRisk')
  const [filter, setFilter] = useState('open')
  const [cellFilter, setCellFilter] = useState<{ l: number; i: number } | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [acceptRisk, setAcceptRisk] = useState<any>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [showStatement, setShowStatement] = useState(false)

  const method = methods[0]
  const md = { likelihoodLabels: DEFAULT_L, impactLabels: DEFAULT_I, bands: DEFAULT_BANDS, appetite: 15, ...(method?.data || {}) }
  const appetite = Number(md.appetite) || 15
  const isOpen = (r: any) => ['open', 'proposed'].includes(r.data.status)
  const open = risks.filter(isOpen)
  const above = open.filter((r) => scoreOf(r.data) >= appetite)

  // 5 × 5 counts (rows: impact 5 → 1, cols: likelihood 1 → 5)
  const grid = [5, 4, 3, 2, 1].map((imp) => [1, 2, 3, 4, 5].map((lik) => open.filter((r) => Number(r.data.likelihood) === lik && Number(r.data.impact) === imp).length))
  const list = useMemo(() => {
    let l = risks
    if (filter === 'open') l = l.filter(isOpen)
    else if (filter === 'above') l = l.filter((r) => isOpen(r) && scoreOf(r.data) >= appetite)
    else if (filter !== 'all') l = l.filter((r) => r.data.status === filter)
    if (cellFilter) l = l.filter((r) => Number(r.data.likelihood) === cellFilter.l && Number(r.data.impact) === cellFilter.i)
    return [...l].sort((a, b) => scoreOf(b.data) - scoreOf(a.data))
  }, [risks, filter, cellFilter, appetite])
  const openRec = openId ? risks.find((r) => r.id === openId) : null

  const quick = async (r: any, decision: string, msg: string) => {
    await decide({ id: r.id, decision })
    toast(msg, 'success')
  }

  return (
    <Page
      title="Risk method and register"
      subtitle="One way to score privacy risk across the whole organisation, how much risk you are willing to accept, and every risk raised by any module."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>
          Add a risk
        </Button>
      }
    >
      <Grid cols={4} gap={12}>
        <Stat label="Open risks" value={open.length} hint={`${risks.length} in the register`} icon={ShieldAlert} />
        <Stat label="Above appetite" value={above.length} hint={`Score ${appetite} or more — committee decides`} icon={Gauge} tone={above.length ? 'danger' : 'success'} onClick={() => setFilter('above')} />
        <Stat label="Accepted" value={risks.filter((r) => r.data.status === 'accepted').length} hint="Kept on purpose, with a reason" icon={CheckCircle2} onClick={() => setFilter('accepted')} />
        <Stat label="Mitigated or closed" value={risks.filter((r) => ['mitigated', 'closed'].includes(r.data.status)).length} icon={ShieldCheck} tone="success" onClick={() => setFilter('mitigated')} />
      </Grid>

      {mLoading && !method ? (
        <LoadingBlock height={200} />
      ) : (
        <Grid cols={2} gap={16}>
          <Card title="Risk matrix" subtitle="Open risks by likelihood × impact. Click a cell to filter the register." icon={Gauge}>
            <HeatMap
              rows={[5, 4, 3, 2, 1].map((i) => `${i} · ${md.impactLabels[i - 1]}`)}
              cols={[1, 2, 3, 4, 5].map((l) => (
                <span key={l} style={{ display: 'inline-block', whiteSpace: 'normal', lineHeight: 1.15, maxWidth: 64 }}>
                  {l} · {md.likelihoodLabels[l - 1]}
                </span>
              ))}
              rowTitle="Impact"
              colTitle="Likelihood"
              values={grid}
              level={(_v, r, c) => BAND_LEVEL[bandOf((5 - r) * (c + 1), md.bands).tone] || 1}
              display={(v, r, c) => (
                <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.05 }}>
                  <span style={{ fontSize: v ? 15 : 11, fontWeight: v ? 800 : 500, opacity: v ? 1 : 0.55 }}>{v || (5 - r) * (c + 1)}</span>
                  {v ? <span style={{ fontSize: 9.5, fontWeight: 500 }}>{v === 1 ? 'risk' : 'risks'}</span> : null}
                </span>
              )}
              onCellClick={(r, c) => {
                const next = { l: c + 1, i: 5 - r }
                setCellFilter(cellFilter && cellFilter.l === next.l && cellFilter.i === next.i ? null : next)
                setFilter('all')
              }}
            />
            <div className="row-wrap" style={{ gap: 8, marginTop: 10 }}>
              {(md.bands || DEFAULT_BANDS).map((b: any) => (
                <span key={b.label} className="tiny strong" style={{ ...BAND_STYLE[b.tone], padding: '2px 8px', borderRadius: 6 }}>
                  {b.label} {b.min}–{b.max}
                </span>
              ))}
            </div>
          </Card>

          <Card
            title="Appetite and escalation"
            subtitle={method ? (method.data.status === 'approved' ? `Approved by ${method.data.approvedBy} on ${fmtDate(method.data.approvedAt)} · version ${method.data.version || 1}` : 'Draft — waiting for approval') : 'Not set yet — using the default method'}
            icon={ShieldCheck}
            actions={
              <div className="row">
                <StatusPill status={method?.data.status || 'draft'} />
                <Button size="sm" icon={PenLine} onClick={() => setEditOpen(true)}>
                  Edit
                </Button>
                {method?.data.status !== 'approved' && (
                  <Button size="sm" variant="primary" icon={CheckCircle2} onClick={async () => {
                    await approveMethod()
                    toast('Risk method approved', 'success')
                  }}>
                    Approve
                  </Button>
                )}
              </div>
            }
          >
            <div className="stack">
              <div className="row" style={{ gap: 16, alignItems: 'center' }}>
                <div style={{ ...BAND_STYLE.danger, borderRadius: 12, padding: '10px 16px', textAlign: 'center', minWidth: 90 }}>
                  <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{appetite}</div>
                  <div className="tiny strong">appetite</div>
                </div>
                <div className="small" style={{ color: 'var(--text-2)' }}>
                  {md.escalation || `Any risk with a residual score of ${appetite} or more needs the steering committee to accept it.`}
                </div>
              </div>
              {above.length > 0 && (
                <Callout tone="danger" title={`${above.length} open risk${above.length === 1 ? ' is' : 's are'} above the appetite`}>
                  {above.map((r) => r.data.title).join('; ')} — these go on the next committee agenda automatically.
                </Callout>
              )}
              {md.statementMd ? (
                <div>
                  <Button size="sm" variant="ghost" onClick={() => setShowStatement(!showStatement)}>
                    {showStatement ? 'Hide' : 'Read'} the risk-appetite statement
                  </Button>
                  {showStatement && (
                    <div style={{ marginTop: 8 }}>
                      {method?.data.statementOrigin === 'ai' ? <AiCard title="Risk-appetite statement" body={md.statementMd} /> : <Markdown text={md.statementMd} compact />}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => {
                    await draftAppetite()
                    setShowStatement(true)
                    toast('Risk-appetite statement drafted', 'ai')
                  }}>
                    Draft the appetite statement with AI
                  </Button>
                </div>
              )}
            </div>
          </Card>
        </Grid>
      )}

      <Card
        title="Risk register"
        subtitle="Every risk raised in any module — DPIAs, transfers, vendors, audits — in one place"
        padded={false}
        actions={
          cellFilter ? (
            <Tag onRemove={() => setCellFilter(null)}>
              Likelihood {cellFilter.l} × impact {cellFilter.i}
            </Tag>
          ) : undefined
        }
      >
        <div style={{ padding: '10px 14px 0' }}>
          <Tabs
            variant="pills"
            value={filter}
            onChange={setFilter}
            tabs={[
              { key: 'open', label: 'Open', count: open.length },
              { key: 'above', label: 'Above appetite', count: above.length },
              { key: 'accepted', label: 'Accepted' },
              { key: 'mitigated', label: 'Mitigated' },
              { key: 'closed', label: 'Closed' },
              { key: 'all', label: 'All', count: risks.length },
            ]}
          />
        </div>
        <Table
          loading={loading}
          rows={list}
          onRowClick={(r: any) => setOpenId(r.id)}
          empty="No risks in this view."
          columns={[
            {
              key: 'title',
              label: 'Risk',
              render: (r: any) => (
                <div style={{ minWidth: 0 }}>
                  <div className="strong" style={{ lineHeight: 1.35 }}>
                    {r.data.title}
                  </div>
                  <div className="tiny muted" style={{ marginTop: 2, maxWidth: 520 }}>
                    {r.data.treatment ? `Treatment: ${r.data.treatment}` : r.data.description}
                  </div>
                </div>
              ),
            },
            { key: 'sourceModule', label: 'From', width: 120, render: (r: any) => <Tag>{MODULE_LABEL[r.data.sourceModule] || r.data.sourceModule || 'Manual'}</Tag> },
            { key: 'ownerPersonId', label: 'Owner', width: 170, render: (r: any) => <PersonName id={r.data.ownerPersonId} /> },
            {
              key: 'score',
              label: 'Score',
              width: 120,
              sort: (r: any) => scoreOf(r.data),
              render: (r: any) => {
                const s = scoreOf(r.data)
                const b = bandOf(s, md.bands)
                return (
                  <span className="row" style={{ gap: 6 }}>
                    <span className="strong" style={{ ...BAND_STYLE[b.tone], borderRadius: 6, padding: '2px 8px', minWidth: 30, textAlign: 'center' }}>
                      {s}
                    </span>
                    <span className="tiny muted">
                      {r.data.likelihood}×{r.data.impact}
                    </span>
                  </span>
                )
              },
            },
            {
              key: 'status',
              label: 'Status',
              width: 150,
              render: (r: any) => (
                <div className="stack-sm" style={{ gap: 3, alignItems: 'flex-start' }}>
                  <StatusPill status={r.data.status} />
                  {isOpen(r) && scoreOf(r.data) >= appetite && <Badge tone="danger" size="sm">Needs committee</Badge>}
                  {r.data.origin === 'ai' && <Badge tone="ai" size="sm">AI-proposed</Badge>}
                </div>
              ),
            },
            {
              key: 'x',
              label: '',
              width: 120,
              sort: false,
              render: (r: any) => (
                <div onClick={(e) => e.stopPropagation()}>
                  <Dropdown trigger={<Button size="sm">Decide</Button>} width={220}>
                    {r.data.status === 'proposed' && <MenuItem icon={CheckCircle2} onClick={() => quick(r, 'confirm', 'Risk confirmed and added to the register')}>Confirm the risk</MenuItem>}
                    {isOpen(r) && <MenuItem icon={ShieldCheck} onClick={() => setAcceptRisk(r)}>Accept the risk…</MenuItem>}
                    {isOpen(r) && <MenuItem icon={CheckCircle2} onClick={() => quick(r, 'mitigate', 'Marked as mitigated')}>Mark as mitigated</MenuItem>}
                    {r.data.status !== 'closed' && <MenuItem icon={X} onClick={() => quick(r, 'close', 'Risk closed')}>Close</MenuItem>}
                    {!isOpen(r) && <MenuItem icon={RotateCcw} onClick={() => quick(r, 'reopen', 'Risk reopened')}>Reopen</MenuItem>}
                  </Dropdown>
                </div>
              ),
            },
          ]}
        />
      </Card>

      <MethodModal open={editOpen} onClose={() => setEditOpen(false)} md={md} save={saveMethod} />
      <AddRiskModal open={addOpen} onClose={() => setAddOpen(false)} md={md} />
      <Modal
        open={!!acceptRisk}
        onClose={() => setAcceptRisk(null)}
        title="Accept this risk"
        subtitle={acceptRisk ? `${acceptRisk.data.title} — score ${scoreOf(acceptRisk.data)}` : ''}
        icon={ShieldCheck}
        footer={null}
      >
        {acceptRisk && <AcceptForm r={acceptRisk} appetite={appetite} onDone={() => setAcceptRisk(null)} />}
      </Modal>
      <Drawer open={!!openRec} onClose={() => setOpenId(null)} title={openRec?.data.title} subtitle={openRec ? `${MODULE_LABEL[openRec.data.sourceModule] || 'Manual'} · ${openRec.data.origin === 'ai' ? 'proposed by AI' : 'raised by a person'}` : ''} width={560}>
        {openRec && <RiskDetail r={openRec} md={md} />}
      </Drawer>
    </Page>
  )
}

function AcceptForm({ r, appetite, onDone }: { r: any; appetite: number; onDone: () => void }) {
  const decide = useAction('governance', 'decideRisk')
  const [note, setNote] = useState('')
  const aboveIt = scoreOf(r.data) >= appetite
  return (
    <div className="stack">
      {aboveIt ? (
        <Callout tone="danger" title="Above the appetite">
          This risk scores {scoreOf(r.data)}, at or above the appetite of {appetite}. Only the steering committee can accept it — record the decision and the meeting.
        </Callout>
      ) : (
        <Callout tone="info">Within the appetite — the risk owner can accept it. Record why.</Callout>
      )}
      <Field label={aboveIt ? 'Committee decision' : 'Why it is acceptable'} required={aboveIt}>
        <TextArea value={note} onChange={setNote} rows={3} placeholder={aboveIt ? 'e.g. Accepted by the steering committee on 23 Sep until the age gate ships in Feb 2027' : 'e.g. Low impact, and the fix costs more than the harm'} />
      </Field>
      <div className="small muted">Accepted risks are reviewed again in 90 days.</div>
      <div className="row">
        <Button variant="primary" icon={ShieldCheck} disabled={aboveIt && note.trim().length < 10} onClick={async () => {
          await decide({ id: r.id, decision: 'accept', note })
          toast('Risk accepted', 'success')
          onDone()
        }}>
          Accept risk
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function RiskDetail({ r, md }: { r: any; md: any }) {
  const update = useAction('governance', 'updateRisk')
  const [f, setF] = useState<any>({})
  useEffect(() => setF({ likelihood: String(r.data.likelihood || 3), impact: String(r.data.impact || 3), ownerPersonId: r.data.ownerPersonId || '', treatment: r.data.treatment || '' }), [r.id])
  const s = Number(f.likelihood || 0) * Number(f.impact || 0)
  const b = bandOf(s, md.bands)
  return (
    <div className="stack">
      <div className="row-wrap">
        <StatusPill status={r.data.status} />
        <span className="strong" style={{ ...BAND_STYLE[b.tone], borderRadius: 6, padding: '2px 8px' }}>
          {b.label} · {s}
        </span>
      </div>
      {r.data.description && <div>{r.data.description}</div>}
      {r.data.acceptanceNote && (
        <Callout tone="info" title={`Accepted by ${r.data.acceptedBy} on ${fmtDate(r.data.acceptedAt)}`}>
          {r.data.acceptanceNote}
        </Callout>
      )}
      <FormRow cols={2}>
        <Field label="Likelihood">
          <Select value={f.likelihood} onChange={(v) => setF({ ...f, likelihood: v })} options={md.likelihoodLabels.map((l: string, i: number) => ({ value: String(i + 1), label: `${i + 1} · ${l}` }))} allowEmpty={false} />
        </Field>
        <Field label="Impact">
          <Select value={f.impact} onChange={(v) => setF({ ...f, impact: v })} options={md.impactLabels.map((l: string, i: number) => ({ value: String(i + 1), label: `${i + 1} · ${l}` }))} allowEmpty={false} />
        </Field>
      </FormRow>
      <Field label="Owner">
        <PersonSelect value={f.ownerPersonId} onChange={(v) => setF({ ...f, ownerPersonId: v })} />
      </Field>
      <Field label="Treatment" hint="What will reduce the risk, and by when">
        <TextArea value={f.treatment} onChange={(v) => setF({ ...f, treatment: v })} rows={3} />
      </Field>
      <div>
        <Button variant="primary" onClick={async () => {
          await update({ id: r.id, likelihood: Number(f.likelihood), impact: Number(f.impact), ownerPersonId: f.ownerPersonId || null, treatment: f.treatment })
          toast('Risk updated', 'success')
        }}>
          Save changes
        </Button>
      </div>
    </div>
  )
}

function MethodModal({ open, onClose, md, save }: { open: boolean; onClose: () => void; md: any; save: (b: any) => Promise<any> }) {
  const [f, setF] = useState<any>(null)
  useEffect(() => {
    if (open) setF({ appetite: md.appetite, likelihoodLabels: [...md.likelihoodLabels], impactLabels: [...md.impactLabels] })
  }, [open])
  if (!f) return null
  return (
    <Modal open={open} onClose={onClose} title="Edit the risk method" subtitle="Saving creates a new version that needs approval again." icon={PenLine} width={640} footer={
      <>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={async () => {
          await save(f)
          toast('Risk method saved — approve it to make it official', 'success')
          onClose()
        }}>
          Save new version
        </Button>
      </>
    }>
      <div className="stack">
        <Field label="Appetite threshold" hint="Risks scoring this or more need the steering committee to accept them (1–25).">
          <NumberInput value={f.appetite} onChange={(v) => setF({ ...f, appetite: v ?? 15 })} min={1} max={25} />
        </Field>
        <FormRow cols={2}>
          <Field label="Likelihood labels (1 → 5)">
            <div className="stack-sm">
              {f.likelihoodLabels.map((l: string, i: number) => (
                <TextInput key={i} value={l} onChange={(v) => setF({ ...f, likelihoodLabels: f.likelihoodLabels.map((x: string, j: number) => (j === i ? v : x)) })} />
              ))}
            </div>
          </Field>
          <Field label="Impact labels (1 → 5)">
            <div className="stack-sm">
              {f.impactLabels.map((l: string, i: number) => (
                <TextInput key={i} value={l} onChange={(v) => setF({ ...f, impactLabels: f.impactLabels.map((x: string, j: number) => (j === i ? v : x)) })} />
              ))}
            </div>
          </Field>
        </FormRow>
      </div>
    </Modal>
  )
}

function AddRiskModal({ open, onClose, md }: { open: boolean; onClose: () => void; md: any }) {
  const add = useAction('governance', 'addRisk')
  const blank = { title: '', description: '', likelihood: '3', impact: '3', ownerPersonId: '', treatment: '' }
  const [f, setF] = useState<any>(blank)
  const s = Number(f.likelihood) * Number(f.impact)
  const b = bandOf(s, md.bands)
  return (
    <Modal open={open} onClose={onClose} title="Add a risk" icon={Plus} width={620} footer={
      <>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={f.title.trim().length < 5} onClick={async () => {
          await add({ ...f, likelihood: Number(f.likelihood), impact: Number(f.impact) })
          toast('Risk added to the register', 'success')
          setF(blank)
          onClose()
        }}>
          Add risk
        </Button>
      </>
    }>
      <div className="stack">
        <Field label="Title" required>
          <TextInput value={f.title} onChange={(v) => setF({ ...f, title: v })} placeholder="e.g. Support agents can see full cycle history" />
        </Field>
        <Field label="What could happen">
          <TextArea value={f.description} onChange={(v) => setF({ ...f, description: v })} rows={2} />
        </Field>
        <FormRow cols={3}>
          <Field label="Likelihood">
            <Select value={f.likelihood} onChange={(v) => setF({ ...f, likelihood: v })} options={md.likelihoodLabels.map((l: string, i: number) => ({ value: String(i + 1), label: `${i + 1} · ${l}` }))} allowEmpty={false} />
          </Field>
          <Field label="Impact">
            <Select value={f.impact} onChange={(v) => setF({ ...f, impact: v })} options={md.impactLabels.map((l: string, i: number) => ({ value: String(i + 1), label: `${i + 1} · ${l}` }))} allowEmpty={false} />
          </Field>
          <Field label="Score">
            <div className="strong" style={{ ...BAND_STYLE[b.tone], borderRadius: 8, padding: '7px 10px', textAlign: 'center' }}>
              {s} · {b.label}
            </div>
          </Field>
        </FormRow>
        <Field label="Owner">
          <PersonSelect value={f.ownerPersonId} onChange={(v) => setF({ ...f, ownerPersonId: v })} />
        </Field>
        <Field label="Treatment">
          <TextArea value={f.treatment} onChange={(v) => setF({ ...f, treatment: v })} rows={2} placeholder="What will reduce it" />
        </Field>
      </div>
    </Modal>
  )
}
