// Discovery: imported scan reports, "Import scan report" (bundled demo or pasted JSON), what changed since the
// last scan, and "Try the detector" — paste text and see which identifiers the checks find (masked, never values).
import { FileJson, FlaskConical, Radar, ScanSearch, ShieldCheck, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, Grid, Modal, Page, RadioCards, Stat, Table, TextArea, toast } from '../../ui'
import { diffScans, fmtDate, IdChip, IdChips } from './shared'

export function DiscoveryPage() {
  const { items: scans, loading } = useRecords<any>('discovery.scan')
  const { items: findings } = useRecords<any>('discovery.finding')
  const { items: clusters } = useRecords<any>('discovery.cluster')
  const p = useOrgPath()
  const navigate = useNavigate()
  const [importing, setImporting] = useState(false)
  const sorted = [...scans].sort((a, b) => (b.data.importedAt || b.createdAt).localeCompare(a.data.importedAt || a.createdAt))
  const latestWithBase = sorted.find((s) => s.data.baselineScanId)
  const totalIds = findings.reduce((n: number, f) => n + (Object.values(f.data.counts || {}) as number[]).reduce((a, b) => a + b, 0), 0)
  const notParsed = findings.filter((f) => !f.data.parsed).length
  const toReview = clusters.filter((c) => c.data.status === 'proposed').length
  const open = findings.filter((f) => (f.data.readers || 0) >= 50).length

  return (
    <Page
      title="Discovery"
      subtitle="The Secomp scanner runs on the client's own machines, over file shares and databases. It writes a report of where personal data sits, what kind and how much — never the data itself. Import the report here, then let the AI group the findings into systems."
      actions={
        <Button variant="primary" icon={Upload} onClick={() => setImporting(true)}>
          Import scan report
        </Button>
      }
    >
      <div className="stack-lg">
        <Grid cols={5}>
          <Stat label="Scans imported" value={scans.length} icon={Radar} />
          <Stat label="Locations with personal data" value={findings.length} />
          <Stat label="Identifiers counted" value={totalIds.toLocaleString('en-IN')} hint="counts only, no values" />
          <Stat label="Not parsed" value={notParsed} tone={notParsed ? 'warning' : undefined} hint="PDFs, images, archives — check by hand" />
          <Stat label="Clusters to review" value={toReview} tone={toReview ? 'ai' : undefined} hint={open ? `${open} locations open to 50+ people` : undefined} />
        </Grid>

        <Card title="Scans" subtitle="Each row is one scan report. Open a scan to see its findings, clusters and what changed." padded={false}>
          {!sorted.length && !loading ? (
            <EmptyState icon={ScanSearch} title="No scans yet" text="Run the scanner on a file share or database, then import its report. Or import the bundled demo report." action={<Button variant="primary" icon={Upload} onClick={() => setImporting(true)}>Import scan report</Button>} />
          ) : (
            <Table
              loading={loading}
              rows={sorted}
              onRowClick={(s) => navigate(p(`discovery/${s.id}`))}
              columns={[
                {
                  key: 'name',
                  label: 'Scan',
                  render: (s: any) => (
                    <div>
                      <div className="small strong">{s.data.name}</div>
                      <div className="tiny muted mono">{s.data.root}</div>
                    </div>
                  ),
                },
                { key: 'kind', label: 'Source', width: 120, render: (s: any) => <Badge size="sm" tone={s.data.sourceKind === 'database' ? 'primary' : s.data.sourceKind === 'cloud_storage' ? 'info' : 'neutral'}>{s.data.sourceKind === 'database' ? 'Database' : s.data.sourceKind === 'cloud_storage' ? 'Cloud storage' : 'File share'}</Badge> },
                { key: 'imported', label: 'Imported', width: 150, render: (s: any) => <div className="small">{fmtDate(s.data.importedAt)}<div className="tiny muted">by {s.data.importedBy}</div></div>, sort: (s: any) => s.data.importedAt },
                { key: 'locations', label: 'Locations', width: 90, align: 'right', render: (s: any) => s.data.stats?.locations ?? '—' },
                { key: 'ids', label: 'Top identifiers', render: (s: any) => <IdChips counts={s.data.stats?.totals || {}} max={3} /> },
                { key: 'np', label: 'Not parsed', width: 100, align: 'right', render: (s: any) => s.data.stats?.notParsed ?? 0 },
                {
                  key: 'clusters',
                  label: 'Clusters',
                  width: 140,
                  render: (s: any) => {
                    const cs = clusters.filter((c) => c.data.scanId === s.id)
                    if (!cs.length) return <span className="tiny muted">not clustered</span>
                    const pr = cs.filter((c) => c.data.status === 'proposed').length
                    const ac = cs.filter((c) => c.data.status === 'accepted').length
                    return (
                      <div className="row-wrap" style={{ gap: 4 }}>
                        {ac > 0 && <Badge tone="success" size="sm">{ac} accepted</Badge>}
                        {pr > 0 && <Badge tone="ai" size="sm">{pr} to review</Badge>}
                      </div>
                    )
                  },
                },
              ]}
            />
          )}
        </Card>

        <ChangesCard scan={latestWithBase} findings={findings} scans={scans} onImport={() => setImporting(true)} />
        <DetectorCard />
      </div>
      <ImportScanModal open={importing} onClose={() => setImporting(false)} />
    </Page>
  )
}

