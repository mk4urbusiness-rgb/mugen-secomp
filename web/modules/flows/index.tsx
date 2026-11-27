// Web module: flows — data flows with per-law outcomes, the transfer register, TIAs and the flow map.
import { ArrowLeftRight, Download, FileText, Globe2, Map as MapIcon, Plus, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { runAction, useOrg, useOrgPath, useRecord } from '../../api'
import type { WebModule } from '../../shell/types'
import { Badge, Button, Callout, Card, DateInput, Drawer, EmptyState, Field, fmtDate, Grid, KeyValue, LoadingBlock, Markdown, Page, SearchInput, Select, Stat, StatusPill, Table, Tabs, TextArea, TextInput, Toolbar, toast } from '../../ui'
import { downloadCsv } from '../ropa/common'
import { FlowEditor, FlowTable, OutcomeBadge, RegimeBadges, useFlowData } from './components'
import { MECHANISMS, OUTCOME_COLOR, OUTCOME_LABEL, OUTCOME_ORDER } from './engine'

function FlowTabs({ active }: { active: string }) {
  const p = useOrgPath()
  return (
    <Tabs
      value={active}
      tabs={[
        { key: 'flows', label: 'All flows', icon: ArrowLeftRight, to: p('flows') },
        { key: 'register', label: 'Transfer register', icon: Globe2, to: p('flows/register') },
        { key: 'map', label: 'Flow map', icon: MapIcon, to: p('flows/map') },
      ]}
    />
  )
}

// ------------------------------------------------------------------ all flows
function FlowsPage() {
  const D = useFlowData()
  const [adding, setAdding] = useState(false)
  const [q, setQ] = useState('')
  const [act, setAct] = useState('')
  const [outcome, setOutcome] = useState('')
  const [open, setOpen] = useState<any>(null)
  const assessed = D.flows.map((f: any) => ({ f, a: D.assess(f) }))
  const rows = assessed
    .filter(({ f, a }) => (!act || f.data.activityId === act) && (!outcome || a.outcome === outcome) && (!q || `${f.data.sourceLabel} ${f.data.destLabel} ${D.cname(f.data.sourceCountry)} ${D.cname(f.data.destCountry)}`.toLowerCase().includes(q.toLowerCase())))
    .map((x) => x.f)
    .sort((x: any, y: any) => String(D.actMap.get(x.data.activityId)?.data?.ref || '~').localeCompare(String(D.actMap.get(y.data.activityId)?.data?.ref || '~'), undefined, { numeric: true }))
  const cross = assessed.filter((x) => x.a.crossBorder)
  return (
    <Page
      title="Data flows"
      subtitle="Where personal data goes, judged law by law by the residency engine. Countries are never guessed: every flow needs both ends."
      actions={
        <>
          <Button icon={RefreshCw} onClick={async () => { const r = await runAction('flows', 'assessAll'); toast(`Re-checked ${r.count} flows against the rules`) }}>
            Re-check with the rules
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
            Add flow
          </Button>
        </>
      }
    >
      <FlowTabs active="flows" />
      <Grid cols={4} className="mt-16">
        <Stat label="Flows" value={D.flows.length} icon={ArrowLeftRight} />
        <Stat label="Cross-border" value={cross.length} icon={Globe2} />
        <Stat label="TIA required" value={assessed.filter((x) => x.a.outcome === 'tia_required').length} tone="warning" />
        <Stat label="Restricted" value={assessed.filter((x) => ['restricted', 'prohibited'].includes(x.a.outcome)).length} tone="danger" />
      </Grid>
      <Toolbar className="mt-16" right={<span className="small muted">{rows.length} shown</span>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search places or countries…" />
        <Select value={act} onChange={setAct} options={D.activities.map((a: any) => ({ value: a.id, label: `${a.data.ref || ''} ${a.data.name}` }))} placeholder="All activities" />
        <Select value={outcome} onChange={setOutcome} options={OUTCOME_ORDER.map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))} placeholder="Any outcome" />
      </Toolbar>
      <Card padded={false} className="mt-8">
        {D.loading ? <LoadingBlock /> : <FlowTable flows={rows} onOpen={setOpen} />}
      </Card>
      {adding && <FlowEditor open={adding} onClose={() => setAdding(false)} />}
      <FlowDrawer flow={open} onClose={() => setOpen(null)} />
    </Page>
  )
}

