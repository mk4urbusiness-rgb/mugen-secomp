// DPDP Consent Manager connector: receive ISO/IEC TS 27560-style consent artefacts and record them in the ledger.
import { Building2, CheckCircle2, FileJson, RefreshCw, Shuffle, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useOrgPath, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Countdown, fmtDate, fmtDateTime, Grid, KeyValue, Page, StatusPill, Table, Tag, TextArea, timeAgo, toast } from '../../ui'
import { ConsentTabs } from './shared'

function sample(org: any, purposes: any[], notice: string) {
  const now = Date.now()
  const id = `cma-${new Date(now).toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 8)}`
  const pick = purposes.find((p) => p.data.key === 'newsletter') || purposes[0]
  return {
    schema: 'secomp.cm-artefact/0.2 (ISO/IEC TS 27560 style)',
    artefact_id: id,
    consent_manager: { id: 'cm-sandbox-01', name: 'Sandbox Consent Manager (not registered)' },
    data_principal: { ref: `dp-${Math.random().toString(16).slice(2, 10)}`, ref_type: 'cm_pseudonymous_id' },
    data_fiduciary: { id: org?.data?.slug || 'org', name: org?.data?.legalName || org?.data?.name || '' },
    event: 'consent_given',
    purposes: pick ? [{ id: pick.data.key, label: pick.data.label, status: 'granted' }] : [],
    data_items: pick?.data?.key === 'newsletter' ? ['name', 'email'] : (pick?.data?.dataCategories || ['contact']).slice(0, 3),
    notice: { version: notice, language: 'en' },
    validity: { from: new Date(now).toISOString(), until: new Date(now + 365 * 86400000).toISOString() },
    retention: { record_years: 7 },
    signature: { alg: 'ES256', value: 'PLACEHOLDER-SIGNATURE-NOT-VERIFIED-IN-DEMO' },
  }
}