function ChangesCard({ scan, findings, scans, onImport }: { scan: any; findings: any[]; scans: any[]; onImport: () => void }) {
  const p = useOrgPath()
  const navigate = useNavigate()
  const diff = useMemo(() => (scan ? diffScans(findings.filter((f) => f.data.scanId === scan.id), findings.filter((f) => f.data.scanId === scan.data.baselineScanId)) : null), [scan, findings])
  if (!scan || !diff) {
    return (
      <Card title="What changed since the last scan" icon={ShieldCheck}>
        <Callout tone="info" action={<Button size="sm" variant="primary" icon={Upload} onClick={onImport}>Import a re-scan</Button>}>
          Each source has been scanned once so far, so there is nothing to compare yet. Import a newer report of the same source — the bundled demo report is today's re-scan of the Pune office file server — to see new personal-data stores, removed files and changed counts.
        </Callout>
      </Card>
    )
  }
  const base = scans.find((s) => s.id === scan.data.baselineScanId)
  const newWithIds = diff.added.filter((f) => Object.keys(f.data.counts || {}).length)
  return (
    <Card title="What changed since the last scan" subtitle={`${scan.data.name} compared with ${base?.data?.name || 'the previous scan'}`} actions={<Button size="sm" onClick={() => navigate(p(`discovery/${scan.id}?tab=changes`))}>See every change</Button>}>
      <div className="stack">
        <Grid cols={4} gap={10}>
          <Stat label="New locations" value={diff.added.length} tone={diff.added.length ? 'warning' : undefined} />
          <Stat label="Removed" value={diff.removed.length} tone={diff.removed.length ? 'success' : undefined} />
          <Stat label="Changed counts" value={diff.changed.length} />
          <Stat label="Unchanged" value={diff.unchanged} />
        </Grid>
        {newWithIds.length > 0 && (
          <Callout tone="warning" title={`New personal-data store${newWithIds.length === 1 ? '' : 's'} found since the last scan`}>
            {newWithIds.map((f) => (
              <div key={f.id} className="row-wrap small" style={{ gap: 6, marginTop: 4 }}>
                <span className="mono tiny">{f.data.location}</span>
                <IdChips counts={f.data.counts} max={3} />
                {(f.data.readers || 0) >= 50 && <Badge tone="danger" size="sm">open to {f.data.readers} people</Badge>}
              </div>
            ))}
          </Callout>
        )}
      </div>
    </Card>
  )
}

const SAMPLE = `Ticket #48213 — refund request
Hi team, I cancelled my premium plan but was charged again. My email is meera.k@example.com and my phone is +91 98200 12345 (alternate 9876543210).
I paid with UPI from meera.k@okhdfcbank. Your agent asked for ID, so here is my Aadhaar 2345 6789 0124 and PAN ABCPK1234L.
(Earlier I typed the Aadhaar wrong as 2345 6789 0125 — please ignore that.)
The card I used at the clinic: 4111 1111 1111 1111. My order number is 1234 5678 9012 3456.
Refund to HDFC0001234 please. For the Berlin clinic invoice use IBAN DE89 3704 0044 0532 0130 00.
Clinic GSTIN 27AAPCN1234F1ZI. I was diagnosed with PCOS last year and I'm worried about my pregnancy plans.`

