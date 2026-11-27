// Printable gap report: summary, totals per law, heat map, weakest controls, high-priority actions,
// statement of applicability. CSV downloads are built in the browser.
import { Download, Printer } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useOrg, useOrgPath } from '../../api'
import { Button, Card, EmptyState, HeatMap, LoadingBlock, Page, Table, toast, usePeopleMap } from '../../ui'
import { downloadCsv, fmtShortDate, heatLevel, MaturityMeter, PriorityBadge, ReqStatusPill, useGapData } from './bits'
import { CONTROL_STATUS_LABELS, IMPL_LABELS, maturityLabel, REQ_STATUS_LABELS } from './logic'
import type { GapView } from './logic'

const PRINT_CSS = `
@media print {
  .sidebar, .topbar, .page-actions, .page-back, .no-print { display: none !important; }
  .app { display: block !important; background: #fff !important; }
  .content { padding: 0 !important; }
  .card { box-shadow: none !important; break-inside: avoid; }
  .gap-report-section { break-inside: avoid; }
  body { background: #fff !important; }
}
`

function narrative(orgName: string, view: GapView, target: number) {
  const t = view.totals
  const weakest = [...view.domains].filter((d) => d.avgMaturity !== null).sort((a, b) => a.avgMaturity! - b.avgMaturity!).slice(0, 3)
  const strongest = [...view.domains].filter((d) => d.avgMaturity !== null).sort((a, b) => b.avgMaturity! - a.avgMaturity!)[0]
  const laws = view.perFramework.map((f) => `${f.fw.shortName} ${f.avgMaturity ?? '—'}`).join(', ')
  return (
    `${orgName} has assessed ${t.assessed} of ${t.controls - t.notApplicable} controls (${t.pctAssessed}%). ` +
    `Average maturity is ${t.avgMaturity ?? '—'} out of 5 (${maturityLabel(t.avgMaturity)}) against a target of ${target}; by law: ${laws}. ` +
    (strongest ? `The strongest area is ${strongest.domain.title.toLowerCase()} (${strongest.avgMaturity}). ` : '') +
    (weakest.length ? `The weakest are ${weakest.map((d) => `${d.domain.title.toLowerCase()} (${d.avgMaturity})`).join(', ')}. ` : '') +
    `${t.highActions} high-priority actions are open${t.highActionsNoOwner ? `, ${t.highActionsNoOwner} of them without an owner` : ''}.`
  )
}

