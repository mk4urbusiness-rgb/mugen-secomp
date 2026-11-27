// Gap assessment pages: the assessments list, the assessment page (checklist · by law · exclusions · heat map · actions).
import { AlertTriangle, Camera, CheckCircle2, ClipboardCheck, FileBarChart, Flame, ListChecks, Paperclip, Plus, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, ConfirmButton, EmptyState, Field, Grid, HeatMap, LoadingBlock, Modal, MultiSelect, NumberInput, Page, PersonName, ProgressBar, Ring, SearchInput, Select, Sparkline, Stat, Table, Tabs, TextInput, toast, Toolbar } from '../../ui'
import { ByLawTab, ExclusionsTab } from './ByLaw'
import { ControlDrawer } from './ControlDrawer'
import { ControlStatusPill, FwBadge, fmtShortDate, heatLevel, MaturityMeter, PriorityBadge, useGapData } from './bits'
import { buildView, CONTROL_STATUS_LABELS, controlsInScope, maturityLabel } from './logic'
import type { ControlRow, ControlStatus, GapAssessment, GapExclusion, GapResult, GapView } from './logic'

// ------------------------------------------------------------------ list
export function AssessmentsPage() {
  const { items, loading } = useRecords<GapAssessment>('gap.assessment')
  const { items: results } = useRecords<GapResult>('gap.result')
  const { items: exclusions } = useRecords<GapExclusion>('gap.exclusion')
  const catalog = useCatalog()
  const p = useOrgPath()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const rows = useMemo(
    () =>
      catalog.ready
        ? items.map((a) => ({ a, v: buildView(catalog, a.data, results.filter((r) => r.data.assessmentId === a.id), exclusions.filter((e) => e.data.assessmentId === a.id)) }))
        : [],
    [items, results, exclusions, catalog],
  )
  return (
    <Page
      title="Gap assessment"
      subtitle="How far is the organisation from what each law asks? One checklist of controls covers every law in scope — answer a control once and it counts for GDPR, DPDP and ISO at the same time."
      actions={
        <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
          New assessment
        </Button>
      }
    >
      {loading || !catalog.ready ? (
        <LoadingBlock />
      ) : !rows.length ? (
        <Card>
          <EmptyState icon={ClipboardCheck} title="No gap assessment yet" text="Start one to see how the current practice measures up against each law in scope." action={<Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>Start an assessment</Button>} />
        </Card>
      ) : (
        <div className="stack-lg">
          {rows.map(({ a, v }) => (
            <Card key={a.id} onClick={() => navigate(p(`gap/${a.id}`))}>
              <div className="row-wrap" style={{ gap: 24, alignItems: 'center' }}>
                <Ring value={v.totals.pctAssessed} size={72} label={<span style={{ fontSize: 14, fontWeight: 700 }}>{v.totals.pctAssessed}%</span>} />
                <div className="grow stack-sm" style={{ minWidth: 260 }}>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <span className="strong" style={{ fontSize: 16 }}>
                      {a.data.name}
                    </span>
                    <Badge tone={a.data.status === 'complete' ? 'success' : 'primary'} size="sm">
                      {a.data.status === 'complete' ? 'Complete' : 'In progress'}
                    </Badge>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {v.frameworks.map((f) => (
                      <FwBadge key={f.id} id={f.id} label={f.shortName} />
                    ))}
                  </div>
                  <div className="small muted">{a.data.description}</div>
                  <div className="tiny muted">
                    Started {fmtShortDate(a.data.startedAt || a.createdAt)} by {a.data.ownerName} · catalog {a.data.catalogVersion}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(140px, 1fr))', gap: 12, flex: '0 1 520px' }}>
                  <Stat label="Assessed" value={`${v.totals.assessed}/${v.totals.controls}`} hint="controls" />
                  <Stat label="Avg maturity" value={v.totals.avgMaturity ?? '—'} unit="/5" hint={`target ${a.data.targetMaturity ?? 3}`} />
                  <Stat label="High actions" value={v.totals.highActions} tone={v.totals.highActions ? 'danger' : undefined} hint={v.totals.highActionsNoOwner ? `${v.totals.highActionsNoOwner} without owner` : 'open'} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <NewAssessmentModal open={creating} onClose={() => setCreating(false)} />
    </Page>
  )
}

function NewAssessmentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { org } = useOrg()
  const catalog = useCatalog()
  const create = useAction('gap', 'createAssessment')
  const navigate = useNavigate()
  const p = useOrgPath()
  const [name, setName] = useState('')
  const [fws, setFws] = useState<string[]>([])
  const [target, setTarget] = useState<number | null>(3)
  useEffect(() => {
    if (open) {
      setName(`Gap assessment ${new Date().getFullYear()}`)
      const own: string[] = (org?.data?.frameworks || []).filter((f: string) => ['gdpr', 'uk_gdpr', 'dpdp', 'iso27001', 'iso27701', 'soc2', 'cert_in', 'rbi', 'spdi', 'eu_ai_act', 'iso42001'].includes(f))
      setFws(own.length ? own.slice(0, 3) : ['dpdp'])
    }
  }, [open, org])
  const n = catalog.ready ? controlsInScope(catalog, fws).length : 0
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New gap assessment"
      subtitle="Choose the laws and standards to assess against. The controls that cover them become one checklist."
      footer={
        <>
          <span className="tiny muted grow">{n} controls in the combined checklist</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!fws.length}
            onClick={async () => {
              const rec: any = await create({ name, frameworks: fws, targetMaturity: target })
              toast('Assessment created')
              onClose()
              navigate(p(`gap/${rec.id}`))
            }}
          >
            Create assessment
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Name">
          <TextInput value={name} onChange={setName} />
        </Field>
        <Field label="Laws and standards in scope" hint="Pre-filled from the client's applicability results.">
          <MultiSelect value={fws} onChange={setFws} options={(catalog.frameworks || []).map((f: any) => ({ value: f.id, label: f.shortName }))} />
        </Field>
        <Field label="Target maturity (0–5)" hint="3 = defined and working. Used to compare progress.">
          <NumberInput value={target} onChange={setTarget} min={0} max={5} />
        </Field>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ assessment page
const STATUS_FILTER_OPTIONS = [{ value: '', label: 'All statuses' }, ...(['not_assessed', 'proposed', 'gap', 'partial', 'met', 'not_applicable'] as ControlStatus[]).map((s) => ({ value: s, label: CONTROL_STATUS_LABELS[s] }))]

export function AssessmentPage() {
  const { assessmentId } = useParams()
  const [params, setParams] = useSearchParams()
  const { assessment, view, exclusions, snapshots, loading } = useGapData(assessmentId)
  const p = useOrgPath()
  const tab = params.get('tab') || 'checklist'
  const openControlId = params.get('control')
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const update = useAction('gap', 'updateAssessment')
  const snapshot = useAction('gap', 'takeSnapshot')

  if (loading && !view) return <Page title="Gap assessment" back={p('gap')}><LoadingBlock /></Page>
  if (!assessment || !view) return <Page title="Gap assessment" back={p('gap')}><EmptyState title="Assessment not found" /></Page>
  const a = assessment.data
  const openRow = openControlId ? view.controls.find((c) => c.control.id === openControlId) || null : null
  const openControl = (row: ControlRow) => setParam('control', row.control.id)
  const t = view.totals

  return (
    <Page
      title={a.name}
      back={{ to: p('gap'), label: 'All assessments' }}
      badge={<Badge tone={a.status === 'complete' ? 'success' : 'primary'}>{a.status === 'complete' ? 'Complete' : 'In progress'}</Badge>}
      subtitle={
        <span className="row-wrap" style={{ gap: 6 }}>
          {view.frameworks.map((f) => (
            <FwBadge key={f.id} id={f.id} label={f.shortName} />
          ))}
          <span className="small muted">
            · {t.controls} controls · started {fmtShortDate(a.startedAt)} · led by {a.ownerName}
          </span>
        </span>
      }
      actions={
        <>
          <Button icon={Camera} onClick={async () => { await snapshot({ assessmentId }); toast('Snapshot saved — it appears on the trend line') }}>
            Take snapshot
          </Button>
          <Button icon={FileBarChart} to={p(`gap/${assessmentId}/report`)}>
            Report
          </Button>
          {a.status !== 'complete' ? (
            <ConfirmButton
              variant="primary"
              confirmVariant="primary"
              icon={CheckCircle2}
              title="Mark the assessment complete?"
              confirmLabel="Mark complete"
              confirm={
                t.controls - t.notApplicable - t.assessed > 0
                  ? `${t.controls - t.notApplicable - t.assessed} controls are not assessed yet, so the phase-2 check “Gap assessment complete” stays open. You can reopen the assessment later.`
                  : 'Every control is assessed. The report will no longer be marked DRAFT.'
              }
              onConfirm={async () => {
                await update({ id: assessmentId, status: 'complete' })
                toast('Assessment marked complete')
              }}
            >
              Mark complete
            </ConfirmButton>
          ) : (
            <Button onClick={async () => { await update({ id: assessmentId, status: 'in_progress' }); toast('Assessment reopened', 'info') }}>Reopen</Button>
          )}
        </>
      }
    >
      <div className="stack-lg">
        <Grid cols={4}>
          <Stat label="Controls assessed" value={`${t.assessed} / ${t.controls - t.notApplicable}`} hint={<div style={{ width: 170 }}><ProgressBar value={t.pctAssessed} size="sm" /></div>} icon={ClipboardCheck} />
          <Stat label="Average maturity" value={t.avgMaturity ?? '—'} unit="/ 5" hint={`${maturityLabel(t.avgMaturity)} · target ${a.targetMaturity ?? 3}`} tone={t.avgMaturity !== null && t.avgMaturity >= (a.targetMaturity ?? 3) ? 'success' : 'warning'} />
          <Stat label="Controls in place" value={`${t.pctImplemented}%`} hint={`${t.implemented} at maturity 3 or more`} tone="success" />
          <Stat label="High-priority actions" value={t.highActions} tone={t.highActions ? 'danger' : undefined} hint={t.highActionsNoOwner ? `${t.highActionsNoOwner} have no owner yet` : 'all have owners'} icon={AlertTriangle} onClick={() => setParam('tab', 'actions')} />
        </Grid>
        {t.proposals > 0 && (
          <Callout tone="ai" icon={Sparkles} title={`${t.proposals} AI result${t.proposals === 1 ? '' : 's'} waiting for review`} action={<Button size="sm" variant="ai" onClick={() => { const next = new URLSearchParams(params); next.set('tab', 'checklist'); next.set('status', 'proposed'); setParams(next, { replace: true }) }}>Show them</Button>}>
            AI scores are suggestions. Open each control, check the scores and accept or dismiss them.
          </Callout>
        )}
        <Tabs
          value={tab}
          onChange={(k) => setParam('tab', k)}
          tabs={[
            { key: 'checklist', label: 'Checklist', count: t.controls, icon: ListChecks },
            { key: 'laws', label: 'By law', count: view.frameworks.length },
            { key: 'exclusions', label: 'Exclusions', count: exclusions.length },
            { key: 'heatmap', label: 'Heat map', icon: Flame },
            { key: 'actions', label: 'Actions', count: t.openActions },
          ]}
        />
        {tab === 'checklist' && <ChecklistTab view={view} onOpen={openControl} initialStatus={params.get('status') || ''} />}
        {tab === 'laws' && <ByLawTab view={view} assessmentId={assessmentId!} onOpenControl={openControl} />}
        {tab === 'exclusions' && <ExclusionsTab view={view} exclusions={exclusions} />}
        {tab === 'heatmap' && <HeatTab view={view} snapshots={snapshots} onOpen={openControl} target={a.targetMaturity ?? 3} />}
        {tab === 'actions' && <ActionsTab view={view} onOpen={openControl} />}
      </div>
      <ControlDrawer row={openRow} assessmentId={assessmentId!} open={!!openRow} onClose={() => setParam('control', null)} />
    </Page>
  )
}

function ChecklistTab({ view, onOpen, initialStatus }: { view: GapView; onOpen: (r: ControlRow) => void; initialStatus: string }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState(initialStatus)
  const [fw, setFw] = useState('')
  useEffect(() => setStatus(initialStatus), [initialStatus])
  const term = q.trim().toLowerCase()
  const match = (c: ControlRow) =>
    (!status || c.status === status) && (!fw || c.fwIds.includes(fw)) && (!term || `${c.control.title} ${c.control.description} ${c.reqs.map((r) => r.req.ref).join(' ')}`.toLowerCase().includes(term))
  const domains = view.domains.map((d) => ({ ...d, shown: d.controls.filter(match) })).filter((d) => d.shown.length)
  return (
    <div className="stack-lg">
      <Toolbar right={<span className="small muted">{domains.reduce((n, d) => n + d.shown.length, 0)} controls shown</span>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search controls or a clause (e.g. Art. 30)…" />
        <Select value={status} onChange={setStatus} options={STATUS_FILTER_OPTIONS} allowEmpty={false} style={{ width: 190 }} />
        <Select value={fw} onChange={setFw} options={[{ value: '', label: 'All laws' }, ...view.frameworks.map((f) => ({ value: f.id, label: f.shortName }))]} allowEmpty={false} style={{ width: 150 }} />
      </Toolbar>
      {!domains.length && <EmptyState compact title="No controls match" text="Clear the filters to see the whole checklist." />}
      {domains.map((d) => (
        <Card
          key={d.domain.id}
          padded={false}
          title={d.domain.title}
          subtitle={`${d.assessed} of ${d.total} assessed${d.avgMaturity !== null ? ` · average maturity ${d.avgMaturity}` : ''}`}
          actions={
            <div style={{ width: 160 }}>
              <ProgressBar value={d.assessed} max={d.total} size="sm" showValue={false} tone={d.assessed === d.total ? 'success' : 'primary'} />
            </div>
          }
        >
          <Table
            dense
            rows={d.shown}
            rowKey={(c) => c.control.id}
            onRowClick={onOpen}
            columns={[
              {
                key: 'title',
                label: 'Control',
                render: (c) => (
                  <div>
                    <div className="small strong">{c.control.title}</div>
                    <div className="tiny muted truncate" style={{ maxWidth: 440 }}>
                      {c.result?.data.currentPractice || c.control.description}
                    </div>
                  </div>
                ),
                sort: (c) => c.control.title,
              },
              {
                key: 'covers',
                label: 'Covers',
                width: 230,
                render: (c) => (
                  <div className="row-wrap" style={{ gap: 4 }}>
                    {view.frameworks
                      .filter((f) => c.fwIds.includes(f.id))
                      .map((f) => (
                        <FwBadge key={f.id} id={f.id} label={f.shortName} count={c.reqs.filter((r) => r.fw.id === f.id).length} />
                      ))}
                  </div>
                ),
                sort: false,
              },
              { key: 'status', label: 'Status', width: 160, render: (c) => <ControlStatusPill status={c.status} />, sort: (c) => c.status },
              { key: 'maturity', label: 'Maturity', width: 110, render: (c) => <MaturityMeter value={c.maturity} />, sort: (c) => c.maturity ?? -1 },
              {
                key: 'scores',
                label: 'D / O',
                width: 70,
                align: 'center',
                render: (c) => (c.result?.data.maturity != null ? <span className="small mono">{c.result.data.designScore}/{c.result.data.operatingScore}</span> : <span className="muted small">—</span>),
                sort: false,
              },
              {
                key: 'evidence',
                label: '',
                width: 50,
                render: (c) =>
                  c.result?.data.evidenceFiles?.length ? (
                    <span className="small muted row" style={{ gap: 3 }} title={c.result.data.evidenceFiles.map((f) => f.name).join('\n')}>
                      <Paperclip size={12} />
                      {c.result.data.evidenceFiles.length}
                    </span>
                  ) : null,
                sort: false,
              },
            ]}
          />
        </Card>
      ))}
    </div>
  )
}

function HeatTab({ view, snapshots, onOpen, target }: { view: GapView; snapshots: any[]; onOpen: (r: ControlRow) => void; target: number }) {
  const [cell, setCell] = useState<{ r: number; c: number } | null>(null)
  const h = view.heat
  const cellControls = cell ? view.controls.filter((x) => x.control.domain === h.domains[cell.r].id && x.fwIds.includes(h.frameworks[cell.c].id)) : []
  const trend = [...snapshots].sort((a, b) => a.data.takenAt.localeCompare(b.data.takenAt))
  const values = [...trend.map((s) => s.data.avgMaturity), view.totals.avgMaturity ?? 0]
  return (
    <div className="stack-lg">
      <Grid cols={3}>
        {view.perFramework.map((f) => (
          <Card key={f.fw.id} compact>
            <div className="row">
              <div className="grow">
                <div className="small muted">{f.fw.name}</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>
                  {f.avgMaturity ?? '—'}
                  <span className="small muted"> / 5</span>
                </div>
                <div className="tiny muted">
                  {f.met} met · {f.partial} partly · {f.gap} gaps · {f.notAssessed} not assessed
                </div>
              </div>
              <Ring value={f.pctMet} size={56} label={<span className="tiny strong">{f.pctMet}%</span>} />
            </div>
          </Card>
        ))}
      </Grid>
      <Card title="Maturity heat map" subtitle="Average maturity of the assessed controls in each domain, per law. Green is mature, red needs work, grey is not assessed yet. Click a cell to see its controls.">
        <HeatMap
          rows={h.domains.map((d) => d.title)}
          cols={h.frameworks.map((f) => f.shortName)}
          values={h.values}
          level={(v) => heatLevel(v)}
          display={(v, r, c) => (v === -2 ? <span className="tiny">n/a</span> : v === -1 ? <span className="tiny">—</span> : <span title={`${h.counts[r][c]} assessed controls`}>{v.toFixed(1)}</span>)}
          onCellClick={(r, c, v) => v !== -2 && setCell({ r, c })}
          rowTitle="Control domain"
          colTitle="Law or standard"
        />
        <div className="row-wrap tiny muted" style={{ gap: 12, marginTop: 12 }}>
          {[5, 4, 3, 2, 1, 0].map((m) => (
            <span key={m} className="row" style={{ gap: 5 }}>
              <span style={{ width: 14, height: 14, borderRadius: 3, ...heatSwatch(m) }} />
              {m} {maturityLabel(m)}
            </span>
          ))}
          <span className="row" style={{ gap: 5 }}>
            <span style={{ width: 14, height: 14, borderRadius: 3, background: '#f1f5f9', border: '1px solid var(--border)' }} />
            not assessed
          </span>
        </div>
      </Card>
      <Card title="Trend" subtitle="Average maturity at each snapshot, and today." actions={<Badge tone="neutral">target {target}</Badge>}>
        {values.length > 1 ? (
          <div className="row-wrap" style={{ gap: 24 }}>
            <Sparkline values={values} width={320} height={64} />
            <Table
              dense
              rows={[...trend.map((s) => ({ when: fmtShortDate(s.data.takenAt), m: s.data.avgMaturity, a: `${s.data.assessed}/${s.data.total}`, by: s.data.takenBy })), { when: 'Today', m: view.totals.avgMaturity ?? 0, a: `${view.totals.assessed}/${view.totals.controls}`, by: 'live' }]}
              columns={[
                { key: 'when', label: 'Snapshot', width: 130 },
                { key: 'm', label: 'Avg maturity', width: 120, render: (r: any) => <MaturityMeter value={r.m} /> },
                { key: 'a', label: 'Assessed', width: 100 },
                { key: 'by', label: 'Taken by', width: 120 },
              ]}
            />
          </div>
        ) : (
          <div className="small muted">No snapshots yet — use “Take snapshot” to start a trend line.</div>
        )}
      </Card>
      <Modal open={!!cell} onClose={() => setCell(null)} width={640} title={cell ? `${h.domains[cell.r].title} × ${h.frameworks[cell.c].shortName}` : ''} subtitle={cell && h.values[cell.r][cell.c] >= 0 ? `Average maturity ${h.values[cell.r][cell.c]} across ${h.counts[cell.r][cell.c]} assessed controls` : 'No controls assessed yet'}>
        <Table
          dense
          rows={cellControls}
          rowKey={(c) => c.control.id}
          onRowClick={(c) => { setCell(null); onOpen(c) }}
          columns={[
            { key: 'title', label: 'Control', render: (c) => <span className="small strong">{c.control.title}</span> },
            { key: 'status', label: 'Status', width: 150, render: (c) => <ControlStatusPill status={c.status} /> },
            { key: 'm', label: 'Maturity', width: 110, render: (c) => <MaturityMeter value={c.maturity} /> },
          ]}
        />
      </Modal>
    </div>
  )
}

function heatSwatch(m: number) {
  const HEAT = ['#f1f5f9', '#dcfce7', '#fef9c3', '#fde68a', '#fdba74', '#fca5a5']
  return { background: HEAT[heatLevel(m)] }
}

function ActionsTab({ view, onOpen }: { view: GapView; onOpen: (r: ControlRow) => void }) {
  const [pri, setPri] = useState('')
  const [owner, setOwner] = useState('')
  const rows = view.controls.flatMap((c) =>
    c.result?.data.maturity != null ? (c.result.data.actions || []).map((a, i) => ({ c, a, i })).filter((x) => x.a.status !== 'done') : [],
  )
  const order: Record<string, number> = { high: 0, medium: 1, low: 2 }
  const shown = rows.filter((x) => (!pri || x.a.priority === pri) && (!owner || (owner === 'none' ? !x.a.ownerPersonId : !!x.a.ownerPersonId))).sort((x, y) => order[x.a.priority] - order[y.a.priority])
  return (
    <div className="stack">
      <Toolbar right={<span className="small muted">{shown.length} open actions</span>}>
        <Select value={pri} onChange={setPri} options={[{ value: '', label: 'All priorities' }, { value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }]} allowEmpty={false} style={{ width: 160 }} />
        <Select value={owner} onChange={setOwner} options={[{ value: '', label: 'Any owner' }, { value: 'none', label: 'No owner yet' }, { value: 'set', label: 'Has an owner' }]} allowEmpty={false} style={{ width: 160 }} />
      </Toolbar>
      <Table
        rows={shown}
        rowKey={(x) => `${x.c.control.id}:${x.i}`}
        onRowClick={(x) => onOpen(x.c)}
        empty="No open actions match."
        columns={[
          { key: 'p', label: 'Priority', width: 90, render: (x) => <PriorityBadge p={x.a.priority} />, sort: (x) => order[x.a.priority] },
          { key: 'text', label: 'Action', render: (x) => <span className="small">{x.a.text}</span>, sort: false },
          { key: 'control', label: 'Control', width: 240, render: (x) => <span className="small muted">{x.c.control.title}</span>, sort: (x) => x.c.control.title },
          { key: 'owner', label: 'Owner', width: 160, render: (x) => (x.a.ownerPersonId ? <PersonName id={x.a.ownerPersonId} /> : <Badge tone="warning" size="sm">No owner</Badge>), sort: (x) => (x.a.ownerPersonId ? 1 : 0) },
          { key: 'due', label: 'Due', width: 110, render: (x) => <span className="small">{fmtShortDate(x.a.dueAt)}</span>, sort: (x) => x.a.dueAt || '' },
          { key: 'task', label: '', width: 90, render: (x) => (x.a.taskId ? <Badge tone="success" size="sm">Task</Badge> : null), sort: false },
        ]}
      />
    </div>
  )
}