function DetectorCard() {
  const [text, setText] = useState('')
  const [res, setRes] = useState<any | null>(null)
  const run = useAction('discovery', 'detectText')
  return (
    <Card
      title="Try the detector"
      icon={FlaskConical}
      subtitle="Paste any text — a support ticket, an email, a spreadsheet row. The same checks the scanner uses find the identifiers and show only their kind, how many and the last four characters. Nothing you paste is stored."
    >
      <div className="stack">
        <TextArea value={text} onChange={(v) => { setText(v); setRes(null) }} rows={7} mono placeholder="Paste text here, or load the sample support ticket…" />
        <div className="row">
          <Button variant="ghost" onClick={() => { setText(SAMPLE); setRes(null) }}>
            Load a sample ticket
          </Button>
          <div className="grow" />
          <Button variant="primary" icon={ScanSearch} disabled={!text.trim()} onClick={async () => setRes(await run({ text }))}>
            Find personal data
          </Button>
        </div>
        {res && (
          <div className="stack">
            <div className="row-wrap" style={{ gap: 8 }}>
              <Badge tone={res.total ? 'warning' : 'success'}>{res.total ? `${res.total} identifiers found` : 'No identifiers found'}</Badge>
              <span className="small muted">in {res.chars.toLocaleString('en-IN')} characters · values are never shown</span>
            </div>
            {res.found.length > 0 && (
              <Table
                dense
                rows={res.found}
                rowKey={(r: any) => r.type}
                columns={[
                  { key: 'label', label: 'Kind', width: 180, render: (r: any) => <IdChip type={r.type} /> },
                  { key: 'count', label: 'Found', width: 70, align: 'right' },
                  { key: 'masked', label: 'Masked (last 4 only)', width: 200, render: (r: any) => <span className="mono tiny">{r.masked.join('  ')}</span> },
                  { key: 'how', label: 'How it is checked', render: (r: any) => <span className="tiny">{r.how}{r.note ? ` (${r.note})` : ''}</span> },
                ]}
              />
            )}
            {res.rejected.length > 0 && (
              <Callout tone="success" icon={ShieldCheck} title="Check digits stopped false alarms">
                {res.rejected.map((r: any) => (
                  <div key={r.type} className="small" style={{ marginTop: 4 }}>
                    {r.why}
                  </div>
                ))}
              </Callout>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

export function ImportScanModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState('demo')
  const [json, setJson] = useState('')
  const [busy, setBusy] = useState(false)
  const importScan = useAction('discovery', 'importScan')
  const demoReport = useAction('discovery', 'demoReport')
  const { orgId } = useOrg()
  const navigate = useNavigate()
  const p = useOrgPath()
  const close = () => {
    setJson('')
    onClose()
  }
  const go = async () => {
    setBusy(true)
    try {
      const r: any = await importScan(mode === 'demo' ? { demo: true } : { report: json })
      toast(`Imported ${r.findings} locations${r.known ? ` — ${r.known} belong to systems you already accepted` : ''}`)
      close()
      navigate(p(`discovery/${r.scan.id}`))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={close}
      width={680}
      icon={Upload}
      title="Import a scan report"
      subtitle="Reports come from the Secomp scanner (secomp.scan-report/1). They hold locations, kinds of identifier and counts — no personal data. Reports with unmasked samples are rejected."
      footer={
        <>
          <div className="grow" />
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" icon={Upload} loading={busy} disabled={mode === 'paste' && !json.trim()} onClick={go}>
            Import
          </Button>
        </>
      }
    >
      <div className="stack">
        <RadioCards
          value={mode}
          onChange={setMode}
          cols={2}
          options={[
            { value: 'demo', label: 'Use the bundled demo report', hint: orgId === 'org_nirvaya' ? "Today's re-scan of the Pune office file server — compare it with the first scan." : 'A small file-share scan for this client.' },
            { value: 'paste', label: 'Paste a report (JSON)', hint: 'Copy the contents of report.json written by the scanner.' },
          ]}
        />
        {mode === 'paste' && (
          <div className="stack-sm">
            <TextArea value={json} onChange={setJson} rows={10} mono placeholder={'{\n  "schema": "secomp.scan-report/1",\n  "source": { "kind": "file_share", "label": "…" },\n  "findings": [ … ]\n}'} />
            <div className="row">
              <Button
                size="sm"
                variant="ghost"
                icon={FileJson}
                onClick={async () => {
                  const r = await demoReport({})
                  setJson(JSON.stringify(r, null, 2))
                }}
              >
                Load the demo report into the box
              </Button>
              <span className="tiny muted">You can edit it first — try adding an unmasked sample to see the import refuse it.</span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

