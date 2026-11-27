// Assurance → Certification: a Statement of Applicability (SoA) for ISO/IEC 27701:2025, 27001 and 42001,
// built from the law library's requirements and the gap assessment results. Exclusions need a justification.
import { Award, CheckCircle2, Download, RefreshCw, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Drawer, EmptyState, Field, Grid, KeyValue, LoadingBlock, Page, ProgressBar, SearchInput, Select, Stat, StatusPill, Table, Tabs, TextArea, Toggle, toast, Toolbar, fmtDate } from '../../ui'
import { canWrite, downloadText, useRole } from './bits'

const FRAMEWORKS = [
  { id: 'iso27701', label: 'ISO/IEC 27701:2025', short: 'ISO 27701' },
  { id: 'iso27001', label: 'ISO/IEC 27001:2022', short: 'ISO 27001' },
  { id: 'iso42001', label: 'ISO/IEC 42001:2023', short: 'ISO 42001' },
]
const ST: Record<string, { label: string; tone: any }> = {
  implemented: { label: 'Implemented', tone: 'success' },
  partial: { label: 'Partly implemented', tone: 'warning' },
  not_started: { label: 'Not started', tone: 'danger' },
  not_assessed: { label: 'Not assessed yet', tone: 'neutral' },
  no_control: { label: 'No mapped control', tone: 'neutral' },
  excluded: { label: 'Excluded', tone: 'neutral' },
}
const NOTES: Record<string, string> = {
  iso27701: 'The 2025 edition is a complete privacy management system of its own — it no longer needs ISO 27001. Annex A has separate controls for PII controllers (A.1) and PII processors (A.2). Certificates against the 2019 edition must move to the new edition (certification bodies by 31 Oct 2027, per UKAS).',
  iso27001: 'Clauses 4–10 always apply. Annex A controls are chosen through risk treatment; every exclusion needs a reason the auditor can test.',
  iso42001: 'For organisations that build, provide or use AI. Annex A controls (A.2–A.10) are selected through AI risk and impact assessment.',
}