export function ReportPage() {
  const { assessmentId } = useParams()
  const { assessment, view, exclusions, loading } = useGapData(assessmentId)
  const { org } = useOrg()
  const pm = usePeopleMap()
  const p = useOrgPath()
  if (loading && !view) return <Page title="Gap report"><LoadingBlock /></Page>
  if (!assessment || !view) return <Page title="Gap report"><EmptyState title="Assessment not found" /></Page>
  const a = assessment.data
  const orgName = org?.data?.name || 'The organisation'
  const today = new Date()
  const weakest = view.controls.filter((c) => c.maturity !== null && c.maturity <= 1).sort((x, y) => x.maturity! - y.maturity!)
  const high = view.controls.flatMap((c) => (c.maturity !== null ? (c.result?.data.actions || []).filter((x) => x.priority === 'high' && x.status !== 'done').map((x) => ({ c, x })) : []))
  const exclMap = new Map(exclusions.map((e) => [e.data.requirementId, e]))

  const csvControls = () => {
    const rows: any[][] = [['Domain', 'Control', 'Laws', 'Requirements', 'Status', 'Implementation', 'Design', 'Operating', 'Maturity', 'Current practice', 'Evidence', 'Gaps', 'Actions', 'Assessed by', 'Assessed on']]
    for (const c of view.controls) {
      const r = c.result?.data
      rows.push([
        c.domain.title,
        c.control.title,
        c.fwIds.map((f) => view.frameworks.find((x) => x.id === f)?.shortName).join(' + '),
        c.reqs.map((q) => `${q.fw.shortName} ${q.req.ref}`).join('; '),
        CONTROL_STATUS_LABELS[c.status],
        r ? IMPL_LABELS[r.implementation] : '',
        r?.designScore ?? '',
        r?.operatingScore ?? '',
        r?.maturity ?? '',
        r?.currentPractice || '',
        [r?.evidenceNote, ...(r?.evidenceFiles || []).map((f) => f.name)].filter(Boolean).join('; '),
        (r?.gaps || []).join(' | '),
        (r?.actions || []).map((x) => `[${x.priority}] ${x.text}${x.ownerPersonId ? ` (owner: ${pm.name(x.ownerPersonId) || x.ownerPersonId})` : ''}`).join(' | '),
        r?.assessedBy || '',
        r?.assessedAt ? r.assessedAt.slice(0, 10) : '',
      ])
    }
    downloadCsv(`${orgName} - ${a.name} - controls.csv`.replace(/[\\/:*?"<>|]/g, ''), rows)
    toast('CSV downloaded')
  }
  const csvSoa = () => {
    const rows: any[][] = [['Law', 'Ref', 'Requirement', 'Applicable', 'Justification', 'Approved by', 'Status', 'Weakest maturity', 'Applies from', 'Controls']]
    for (const f of view.frameworks) {
      for (const r of view.reqRows[f.id]) {
        const e = exclMap.get(r.req.id)
        const excluded = e && e.data.status === 'approved'
        rows.push([f.shortName, r.req.ref, r.req.title, excluded ? 'No — excluded' : e && e.data.status === 'pending' ? 'Yes (exclusion pending)' : 'Yes', excluded || e?.data.status === 'pending' ? e!.data.justification : '', excluded ? e!.data.decidedBy : '', REQ_STATUS_LABELS[r.status], r.maturity ?? '', r.req.effectiveFrom || 'in force', r.controls.map((c) => c.control.title).join('; ')])
      }
    }
    downloadCsv(`${orgName} - ${a.name} - statement of applicability.csv`.replace(/[\\/:*?"<>|]/g, ''), rows)
    toast('Statement of applicability downloaded')
  }

  return (
    <Page
      title="Gap assessment report"
      back={{ to: p(`gap/${assessmentId}`), label: a.name }}
      subtitle={`${orgName} · ${view.frameworks.map((f) => f.shortName).join(', ')} · ${fmtShortDate(today.toISOString())}`}
      actions={
        <>
          <Button icon={Download} onClick={csvControls}>
            Controls (CSV)
          </Button>
          <Button icon={Download} onClick={csvSoa}>
            Statement of applicability (CSV)
          </Button>
          <Button variant="primary" icon={Printer} onClick={() => window.print()}>
            Print / save as PDF
          </Button>
        </>
      }
    >
      <style>{PRINT_CSS}</style>
      <div className="stack-lg">
        <Card>
          <div className="stack-sm">
            <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }}>
              Gap assessment · {a.name}
            </div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{orgName}</div>
            <div className="small muted">
              Prepared {fmtShortDate(today.toISOString())} · led by {a.ownerName} · catalog version {a.catalogVersion} · {a.status === 'complete' ? 'final' : 'DRAFT — assessment still in progress'}
            </div>
            <p style={{ margin: '8px 0 0', lineHeight: 1.6 }}>{narrative(orgName, view, a.targetMaturity ?? 3)}</p>
          </div>
        </Card>

        <Card title="Totals per law" className="gap-report-section">
          <Table
            dense
            rows={view.perFramework}
            rowKey={(f) => f.fw.id}
            columns={[
              { key: 'law', label: 'Law or standard', render: (f) => <span className="strong small">{f.fw.name}</span> },
              { key: 'total', label: 'Requirements', width: 110, align: 'right', render: (f) => f.total },
              { key: 'met', label: 'Met', width: 70, align: 'right', render: (f) => f.met },
              { key: 'partial', label: 'Partly', width: 70, align: 'right', render: (f) => f.partial },
              { key: 'gap', label: 'Gaps', width: 70, align: 'right', render: (f) => f.gap },
              { key: 'na', label: 'Not assessed', width: 110, align: 'right', render: (f) => f.notAssessed + f.noControl },
              { key: 'ex', label: 'Excluded', width: 90, align: 'right', render: (f) => f.excluded },
              { key: 'up', label: 'Upcoming', width: 90, align: 'right', render: (f) => f.upcoming },
              { key: 'avg', label: 'Avg maturity', width: 130, render: (f) => <MaturityMeter value={f.avgMaturity} /> },
            ]}
          />
        </Card>

        <Card title="Heat map — control domain × law" className="gap-report-section">
          <HeatMap
            rows={view.heat.domains.map((d) => d.title)}
            cols={view.heat.frameworks.map((f) => f.shortName)}
            values={view.heat.values}
            level={(v) => heatLevel(v)}
            display={(v) => (v === -2 ? 'n/a' : v === -1 ? '—' : v.toFixed(1))}
          />
        </Card>

        <Card title={`Weakest controls (maturity 0–1): ${weakest.length}`} className="gap-report-section">
          <Table
            dense
            rows={weakest}
            rowKey={(c) => c.control.id}
            empty="No control is at maturity 0 or 1."
            columns={[
              { key: 'c', label: 'Control', width: 260, render: (c) => <span className="small strong">{c.control.title}</span> },
              { key: 'm', label: 'Maturity', width: 110, render: (c) => <MaturityMeter value={c.maturity} /> },
              { key: 'g', label: 'Main gap', render: (c) => <span className="small">{c.result?.data.gaps?.[0] || '—'}</span> },
            ]}
          />
        </Card>

        <Card title={`High-priority actions: ${high.length}`} className="gap-report-section">
          <Table
            dense
            rows={high}
            rowKey={(x, i) => `${x.c.control.id}-${i}`}
            empty="No open high-priority actions."
            columns={[
              { key: 'p', label: '', width: 70, render: (x) => <PriorityBadge p={x.x.priority} /> },
              { key: 't', label: 'Action', render: (x) => <span className="small">{x.x.text}</span> },
              { key: 'c', label: 'Control', width: 220, render: (x) => <span className="small muted">{x.c.control.title}</span> },
              { key: 'o', label: 'Owner', width: 150, render: (x) => <span className="small">{x.x.ownerPersonId ? pm.name(x.x.ownerPersonId) || '—' : 'No owner'}</span> },
              { key: 'd', label: 'Due', width: 100, render: (x) => <span className="small">{fmtShortDate(x.x.dueAt)}</span> },
            ]}
          />
        </Card>

        {view.frameworks.map((f) => (
          <Card key={f.id} title={`Statement of applicability — ${f.name}`} subtitle={`${f.requirements.length} requirements`} className="gap-report-section">
            <Table
              dense
              rows={view.reqRows[f.id]}
              rowKey={(r) => r.req.id}
              columns={[
                { key: 'ref', label: 'Ref', width: 100, render: (r) => <span className="mono small">{r.req.ref}</span> },
                { key: 't', label: 'Requirement', render: (r) => <span className="small">{r.req.title}</span> },
                {
                  key: 'a',
                  label: 'Applicable',
                  width: 260,
                  render: (r) => {
                    const e = exclMap.get(r.req.id)
                    if (e && e.data.status === 'approved') return <span className="small">No — {e.data.justification.slice(0, 110)}{e.data.justification.length > 110 ? '…' : ''}</span>
                    return <span className="small">Yes{r.upcoming ? ` · from ${fmtShortDate(r.req.effectiveFrom)}` : ''}{e && e.data.status === 'pending' ? ' · exclusion pending' : ''}</span>
                  },
                },
                { key: 's', label: 'Status', width: 170, render: (r) => <ReqStatusPill status={r.status} /> },
              ]}
            />
          </Card>
        ))}
        <div className="tiny muted no-print">Tip: “Print / save as PDF” prints this page without the sidebar.</div>
      </div>
    </Page>
  )
}