export function ConsentManagerPage() {
  const { org } = useOrg()
  const p = useOrgPath()
  const catalog = useCatalog()
  const { items: purposes } = useRecords('consent.purpose', { status: 'approved' })
  const { items: artefacts, loading } = useRecords('consent.artefact')
  const receive = useAction('consent', 'receiveArtefact')
  const [text, setText] = useState('')
  const [result, setResult] = useState<any>(null)
  const regDate = useMemo(() => catalog.deadlines.find((d: any) => d.key === 'dpdp_consent_managers')?.date || '2026-11-13', [catalog])
  const fresh = () => JSON.stringify(sample(org, purposes, 'v3'), null, 2)
  useEffect(() => {
    if (!text && org && purposes.length) setText(fresh())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id, purposes.length])
  const open = Date.parse(regDate) <= Date.now()

  const breakIt = () => {
    try {
      const a = JSON.parse(text)
      delete a.data_items
      a.purposes = [...(a.purposes || []), { id: 'location_ads', label: 'Location-based ads', status: 'granted' }]
      setText(JSON.stringify(a, null, 2))
      toast('Removed data_items and added a purpose that is not in the register', 'info')
    } catch {
      toast('Fix the JSON first', 'warning')
    }
  }

  return (
    <Page
      title="DPDP Consent Manager"
      subtitle="People in India will be able to give, manage and withdraw consent through a registered Consent Manager. Secomp accepts their consent artefacts and records them in the same ledger."
    >
      <ConsentTabs active="manager" />
      <Grid cols={3}>
        <Card icon={Building2} title="Registration opens" subtitle="DPDP Rules 2025, Rule 4 and the First Schedule">
          <div className="stack-sm">
            <strong style={{ fontSize: 22 }}>{fmtDate(regDate)}</strong>
            {!open && <Countdown deadline={regDate} />}
          </div>
        </Card>
        <Card icon={XCircle} title="Registered Consent Managers" subtitle="Board register">
          <div className="stack-sm">
            <strong style={{ fontSize: 22 }}>0</strong>
            <span className="small muted">None is registered yet, and the Board has not published an interoperability standard.</span>
          </div>
        </Card>
        <Card icon={CheckCircle2} title="Connector" subtitle="Ready in sandbox mode">
          <div className="stack-sm">
            <StatusPill status="active" label="Accepting sandbox artefacts" />
            <span className="small muted">Records are kept 7 years, as the Rules expect of Consent Managers.</span>
          </div>
        </Card>
      </Grid>

      <Callout tone="info" title="How it will work">
        A Consent Manager is a registered, data-blind platform — like the RBI Account Aggregators that already run this model. When a person says yes or no there, it sends {org?.data?.name || 'you'} a signed artefact: who (a pseudonymous reference), which purposes, which data, which notice version and for how long. Secomp checks it against the purpose register and adds it to the hash-chained ledger with the channel “Consent Manager”.
      </Callout>

      <Grid cols={2}>
        <Card
          title="Try it: receive a consent artefact"
          subtitle="Edit the sample if you like, then press Receive."
          icon={FileJson}
          footer={
            <div className="row-between" style={{ width: '100%' }}>
              <div className="row">
                <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => { setText(fresh()); setResult(null) }}>
                  New sample
                </Button>
                <Button size="sm" variant="ghost" icon={Shuffle} onClick={breakIt}>
                  Make it invalid
                </Button>
              </div>
              <Button
                variant="primary"
                onClick={async () => {
                  const r = await receive({ artefact: text })
                  setResult(r)
                  if (r.ok) {
                    toast(`Recorded as ledger entry #${r.entry.data.seq}`, 'success')
                    setText(fresh())
                  } else toast(`Rejected — ${r.errors.length} problem${r.errors.length === 1 ? '' : 's'} found`, 'danger')
                }}
              >
                Receive artefact
              </Button>
            </div>
          }
        >
          <TextArea value={text} onChange={setText} rows={20} mono />
        </Card>
        <div className="stack">
          {result && (result.ok ? (
            <Callout tone="success" title={`Recorded — ledger entry #${result.entry.data.seq}`} action={<Button size="sm" to={p(`consent/ledger?q=${encodeURIComponent(result.entry.data.receiptId)}`)}>Open in ledger</Button>}>
              <div className="stack-sm">
                <span>
                  {result.entry.data.subjectRef} · {result.entry.data.action === 'withdraw' ? 'withdrew' : 'gave consent'} · receipt <span className="mono">{result.entry.data.receiptId}</span>
                </span>
                {(result.warnings || []).map((w: string) => (
                  <span key={w} className="small muted">{w}</span>
                ))}
              </div>
            </Callout>
          ) : (
            <Callout tone="danger" title="Artefact rejected">
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {result.errors.map((e: string) => (
                  <li key={e} className="small">{e}</li>
                ))}
              </ul>
            </Callout>
          ))}
          <Card title="What the connector checks">
            <KeyValue
              cols={1}
              items={[
                { label: 'Fiduciary', value: `data_fiduciary.id must be “${org?.data?.slug}”` },
                { label: 'Purposes', value: <span className="row-wrap gap-4">{purposes.map((x) => <Tag key={x.id}>{x.data.key}</Tag>)}</span> },
                { label: 'Required fields', value: 'artefact_id, data_principal.ref, data_items, notice.version, validity, event, signature' },
                { label: 'Validity', value: 'until must be after from, and not already over' },
                { label: 'Duplicates', value: 'The same artefact_id is accepted once' },
                { label: 'Signature', value: 'Checked once a Consent Manager is registered and publishes its key' },
              ]}
            />
          </Card>
        </div>
      </Grid>

      <Card title="Received artefacts" padded={false}>
        <Table
          loading={loading}
          rows={artefacts}
          empty="Nothing received yet — use the sample above."
          columns={[
            { key: 'receivedAt', label: 'Received', width: 130, render: (r) => <span className="small" title={fmtDateTime(r.data.receivedAt)}>{timeAgo(r.data.receivedAt)}</span> },
            { key: 'artefactId', label: 'Artefact', render: (r) => <span className="mono small">{r.data.artefactId || '—'}</span> },
            { key: 'principalRef', label: 'Person', render: (r) => <span className="mono small">{r.data.principalRef || '—'}</span> },
            { key: 'purposes', label: 'Purposes', render: (r) => <span className="row-wrap gap-4">{(r.data.purposes || []).map((x: string) => <Tag key={x}>{x}</Tag>)}</span> },
            { key: 'event', label: 'Event', width: 140, render: (r) => <span className="small">{String(r.data.event || '').replace('consent_', '')}</span> },
            { key: 'status', label: 'Result', width: 120, render: (r) => (r.data.status === 'recorded' ? <StatusPill status="pass" label="Recorded" /> : <StatusPill status="fail" label={`Rejected (${(r.data.errors || []).length})`} />) },
            { key: 'ledgerSeq', label: 'Ledger', width: 80, render: (r) => (r.data.ledgerSeq ? <Link to={p(`consent/ledger?q=%23${r.data.ledgerSeq}`)}>#{r.data.ledgerSeq}</Link> : <Badge>—</Badge>) },
          ]}
        />
      </Card>
    </Page>
  )
}
