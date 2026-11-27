// Deletion certificates: list, view (the HTML certificate), download, and verify its SHA-256 in the browser.
import { Download, FileCheck2, ShieldCheck, ShieldX } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useOrgPath, useRecord, useRecords } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, fmtDateTime, Grid, KeyValue, LoadingBlock, Page, Stat, Table, toast } from '../../ui'
import { ACTION_LABEL, ACTION_TONE, downloadFile, RetentionTabs, sha256Hex } from './shared'

export function CertificatesPage() {
  const { items, loading } = useRecords('retention.certificate')
  const navigate = useNavigate()
  const p = useOrgPath()
  const total = items.reduce((n, c) => n + (c.data.count || 0), 0)
  const sorted = [...items].sort((a, b) => String(b.data.issuedAt).localeCompare(String(a.data.issuedAt)))
  return (
    <Page title="Deletion certificates" subtitle="Proof that a retention rule ran: what was removed, from where, under which rule, and who approved it. Each certificate is sealed with a SHA-256 hash.">
      <RetentionTabs active="certificates" />
      <Grid cols={3}>
        <Stat label="Certificates" value={items.length} icon={FileCheck2} />
        <Stat label="Records removed or anonymised" value={total} />
        <Stat label="Latest" value={sorted[0] ? sorted[0].data.no : '—'} hint={sorted[0] ? fmtDateTime(sorted[0].data.issuedAt) : 'None yet'} />
      </Grid>
      <Card padded={false}>
        <Table
          loading={loading}
          rows={sorted}
          onRowClick={(r) => navigate(p(`retention/certificates/${r.id}`))}
          empty="No certificates yet. Approve and run a dry run on the Retention rules tab."
          columns={[
            { key: 'no', label: 'Certificate', width: 190, render: (r) => <span className="mono strong">{r.data.no}</span> },
            { key: 'issuedAt', label: 'Issued', width: 160, render: (r) => <span className="small">{fmtDateTime(r.data.issuedAt)}</span> },
            { key: 'systemName', label: 'System' },
            { key: 'ruleName', label: 'Rule' },
            { key: 'action', label: 'What happened', width: 120, render: (r) => <Badge tone={ACTION_TONE[r.data.action]}>{ACTION_LABEL[r.data.action]}</Badge> },
            { key: 'count', label: 'Records', width: 80 },
            { key: 'approvedBy', label: 'Approved by', width: 140 },
            { key: 'hash', label: 'SHA-256', width: 120, render: (r) => <span className="mono tiny">{String(r.data.hash).slice(0, 12)}…</span> },
          ]}
        />
      </Card>
    </Page>
  )
}

export function CertificatePage() {
  const { certId } = useParams()
  const p = useOrgPath()
  const { rec, loading } = useRecord('retention.certificate', certId)
  const [check, setCheck] = useState<{ ok: boolean; hash: string } | null>(null)
  if (loading && !rec) return <LoadingBlock height={300} />
  if (!rec)
    return (
      <Page title="Certificate not found" back={p('retention/certificates')}>
        <Card>
          <EmptyState title="This certificate does not exist" />
        </Card>
      </Page>
    )
  const d = rec.data
  const verify = async () => {
    const h = await sha256Hex(d.html)
    if (!h) {
      toast('This browser cannot hash files on this address (it needs https or localhost)', 'warning')
      return
    }
    setCheck({ ok: h === d.hash, hash: h })
    toast(h === d.hash ? 'The certificate is unchanged — its hash matches' : 'The certificate was changed — hashes differ', h === d.hash ? 'success' : 'danger')
  }
  return (
    <Page
      title={`Deletion certificate ${d.no}`}
      back={{ to: p('retention/certificates'), label: 'Deletion certificates' }}
      subtitle={`${d.count} records · ${d.systemName} · ${fmtDateTime(d.issuedAt)}`}
      actions={
        <>
          <Button icon={Download} onClick={() => downloadFile(`${d.no}.html`, d.html)}>
            Download HTML
          </Button>
          <Button variant="primary" icon={ShieldCheck} onClick={verify}>
            Verify hash
          </Button>
        </>
      }
    >
      {check && (
        <Callout tone={check.ok ? 'success' : 'danger'} icon={check.ok ? ShieldCheck : ShieldX} title={check.ok ? 'Hash verified in your browser' : 'Hash does not match'}>
          Recomputed SHA-256: <span className="mono">{check.hash}</span>
        </Callout>
      )}
      <Grid cols={3}>
        <Card title="Proof" style={{ gridColumn: 'span 1' }}>
          <KeyValue
            cols={1}
            items={[
              { label: 'SHA-256 of this certificate', value: <span className="mono tiny" style={{ wordBreak: 'break-all' }}>{d.hash}</span> },
              { label: 'SHA-256 of the record list', value: <span className="mono tiny" style={{ wordBreak: 'break-all' }}>{d.listHash}</span> },
              { label: 'Rule', value: <Link to={p(`retention/rule/${d.ruleId}`)}>{d.ruleName}</Link> },
              { label: 'Approved by', value: `${d.approvedBy} · ${fmtDateTime(d.approvedAt)}` },
              { label: 'Executed by', value: d.executedBy },
              { label: 'Method', value: d.method },
            ]}
          />
        </Card>
        <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
          <Card padded={false}>
            <iframe title={`Certificate ${d.no}`} srcDoc={d.html} style={{ width: '100%', height: 900, border: 0, display: 'block', borderRadius: 10 }} />
          </Card>
        </div>
      </Grid>
    </Page>
  )
}