export function SoaPage() {
  const { items: soas, loading } = useRecords('assurance.soa')
  const generate = useAction('assurance', 'generateSoa')
  const approve = useAction('assurance', 'approveSoa')
  const setRow = useAction('assurance', 'setSoaRow')
  const role = useRole()
  const writer = canWrite(role)
  const [fw, setFw] = useState('iso27701')
  const [section, setSection] = useState('')
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ applicable: boolean; justification: string }>({ applicable: true, justification: '' })

  const soa = soas.find((s) => s.data.frameworkId === fw)
  const rows: any[] = soa?.data?.rows || []
  const sections = useMemo(() => [...new Set(rows.map((r) => r.section))], [rows])
  const shown = rows.filter((r) => (!section || r.section === section) && (!status || r.status === status) && (!q || `${r.ref} ${r.title} ${r.justification}`.toLowerCase().includes(q.toLowerCase())))
  const row = rows.find((r) => r.reqId === openId)
  useEffect(() => {
    if (row) setDraft({ applicable: row.applicable, justification: row.justification })
  }, [openId])
  const meta = FRAMEWORKS.find((f) => f.id === fw)!
  const sum = soa?.data?.summary

  const gen = async () => {
    const r = await generate({ frameworkId: fw })
    toast(`${meta.short} Statement of Applicability built — ${r.data.summary.applicable} of ${r.data.summary.total} requirements apply`, 'success')
  }
  const csv = () => {
    const head = ['Ref', 'Requirement', 'Section', 'Applicable', 'Justification', 'Status', 'Controls']
    const esc = (v: any) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''))
    const lines = [head.join(','), ...rows.map((r) => [r.ref, r.title, r.section, r.applicable ? 'Yes' : 'No', r.justification, ST[r.status]?.label || r.status, r.controls.map((c: any) => c.title).join('; ')].map(esc).join(','))]
    downloadText(`statement-of-applicability-${fw}.csv`, lines.join('\n'), 'text/csv')
  }

  return (
    <Page title="Certification readiness" subtitle="A Statement of Applicability for each ISO standard, built from the law library and your gap assessment. You decide what applies; the certification audit itself stays with an accredited body.">
      <Tabs variant="pills" value={fw} onChange={(k) => (setFw(k), setSection(''), setStatus(''))} tabs={FRAMEWORKS.map((f) => ({ key: f.id, label: f.label, badge: soas.some((s) => s.data.frameworkId === f.id) ? <Badge size="sm" tone={soas.find((s) => s.data.frameworkId === f.id)?.data?.status === 'approved' ? 'success' : 'neutral'}>{soas.find((s) => s.data.frameworkId === f.id)?.data?.status === 'approved' ? 'approved' : 'draft'}</Badge> : undefined }))} />
      <Callout tone="info" title={meta.label}>
        {NOTES[fw]}
      </Callout>
      {loading && !soas.length ? (
        <LoadingBlock />
      ) : !soa ? (
        <Card>
          <EmptyState icon={Award} title={`No ${meta.short} Statement of Applicability yet`} text="Build it in one click: every clause and Annex A control from the law library, with applicability and status taken from your gap assessment." action={writer && <Button variant="primary" icon={ShieldCheck} onClick={gen}>Generate from gap results</Button>} />
        </Card>
      ) : (
        <>
          <Grid cols={5} min={160}>
            <Stat label="Requirements" value={sum.total} icon={Award} />
            <Stat label="Apply" value={sum.applicable} tone="primary" hint={`${sum.excluded} excluded`} />
            <Stat label="Implemented" value={sum.implemented} tone="success" />
            <Stat label="Partly done" value={sum.partial} tone="warning" />
            <Stat label="Not started or not assessed" value={sum.notStarted + sum.notAssessed + sum.noControl} tone={sum.notStarted ? 'danger' : 'neutral'} />
          </Grid>
          <Card
            title={`Statement of Applicability — ${meta.label}`}
            subtitle={`Generated ${fmtDate(soa.data.generatedAt)} by ${soa.data.generatedBy}${soa.data.status === 'approved' ? ` · approved by ${soa.data.approvedBy} on ${fmtDate(soa.data.approvedAt)}` : ' · draft'}`}
            actions={
              <>
                <StatusPill status={soa.data.status === 'approved' ? 'approved' : 'draft'} />
                {writer && (
                  <Button size="sm" icon={RefreshCw} onClick={gen}>
                    Rebuild from gap results
                  </Button>
                )}
                <Button size="sm" variant="ghost" icon={Download} onClick={csv}>
                  CSV
                </Button>
                {writer && soa.data.status !== 'approved' && (
                  <Button
                    size="sm"
                    variant="primary"
                    icon={CheckCircle2}
                    onClick={async () => {
                      await approve({ soaId: soa.id })
                      toast('Statement of Applicability approved', 'success')
                    }}
                  >
                    Approve
                  </Button>
                )}
              </>
            }
            padded={false}
          >
            <div style={{ padding: '12px 16px 0' }}>
              <ProgressBar value={sum.implemented + sum.partial * 0.5} max={Math.max(1, sum.applicable)} label="Implementation of the applicable requirements" />
              <div className="mt-16">
                <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search requirements…" />}>
                  <Select value={section} onChange={setSection} placeholder="All sections" options={sections} style={{ width: 280 }} />
                  <Select value={status} onChange={setStatus} placeholder="Any status" options={Object.keys(ST).map((k) => ({ value: k, label: ST[k].label }))} style={{ width: 200 }} />
                </Toolbar>
              </div>
            </div>
            <Table
              rows={shown}
              rowKey={(r: any) => r.reqId}
              onRowClick={(r: any) => setOpenId(r.reqId)}
              columns={[
                { key: 'ref', label: 'Ref', width: 90, render: (r: any) => <span className="mono">{r.ref}</span>, sort: (r: any) => r.ref.replace(/(\d+)/g, (m: string) => m.padStart(3, '0')) },
                {
                  key: 'title',
                  label: 'Requirement and justification',
                  render: (r: any) => (
                    <div>
                      <div className="strong">{r.title}</div>
                      <div className="small muted">{r.justification}</div>
                    </div>
                  ),
                },
                { key: 'applicable', label: 'Applies', width: 90, render: (r: any) => (r.applicable ? <Badge tone="primary" size="sm">Yes</Badge> : <Badge size="sm">No</Badge>) },
                { key: 'status', label: 'Status', width: 170, render: (r: any) => <StatusPill status={r.status} tone={ST[r.status]?.tone} label={ST[r.status]?.label} /> },
                { key: 'controls', label: 'Controls', width: 90, align: 'right', render: (r: any) => r.controls.length },
              ]}
            />
          </Card>
        </>
      )}
      <Drawer
        open={!!row}
        onClose={() => setOpenId(null)}
        title={row ? `${row.ref} · ${row.title}` : ''}
        subtitle={row?.section}
        width={560}
        footer={
          row &&
          writer && (
            <div className="row" style={{ justifyContent: 'flex-end', width: '100%', gap: 8 }}>
              <Button variant="ghost" onClick={() => setOpenId(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  if (!draft.applicable && !draft.justification.trim()) return toast('An exclusion needs a justification', 'warning')
                  await setRow({ soaId: soa!.id, reqId: row.reqId, applicable: draft.applicable, justification: draft.justification })
                  toast('Saved — the SoA is back in draft until it is approved again', 'success')
                  setOpenId(null)
                }}
              >
                Save
              </Button>
            </div>
          )
        }
      >
        {row && (
          <div className="stack">
            <div className="small">{row.text}</div>
            <Toggle checked={draft.applicable} onChange={(v) => setDraft((d) => ({ ...d, applicable: v }))} label={draft.applicable ? 'Applies to this organisation' : 'Excluded'} disabled={!writer} />
            <Field label={draft.applicable ? 'Why it applies' : 'Why it is excluded'} required={!draft.applicable}>
              <TextArea value={draft.justification} onChange={(v) => setDraft((d) => ({ ...d, justification: v }))} rows={3} disabled={!writer} />
            </Field>
            <KeyValue cols={1} items={[{ label: row.inferred ? 'Status (inferred from your controls in the same area)' : 'Status from the gap assessment', value: <StatusPill status={row.status} tone={ST[row.status]?.tone} label={ST[row.status]?.label} /> }]} />
            <div>
              <div className="tiny muted strong" style={{ marginBottom: 6 }}>
                CONTROLS THAT MEET IT
              </div>
              {row.controls.length ? (
                <div className="stack-sm">
                  {row.controls.map((c: any) => (
                    <div key={c.id} className="row-between">
                      <span className="small">{c.title}</span>
                      <StatusPill size="sm" status={c.implementation || 'not_assessed'} tone={c.implementation === 'implemented' ? 'success' : c.implementation === 'partial' ? 'warning' : c.implementation === 'not_started' ? 'danger' : 'neutral'} label={c.implementation ? String(c.implementation).replace(/_/g, ' ') : 'not assessed'} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="small muted">No control in the library maps to this requirement directly, so its status is inferred from the gap results for the same control area.</div>
              )}
            </div>
            {!!row.evidence?.length && (
              <div>
                <div className="tiny muted strong" style={{ marginBottom: 6 }}>
                  EVIDENCE NOTED IN THE GAP ASSESSMENT
                </div>
                {row.evidence.map((e: string, i: number) => (
                  <div key={i} className="small">
                    {e}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </Page>
  )
}