function FlowDrawer({ flow, onClose }: { flow: any; onClose: () => void }) {
  const D = useFlowData()
  const p = useOrgPath()
  const navigate = useNavigate()
  if (!flow) return null
  const a = D.assess(flow)
  const tia = D.tiaFor.get(flow.id)
  const act = D.actMap.get(flow.data.activityId)
  return (
    <Drawer open={!!flow} onClose={onClose} title={`${flow.data.sourceLabel} → ${flow.data.destLabel}`} subtitle={`${D.cname(flow.data.sourceCountry)} → ${D.cname(flow.data.destCountry)}`} width={560}>
      <div className="stack">
        <div className="row-wrap" style={{ gap: 8 }}>
          <OutcomeBadge outcome={a.outcome} />
          {flow.data.origin === 'ai' && <Badge tone="ai">Proposed by AI, confirmed by {flow.data.confirmedBy || 'a person'}</Badge>}
        </div>
        <KeyValue
          cols={1}
          items={[
            { label: 'Activity', value: act ? <a className="clickable" onClick={() => navigate(p(`ropa/${act.id}?tab=flows`))}>{act.data.ref} {act.data.name}</a> : '—' },
            { label: 'What happens', value: flow.data.description },
            { label: 'Data', value: (flow.data.dataCategories || []).map((k: string) => D.catalog.dataCategories.find((x: any) => x.key === k)?.label || k).join(', ') },
            { label: 'Mechanism', value: MECHANISMS.find((m) => m.value === flow.data.mechanism)?.label || flow.data.mechanism },
            { label: 'Contract', value: flow.data.contractRef },
          ]}
        />
        <Card title="What the rules say" compact>
          <div className="stack-sm">
            {a.regimes.map((r, i) => (
              <div key={i}>
                <div className="row" style={{ gap: 8 }}>
                  <strong>{r.label}</strong>
                  <OutcomeBadge outcome={r.outcome} size="sm" />
                </div>
                <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                  {r.reasons.map((x, j) => (
                    <li key={j}>{x}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
        {(a.needsTia || tia) && (
          <Callout tone={tia?.data?.status === 'concluded' ? 'success' : 'warning'} title={tia ? `Transfer assessment: ${tia.data.status === 'concluded' ? 'concluded' : 'draft'}` : 'A transfer impact assessment is needed'}
            action={tia ? <Button size="sm" to={p(`flows/tia/${tia.id}`)}>Open TIA</Button> : <Button size="sm" variant="primary" onClick={async () => { const t = await runAction('flows', 'startTia', { flowId: flow.id }); navigate(p(`flows/tia/${t.id}`)) }}>Start TIA</Button>}>
            {tia?.data?.conclusion || 'Only a person can write the conclusion.'}
          </Callout>
        )}
      </div>
    </Drawer>
  )
}

// ------------------------------------------------------------------ transfer register
function TransferRegister() {
  const D = useFlowData()
  const p = useOrgPath()
  const navigate = useNavigate()
  const rows = D.flows
    .map((f: any) => ({ ...f, _a: D.assess(f), _tia: D.tiaFor.get(f.id) }))
    .filter((f: any) => f._a.crossBorder)
  const withMech = rows.filter((r: any) => r.data.mechanism && r.data.mechanism !== 'none').length
  return (
    <Page
      title="Transfer register"
      subtitle="Every flow that crosses a border: who sends, who receives, the legal mechanism, the TIA and when to review it."
      actions={
        <Button icon={Download} onClick={async () => { const r = await runAction('flows', 'exportRegisterCsv'); downloadCsv(r.filename, r.csv); toast(`Downloaded ${r.filename}`) }}>
          Export CSV
        </Button>
      }
    >
      <FlowTabs active="register" />
      <Grid cols={4} className="mt-16">
        <Stat label="Cross-border flows" value={rows.length} icon={Globe2} />
        <Stat label="With a mechanism" value={`${rows.length ? Math.round((withMech / rows.length) * 100) : 100}%`} tone={withMech === rows.length ? 'success' : 'warning'} />
        <Stat label="TIAs concluded" value={D.tias.filter((t: any) => t.data.status === 'concluded').length} tone="success" icon={ShieldCheck} />
        <Stat label="TIAs to conclude" value={rows.filter((r: any) => r._a.outcome === 'tia_required').length} tone="warning" />
      </Grid>
      <Card padded={false} className="mt-16">
        <Table
          rows={rows}
          empty="No cross-border flows."
          columns={[
            { key: 'ref', label: 'Activity', width: 80, render: (r: any) => <span className="mono small">{D.actMap.get(r.data.activityId)?.data?.ref || '—'}</span> },
            { key: 'exporter', label: 'Exporter', render: (r: any) => <div><div className="strong">{r.data.sourceLabel}</div><div className="small muted">{D.cname(r.data.sourceCountry)}</div></div> },
            { key: 'importer', label: 'Importer', render: (r: any) => <div><div className="strong">{r.data.destLabel}</div><div className="small muted">{D.cname(r.data.destCountry)}</div></div> },
            { key: 'data', label: 'Data', render: (r: any) => <span className="small">{(r.data.dataCategories || []).map((k: string) => D.catalog.dataCategories.find((x: any) => x.key === k)?.label?.split(' (')[0] || k).join(', ')}</span> },
            { key: 'mechanism', label: 'Mechanism', width: 130, render: (r: any) => (r.data.mechanism && r.data.mechanism !== 'none' ? <span className="small">{MECHANISMS.find((m) => m.value === r.data.mechanism)?.label.split(' (')[0]}</span> : <Badge tone="danger">None</Badge>) },
            { key: 'outcome', label: 'Outcome', width: 150, render: (r: any) => <OutcomeBadge outcome={r._a.outcome} /> },
            {
              key: 'tia',
              label: 'TIA',
              width: 130,
              render: (r: any) =>
                r._tia ? (
                  <a className="clickable" onClick={() => navigate(p(`flows/tia/${r._tia.id}`))}>
                    <StatusPill status={r._tia.data.status === 'concluded' ? 'concluded' : 'tia_draft'} label={r._tia.data.status === 'concluded' ? 'Concluded' : 'Draft'} />
                  </a>
                ) : r._a.needsTia ? (
                  <Button size="sm" variant="primary" onClick={async () => { const t = await runAction('flows', 'startTia', { flowId: r.id }); navigate(p(`flows/tia/${t.id}`)) }}>
                    Start TIA
                  </Button>
                ) : (
                  <span className="muted small">Not needed</span>
                ),
            },
            { key: 'contract', label: 'Contract', render: (r: any) => <span className="small">{r.data.contractRef || r._tia?.data?.contractRef || <span className="muted">—</span>}</span> },
            { key: 'review', label: 'Review by', width: 110, render: (r: any) => (r._tia?.data?.reviewDueAt ? <span className="small">{fmtDate(r._tia.data.reviewDueAt)}</span> : <span className="muted small">—</span>), sort: (r: any) => r._tia?.data?.reviewDueAt || '' },
          ]}
        />
      </Card>
    </Page>
  )
}

// ------------------------------------------------------------------ TIA page
function TiaPage() {
  const { id } = useParams()
  const p = useOrgPath()
  const D = useFlowData()
  const { rec, loading } = useRecord('flows.tia', id)
  const [edit, setEdit] = useState<string | null>(null)
  const [concl, setConcl] = useState<{ conclusion: string; residualRisk: string; reviewDueAt: string; measures: string } | null>(null)
  if (loading && !rec) return <LoadingBlock />
  if (!rec) return <Page title="Transfer assessment not found" back={p('flows/register')} />
  const t: any = rec.data
  const dest = D.catalog.countries.find((c: any) => c.code === t.destCountry)
  const flows = (t.flowIds || []).map((fid: string) => D.flows.find((f: any) => f.id === fid)).filter(Boolean)
  const others = D.flows.filter((f: any) => f.data.destCountry === t.destCountry && f.data.sourceCountry !== f.data.destCountry && !(t.flowIds || []).includes(f.id) && D.assess(f).needsTia)
  const c = concl || { conclusion: t.conclusion || '', residualRisk: t.residualRisk || '', reviewDueAt: (t.reviewDueAt || new Date(Date.now() + 365 * 86400000).toISOString()).slice(0, 10), measures: (t.measures || []).join('\n') }
  const setC = (k: string, v: string) => setConcl({ ...c, [k]: v })
  const act = D.actMap.get(t.activityId)
  return (
    <Page
      title={t.title || 'Transfer impact assessment'}
      subtitle={`${t.exporter} → ${t.importer}`}
      badge={<StatusPill status={t.status === 'concluded' ? 'concluded' : 'tia_draft'} label={t.status === 'concluded' ? 'Concluded' : 'Draft'} />}
      back={{ to: p('flows/register'), label: 'Transfer register' }}
      actions={act ? <Button to={p(`ropa/${act.id}?tab=evaluation`)}>Open {act.data.ref}</Button> : undefined}
    >
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: 16 }}>
        <div className="stack">
          <Card
            title="Assessment"
            subtitle="Structured like the EDPB Recommendations 01/2020 (after Schrems II): the transfer, the tool, the destination's law, supplementary measures, steps, review."
            actions={
              <>
                {edit === null && t.draftMd && (
                  <Button size="sm" onClick={() => setEdit(t.draftMd)}>
                    Edit
                  </Button>
                )}
                <Button size="sm" variant="ai" icon={Sparkles} onClick={async () => { await runAction('flows', 'draftTia', { id: rec.id }); setEdit(null); toast('AI draft ready — check every statement', 'info') }}>
                  {t.draftMd ? 'Redraft with AI' : 'Draft with AI'}
                </Button>
              </>
            }
          >
            {edit !== null ? (
              <div className="stack-sm">
                <TextArea value={edit} onChange={setEdit} rows={22} mono />
                <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="ghost" onClick={() => setEdit(null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={async () => { await runAction('flows', 'saveTia', { id: rec.id, draftMd: edit }); setEdit(null); toast('Draft saved') }}>
                    Save draft
                  </Button>
                </div>
              </div>
            ) : t.draftMd ? (
              <div className="stack-sm">
                {t.origin === 'ai' && <Badge tone="ai" icon={Sparkles}>AI draft — not checked yet</Badge>}
                {t.origin === 'ai_edited' && <Badge tone="info">AI draft, edited by a person</Badge>}
                <Markdown text={t.draftMd} />
              </div>
            ) : (
              <EmptyState icon={FileText} title="No draft yet" text="“Draft with AI” writes a first version from the flow, the importer and the country-law notes in the law library." />
            )}
          </Card>
          <Card title="Flows covered" subtitle="One TIA can cover several flows to the same importer and country.">
            <div className="stack-sm">
              {flows.map((f: any) => (
                <div key={f.id} className="row-between" style={{ gap: 8 }}>
                  <div>
                    <div className="strong small">
                      {f.data.sourceLabel} → {f.data.destLabel}
                    </div>
                    <div className="tiny muted">
                      {D.cname(f.data.sourceCountry)} → {D.cname(f.data.destCountry)}
                    </div>
                  </div>
                  <RegimeBadges a={D.assess(f)} />
                </div>
              ))}
              {others.length > 0 && (
                <Select
                  value=""
                  onChange={async (fid) => {
                    if (!fid) return
                    await runAction('flows', 'addFlowToTia', { id: rec.id, flowId: fid })
                    toast('Flow added to this TIA')
                  }}
                  options={others.map((f: any) => ({ value: f.id, label: `Add: ${f.data.sourceLabel} → ${f.data.destLabel}` }))}
                  placeholder="Reuse this TIA for another flow to the same country…"
                />
              )}
            </div>
          </Card>
        </div>
        <div className="stack">
          <Card title="Conclusion" subtitle="Your words, not the model's. Only a person can conclude a TIA." tone={t.status === 'concluded' ? 'success' : undefined}>
            {t.status === 'concluded' && !concl ? (
              <div className="stack-sm">
                <div style={{ whiteSpace: 'pre-wrap' }}>{t.conclusion}</div>
                <KeyValue cols={1} items={[{ label: 'Residual risk', value: <StatusPill status={t.residualRisk} /> }, { label: 'Concluded', value: `${t.concludedBy}, ${fmtDate(t.concludedAt)}` }, { label: 'Review by', value: fmtDate(t.reviewDueAt) }, { label: 'Measures', value: (t.measures || []).join('; ') }]} />
                <div className="row" style={{ gap: 8 }}>
                  <Button size="sm" onClick={() => setConcl(c)}>
                    Edit conclusion
                  </Button>
                  <Button size="sm" variant="ghost" onClick={async () => { await runAction('flows', 'reopenTia', { id: rec.id }); toast('TIA reopened — the flow needs a conclusion again', 'info') }}>
                    Reopen
                  </Button>
                </div>
              </div>
            ) : (
              <div className="stack-sm">
                <Field label="Conclusion — your words, not the model's" required hint={`${c.conclusion.trim().length} characters (at least 30)`}>
                  <TextArea value={c.conclusion} onChange={(v) => setC('conclusion', v)} rows={6} placeholder="Can the transfer continue? On what conditions? Why?" />
                </Field>
                <Field label="Residual risk" required>
                  <Select value={c.residualRisk} onChange={(v) => setC('residualRisk', v)} options={['low', 'medium', 'high']} />
                </Field>
                <Field label="Supplementary measures" hint="One per line">
                  <TextArea value={c.measures} onChange={(v) => setC('measures', v)} rows={3} />
                </Field>
                <Field label="Review by">
                  <DateInput value={c.reviewDueAt} onChange={(v) => setC('reviewDueAt', v)} />
                </Field>
                <Button
                  variant="primary"
                  block
                  disabled={c.conclusion.trim().length < 30 || !c.residualRisk}
                  onClick={async () => {
                    await runAction('flows', 'concludeTia', { id: rec.id, conclusion: c.conclusion, residualRisk: c.residualRisk, reviewDueAt: new Date(c.reviewDueAt).toISOString(), measures: c.measures.split('\n').map((x) => x.trim()).filter(Boolean) })
                    setConcl(null)
                    toast('TIA concluded — the flow is re-checked and the activity unblocked')
                  }}
                >
                  Conclude the TIA
                </Button>
              </div>
            )}
          </Card>
          <Card title={`Law notes: ${dest?.name || t.destCountry}`} subtitle="From the law library">
            <div className="small">{dest?.lawNotes || 'No notes for this country yet.'}</div>
            <div className="row-wrap mt-8" style={{ gap: 6 }}>
              <Badge tone={dest?.euAdequacy === 'full' ? 'success' : dest?.euAdequacy === 'partial' ? 'warning' : 'danger'}>EU adequacy: {dest?.euAdequacy || '—'}</Badge>
              <Badge tone={dest?.ukAdequacy === 'full' ? 'success' : dest?.ukAdequacy === 'partial' ? 'warning' : 'danger'}>UK adequacy: {dest?.ukAdequacy || '—'}</Badge>
            </div>
          </Card>
          <Card title="Contract" compact>
            <ContractRef id={rec.id} value={t.contractRef || ''} />
          </Card>
        </div>
      </div>
    </Page>
  )
}

function ContractRef({ id, value }: { id: string; value: string }) {
  const [v, setV] = useState(value)
  return (
    <div className="row" style={{ gap: 8 }}>
      <TextInput value={v} onChange={setV} placeholder="e.g. SCCs Module 2, signed 2026-03-01" />
      <Button size="sm" disabled={v === value} onClick={async () => { await runAction('flows', 'saveTia', { id, contractRef: v }); toast('Saved') }}>
        Save
      </Button>
    </div>
  )
}

// ------------------------------------------------------------------ flow map (SVG)
function FlowMap() {
  const D = useFlowData()
  const { org } = useOrg()
  const [act, setAct] = useState('')
  const flows = D.flows.filter((f: any) => !act || f.data.activityId === act)
  const home = org?.data?.country || 'IN'
  const layout = useMemo(() => {
    const nodes = new Map<string, { key: string; label: string; country: string; type: string; col: number; row: number }>()
    const keyOf = (type: string, id: string | null, label: string, country: string) => `${type}:${id || ''}:${label}:${country}`
    for (const f of flows) {
      const d: any = f.data
      const s = keyOf(d.sourceType, d.sourceId, d.sourceLabel, d.sourceCountry)
      const t = keyOf(d.destType, d.destId, d.destLabel, d.destCountry)
      if (!nodes.has(s)) nodes.set(s, { key: s, label: d.sourceLabel, country: d.sourceCountry, type: d.sourceType, col: 0, row: 0 })
      if (!nodes.has(t)) nodes.set(t, { key: t, label: d.destLabel, country: d.destCountry, type: d.destType, col: 0, row: 0 })
    }
    const countries = Array.from(new Set(Array.from(nodes.values()).map((n) => n.country))).sort((a, b) => (a === home ? -1 : b === home ? 1 : D.cname(a).localeCompare(D.cname(b))))
    const perCol = new Map<string, number>()
    for (const n of Array.from(nodes.values()).sort((a, b) => a.label.localeCompare(b.label))) {
      n.col = countries.indexOf(n.country)
      n.row = perCol.get(n.country) || 0
      perCol.set(n.country, n.row + 1)
    }
    const edges = flows.map((f: any) => {
      const d: any = f.data
      return { id: f.id, s: nodes.get(keyOf(d.sourceType, d.sourceId, d.sourceLabel, d.sourceCountry))!, t: nodes.get(keyOf(d.destType, d.destId, d.destLabel, d.destCountry))!, a: D.assess(f), f }
    })
    const maxRows = Math.max(1, ...Array.from(perCol.values()))
    return { nodes: Array.from(nodes.values()), countries, edges, maxRows }
  }, [flows, D.catalog, home])
  const COLW = 300
  const NW = 200
  const NH = 46
  const ROWH = 78
  const W = Math.max(640, layout.countries.length * COLW + 40)
  const H = 90 + layout.maxRows * ROWH + 30
  const nx = (n: any) => 30 + n.col * COLW
  const ny = (n: any) => 74 + n.row * ROWH
  const [hover, setHover] = useState<string | null>(null)
  return (
    <Page title="Flow map" subtitle="Nodes grouped by country; arrows coloured by what the rules say. Hover an arrow to see why.">
      <FlowTabs active="map" />
      <Toolbar
        className="mt-16"
        right={
          <div className="row-wrap" style={{ gap: 10 }}>
            {OUTCOME_ORDER.map((o) => (
              <span key={o} className="row small" style={{ gap: 5 }}>
                <span style={{ width: 18, height: 3, borderRadius: 2, background: OUTCOME_COLOR[o], display: 'inline-block' }} />
                {OUTCOME_LABEL[o]}
              </span>
            ))}
          </div>
        }
      >
        <Select value={act} onChange={setAct} options={D.activities.map((a: any) => ({ value: a.id, label: `${a.data.ref || ''} ${a.data.name}` }))} placeholder="All activities" />
      </Toolbar>
      <Card padded={false} className="mt-8">
        {!flows.length ? (
          <EmptyState icon={MapIcon} title="No flows to draw" text="Add flows, or pick another activity." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: Math.min(W, 900), display: 'block' }} role="img" aria-label="Map of data flows by country">
              <defs>
                {OUTCOME_ORDER.map((o) => (
                  <marker key={o} id={`arrow-${o}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0,0 L10,5 L0,10 z" fill={OUTCOME_COLOR[o]} />
                  </marker>
                ))}
              </defs>
              {layout.countries.map((c, i) => {
                const meta = D.catalog.countries.find((x: any) => x.code === c)
                return (
                  <g key={c}>
                    <rect x={14 + i * COLW} y={14} width={NW + 32} height={H - 28} rx={12} fill="var(--surface-2)" stroke="var(--border)" />
                    <text x={30 + i * COLW} y={40} fontSize={14} fontWeight={600} fill="var(--text)">
                      {D.cname(c)}
                    </text>
                    <text x={30 + i * COLW} y={57} fontSize={11} fill="var(--muted)">
                      {c === home ? 'Home country' : meta?.eea ? 'EEA' : `EU adequacy: ${meta?.euAdequacy || '—'}`}
                    </text>
                  </g>
                )
              })}
              {layout.edges.map((e) => {
                if (!e.s || !e.t) return null
                const color = OUTCOME_COLOR[e.a.outcome]
                const same = e.s.col === e.t.col
                const sx = nx(e.s) + (same || e.t.col > e.s.col ? NW : 0)
                const tx = nx(e.t) + (same ? NW : e.t.col > e.s.col ? 0 : NW)
                const sy = ny(e.s) + NH / 2
                const ty = ny(e.t) + NH / 2
                const dx = same ? 46 : (tx - sx) / 2
                const span = Math.abs(e.t.col - e.s.col)
                // Arrows that cross a middle column run through the gap between rows, so they never pass behind a box.
                const lane = ny(e.s) + NH + (ROWH - NH) / 2 + ((layout.edges.indexOf(e) % 3) - 1) * 4
                const dir = e.t.col > e.s.col ? 1 : -1
                const d = same
                  ? `M${sx},${sy} C${sx + dx},${sy} ${tx + dx},${ty} ${tx},${ty}`
                  : span > 1
                    ? `M${sx},${sy} C${sx + 30 * dir},${sy} ${sx + 30 * dir},${lane} ${sx + 60 * dir},${lane} L${tx - 60 * dir},${lane} C${tx - 30 * dir},${lane} ${tx - 30 * dir},${ty} ${tx},${ty}`
                    : `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}`
                const on = hover === e.id
                return (
                  <g key={e.id} onMouseEnter={() => setHover(e.id)} onMouseLeave={() => setHover(null)} style={{ cursor: 'default' }}>
                    <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                    <path d={d} fill="none" stroke={color} strokeWidth={on ? 3.5 : 2.2} opacity={hover && !on ? 0.35 : 0.95} markerEnd={`url(#arrow-${e.a.outcome})`} strokeDasharray={e.a.outcome === 'tia_required' ? '6 4' : undefined} />
                    <title>{`${e.f.data.sourceLabel} → ${e.f.data.destLabel}: ${e.a.summary}`}</title>
                  </g>
                )
              })}
              {layout.nodes.map((n) => (
                <g key={n.key}>
                  <rect x={nx(n)} y={ny(n)} width={NW} height={NH} rx={9} fill="var(--surface)" stroke="var(--border-strong)" />
                  <text x={nx(n) + 12} y={ny(n) + 20} fontSize={12.5} fontWeight={600} fill="var(--text)">
                    {n.label.length > 28 ? n.label.slice(0, 27) + '…' : n.label}
                  </text>
                  <text x={nx(n) + 12} y={ny(n) + 36} fontSize={10.5} fill="var(--muted)">
                    {n.type === 'external' ? 'People / devices' : n.type.charAt(0).toUpperCase() + n.type.slice(1)}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}
      </Card>
      {hover && (() => {
        const e = layout.edges.find((x) => x.id === hover)
        if (!e) return null
        return (
          <Callout tone={e.a.outcome === 'allowed' ? 'success' : e.a.outcome === 'allowed_with_safeguards' ? 'info' : e.a.outcome === 'tia_required' ? 'warning' : 'danger'} title={`${e.f.data.sourceLabel} → ${e.f.data.destLabel}`} className="mt-8">
            {e.a.summary}
          </Callout>
        )
      })()}
    </Page>
  )
}

export const module: WebModule = {
  id: 'flows',
  nav: [
    { label: 'Data flows', path: 'flows', group: 'phase2', icon: ArrowLeftRight, order: 30 },
    { label: 'Transfer register', path: 'flows/register', group: 'phase2', icon: Globe2, order: 31 },
  ],
  routes: [
    { path: 'flows', element: <FlowsPage /> },
    { path: 'flows/register', element: <TransferRegister /> },
    { path: 'flows/map', element: <FlowMap /> },
    { path: 'flows/tia/:id', element: <TiaPage /> },
  ],
}
