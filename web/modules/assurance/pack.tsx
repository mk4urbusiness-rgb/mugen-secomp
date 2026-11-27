// Assurance → Regulator pack: one click builds a single report with everything a regulator usually asks for,
// downloadable as HTML (and JSON), with DRAFT markers on anything not yet signed, approved or published.
import { Braces, Download, Eye, FileCode2, Package } from 'lucide-react'
import { useState } from 'react'
import { useAction, useRecords } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, Grid, IconButton, LoadingBlock, Modal, Page, Table, toast, fmtDateTime } from '../../ui'
import { canWrite, downloadText, useRole } from './bits'

const WHAT = [
  ['Register of processing', 'every activity, its lawful basis and sign-off'],
  ['DPIAs', 'screening results and the full assessments'],
  ['Transfer register', 'every cross-border flow, mechanism and TIA'],
  ['Privacy request log', 'requests, deadlines and when they were answered'],
  ['Breach register', 'incidents, severity and status'],
  ['Policies and notices', 'versions, status and text fingerprints'],
  ['Training records', 'completion by course'],
  ['Consent proof', 'the tamper-evident ledger and the banner'],
  ['Vendors and DPAs', 'processors and their contracts'],
  ['Control tests and findings', 'the latest test results and audit findings'],
]

export function PackPage() {
  const { items: packs, loading } = useRecords('assurance.pack')
  const build = useAction('assurance', 'buildPack')
  const role = useRole()
  const writer = canWrite(role) || role === 'auditor'
  const [preview, setPreview] = useState<any>(null)
  const latest = packs[0]

  const make = async () => {
    const p = await build()
    toast(`Regulator pack ready — ${p.data.summary.length} sections, ${p.data.draftCount} items marked DRAFT`, 'success')
  }
  const dlHtml = (p: any) => downloadText(`${p.data.fileBase}.html`, p.data.html, 'text/html')
  const dlJson = (p: any) => downloadText(`${p.data.fileBase}.json`, JSON.stringify(p.data.json, null, 2), 'application/json')

  return (
    <Page
      title="Regulator pack"
      subtitle="One click builds a single report with everything a regulator usually asks for. Anything not yet signed, approved or published is clearly marked DRAFT."
      actions={
        writer && (
          <Button variant="primary" icon={Package} onClick={make}>
            Build regulator pack
          </Button>
        )
      }
    >
      {loading && !packs.length ? (
        <LoadingBlock />
      ) : latest ? (
        <Card
          title={`Latest pack — ${fmtDateTime(latest.data.builtAt)}`}
          subtitle={`Built by ${latest.data.by} · ${latest.data.summary.reduce((n: number, s: any) => n + s.count, 0)} rows across ${latest.data.summary.length} sections`}
          icon={Package}
          actions={
            <>
              <Button size="sm" icon={Eye} onClick={() => setPreview(latest)}>
                Preview
              </Button>
              <Button size="sm" icon={FileCode2} onClick={() => dlHtml(latest)}>
                Download HTML
              </Button>
              <Button size="sm" variant="ghost" icon={Braces} onClick={() => dlJson(latest)}>
                JSON
              </Button>
            </>
          }
        >
          <div className="stack">
          {latest.data.draftCount > 0 && (
            <Callout tone="warning" title={`${latest.data.draftCount} items are marked DRAFT`}>
              They are included so nothing is hidden, but a regulator will see they are not yet signed, approved or published. Sign or publish them, then build the pack again.
            </Callout>
          )}
          <Grid cols={3} min={220} gap={12}>
            {latest.data.summary.map((s: any) => (
              <div key={s.key} className="card card-compact" style={{ padding: '12px 14px' }}>
                <div className="row-between">
                  <span className="strong">{s.title}</span>
                  <span className="muted">{s.count}</span>
                </div>
                <div className="mt-8">{s.drafts ? <Badge tone="warning" size="sm">{s.drafts} DRAFT</Badge> : <Badge tone="success" size="sm">All final</Badge>}</div>
              </div>
            ))}
          </Grid>
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState icon={Package} title="No pack built yet" text="Build one now — it takes a second and reads the records as they are today." action={writer && <Button variant="primary" icon={Package} onClick={make}>Build regulator pack</Button>} />
        </Card>
      )}

      <Grid cols={2}>
        <Card title="What goes into the pack" subtitle="The same structure every time, so a regulator — or your auditor — finds things where they expect them.">
          <ul style={{ margin: 0, paddingLeft: 18 }} className="stack-sm">
            {WHAT.map(([t, d]) => (
              <li key={t}>
                <span className="strong">{t}</span> <span className="muted">— {d}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Earlier packs" subtitle="Each pack is a snapshot; download any of them again.">
          <Table
            dense
            rows={packs}
            empty="None yet."
            columns={[
              { key: 'builtAt', label: 'Built', render: (p: any) => fmtDateTime(p.data.builtAt) },
              { key: 'by', label: 'By', render: (p: any) => p.data.by },
              { key: 'drafts', label: 'DRAFT', align: 'right', render: (p: any) => p.data.draftCount },
              {
                key: 'dl',
                label: '',
                sort: false,
                width: 110,
                render: (p: any) => (
                  <span className="row" style={{ gap: 2 }}>
                    <IconButton size="sm" icon={Eye} label="Preview" onClick={() => setPreview(p)} />
                    <IconButton size="sm" icon={Download} label="Download HTML" onClick={() => dlHtml(p)} />
                  </span>
                ),
              },
            ]}
          />
        </Card>
      </Grid>

      <Modal
        open={!!preview}
        onClose={() => setPreview(null)}
        title="Regulator pack preview"
        subtitle={preview ? `${preview.data.fileBase}.html` : ''}
        width={1080}
        footer={
          preview && (
            <>
              <Button variant="ghost" onClick={() => setPreview(null)}>
                Close
              </Button>
              <Button variant="primary" icon={Download} onClick={() => dlHtml(preview)}>
                Download HTML
              </Button>
            </>
          )
        }
      >
        {preview && <iframe title="Regulator pack" srcDoc={preview.data.html} style={{ width: '100%', height: '68vh', border: '1px solid var(--border)', borderRadius: 8, background: '#fff' }} />}
      </Modal>
    </Page>
  )
}
