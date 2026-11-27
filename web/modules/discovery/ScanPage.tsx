// One scan: summary, what changed since the baseline, AI clusters (accept → system + register record,
// or reject), and every finding (location, kinds, counts, who can read it, "not parsed" flags).
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, FileWarning, Layers, Lock, Sparkles, Users, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import { AiCard, Badge, BarChart, Button, Callout, Card, EmptyState, Field, FormRow, Grid, KeyValue, LoadingBlock, Modal, Page, PersonName, PersonSelect, RadioCards, Select, Stat, Table, Tabs, TextArea, TextInput, toast } from '../../ui'
import { diffScans, fmtBytes, fmtDate, hostingLabel, HOSTING_OPTIONS, IdChip, IdChips, idLabel, KIND_OPTIONS } from './shared'

export function ScanPage() {
  const { scanId } = useParams()
  const p = useOrgPath()
  const { rec: scan, loading } = useRecord<any>('discovery.scan', scanId)
  const { items: findings } = useRecords<any>('discovery.finding', scanId ? { scanId } : null)
  const { items: baseFindings } = useRecords<any>('discovery.finding', scan?.data?.baselineScanId ? { scanId: scan.data.baselineScanId } : { scanId: '__none__' })
  const { items: clusters } = useRecords<any>('discovery.cluster', scanId ? { scanId } : null)
  const { rec: baseline } = useRecord<any>('discovery.scan', scan?.data?.baselineScanId || null)
  const cluster = useAction('discovery', 'clusterScan')
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'clusters'
  const setTab = (t: string) => {
    const next = new URLSearchParams(params)
    next.set('tab', t)
    setParams(next, { replace: true })
  }
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const diff = useMemo(() => (scan?.data?.baselineScanId && baseFindings.length ? diffScans(findings, baseFindings) : null), [scan, findings, baseFindings])
  if (loading && !scan) return <Page title="Scan" back={p('discovery')}><LoadingBlock /></Page>
  if (!scan) return <Page title="Scan" back={p('discovery')}><EmptyState title="Scan not found" /></Page>
  const s = scan.data
  const fresh = findings.filter((f) => f.data.status === 'new' && !f.data.clusterId)
  const totals = s.stats?.totals || {}
  const open = findings.filter((f) => (f.data.readers || 0) >= 50)
  const notParsed = findings.filter((f) => !f.data.parsed)
  const shown = findings.filter((f) => (filter === 'not_parsed' ? !f.data.parsed : filter === 'open' ? (f.data.readers || 0) >= 50 : filter === 'new' ? f.data.status === 'new' : true))
  const order = (c: any) => (c.data.status === 'proposed' ? 0 : c.data.status === 'accepted' ? 1 : 2)
  const sortedClusters = [...clusters].sort((a, b) => order(a) - order(b))

  const runCluster = async () => {
    setBusy(true)
    try {
      const r: any = await cluster({ scanId })
      toast(r.created ? `AI grouped ${fresh.length} findings into ${r.created} cluster${r.created === 1 ? '' : 's'} — review each one` : r.message, r.created ? 'ai' : 'info')
      setTab('clusters')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page
      title={s.name}
      back={{ to: p('discovery'), label: 'Discovery' }}
      subtitle={
        <span className="row-wrap" style={{ gap: 6 }}>
          <Badge size="sm">{s.sourceKind === 'database' ? 'Database' : s.sourceKind === 'cloud_storage' ? 'Cloud storage' : 'File share'}</Badge>
          <span className="mono tiny">{s.root}</span>
          <span className="small muted">· imported {fmtDate(s.importedAt)} by {s.importedBy} · {s.scanner}</span>
        </span>
      }
      actions={
        <Button variant="ai" icon={Sparkles} loading={busy} disabled={!fresh.length} onClick={runCluster} title={fresh.length ? '' : 'Every finding is already in a cluster'}>
          Cluster with AI{fresh.length ? ` (${fresh.length})` : ''}
        </Button>
      }
    >
      <div className="stack-lg">
        <Grid cols={5}>
          <Stat label="Locations with personal data" value={findings.length} icon={Layers} />
          <Stat label="Files looked at" value={(s.stats?.filesSeen || 0).toLocaleString('en-IN')} hint={s.stats?.bytes ? fmtBytes(s.stats.bytes) : undefined} />
          <Stat label="Identifiers counted" value={(s.stats?.totalCount || 0).toLocaleString('en-IN')} hint={`${Object.keys(totals).length} kinds`} />
          <Stat label="Not parsed" value={notParsed.length} tone={notParsed.length ? 'warning' : undefined} icon={FileWarning} hint="check these by hand" onClick={() => { setTab('findings'); setFilter('not_parsed') }} />
          <Stat label="Open to 50+ people" value={open.length} tone={open.length ? 'danger' : undefined} icon={Users} onClick={() => { setTab('findings'); setFilter('open') }} />
        </Grid>
        <Callout tone="info" icon={Lock}>
          This report lists <strong>where</strong>, <strong>what kind</strong> and <strong>how many</strong> — never the values. {s.notes || ''}
        </Callout>
        <Card title="Kinds of identifier found" subtitle="Total count across all locations in this scan">
          <BarChart horizontal height={Math.max(140, Object.keys(totals).length * 26)} data={Object.entries(totals).sort((a: any, b: any) => b[1] - a[1]).map(([k, v]: any) => ({ label: idLabel(k), value: v }))} />
        </Card>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'clusters', label: 'Clusters', count: clusters.length, icon: Sparkles },
            { key: 'findings', label: 'Findings', count: findings.length },
            { key: 'changes', label: 'What changed', badge: diff && (diff.added.length || diff.removed.length) ? <Badge tone="warning" size="sm">{diff.added.length + diff.removed.length}</Badge> : undefined },
          ]}
        />
        {tab === 'clusters' && (
          <div className="stack">
            {fresh.length > 0 && (
              <Callout tone="ai" icon={Sparkles} title={`${fresh.length} finding${fresh.length === 1 ? ' is' : 's are'} not in any cluster yet`} action={<Button size="sm" variant="ai" loading={busy} onClick={runCluster}>Cluster with AI</Button>}>
                The AI groups findings into recognisable stores — “HR folder”, “support ticket exports” — each with a suggested system and register record, and a warning where false positives are likely. It sees only locations and counts.
              </Callout>
            )}
            {!clusters.length && !fresh.length && <EmptyState compact title="No clusters" text="Every finding belongs to a system that was already accepted in an earlier scan." />}
            {sortedClusters.map((c) => (
              <ClusterCard key={c.id} c={c} findings={findings} />
            ))}
          </div>
        )}
        {tab === 'findings' && (
          <div className="stack">
            <div className="row-wrap" style={{ gap: 8 }}>
              <Select value={filter} onChange={setFilter} allowEmpty={false} style={{ width: 220 }} options={[{ value: '', label: 'All findings' }, { value: 'new', label: 'Not reviewed yet' }, { value: 'not_parsed', label: 'Not parsed' }, { value: 'open', label: 'Open to 50+ people' }]} />
              <span className="small muted">{shown.length} shown</span>
            </div>
            <FindingsTable rows={shown} clusters={clusters} />
          </div>
        )}
        {tab === 'changes' && <ChangesPanel diff={diff} baseline={baseline} />}
      </div>
    </Page>
  )
}

function FindingsTable({ rows, clusters }: { rows: any[]; clusters: any[] }) {
  const cname = (id: string) => clusters.find((c) => c.id === id)?.data?.name
  return (
    <Table
      dense
      rows={rows}
      empty="No findings match."
      columns={[
        {
          key: 'location',
          label: 'Location',
          render: (f: any) => (
            <div>
              <div className="mono tiny strong" style={{ wordBreak: 'break-all' }}>
                {f.data.location}
              </div>
              <div className="tiny muted">
                {f.data.format}
                {f.data.files ? ` · ${f.data.files} files` : ''}
                {f.data.size ? ` · ${fmtBytes(f.data.size)}` : ''}
                {f.data.modifiedAt ? ` · changed ${fmtDate(f.data.modifiedAt)}` : ''}
              </div>
              {f.data.hint && <div className="tiny" style={{ color: 'var(--warning)' }}>{f.data.hint}</div>}
            </div>
          ),
          sort: (f: any) => f.data.location,
        },
        {
          key: 'ids',
          label: 'What was found',
          width: 300,
          render: (f: any) => (
            <div className="stack-sm">
              <IdChips counts={f.data.counts} max={4} />
              {f.data.columns?.length > 0 && <span className="tiny muted">columns: {f.data.columns.join(', ')}</span>}
            </div>
          ),
          sort: false,
        },
        {
          key: 'readers',
          label: 'Who can read it',
          width: 190,
          render: (f: any) => (
            <div className="small">
              {(f.data.readers || 0) >= 50 && <Badge tone="danger" size="sm" icon={AlertTriangle}>broad access</Badge>} {f.data.readableBy || '—'}
              <div className="tiny muted">owner: {f.data.owner || '—'}</div>
            </div>
          ),
          sort: (f: any) => f.data.readers || 0,
        },
        { key: 'parsed', label: 'Read?', width: 110, render: (f: any) => (f.data.parsed ? <Badge tone="success" size="sm">parsed</Badge> : <Badge tone="warning" size="sm" title={f.data.reason}>not parsed</Badge>), sort: (f: any) => (f.data.parsed ? 1 : 0) },
        {
          key: 'status',
          label: 'Status',
          width: 170,
          render: (f: any) =>
            f.data.status === 'reviewed' ? (
              <span className="tiny">
                <Badge tone="success" size="sm">known</Badge> {f.data.knownAs || cname(f.data.clusterId)}
              </span>
            ) : f.data.status === 'clustered' ? (
              <span className="tiny">
                <Badge tone="ai" size="sm">in cluster</Badge> {cname(f.data.clusterId)}
              </span>
            ) : f.data.status === 'dismissed' ? (
              <Badge size="sm">dismissed</Badge>
            ) : (
              <Badge tone="info" size="sm">new</Badge>
            ),
          sort: (f: any) => f.data.status,
        },
      ]}
    />
  )
}

function ChangesPanel({ diff, baseline }: { diff: ReturnType<typeof diffScans> | null; baseline: any }) {
  const p = useOrgPath()
  if (!diff) {
    return (
      <Callout tone="info" title="First scan of this source">
        There is no earlier report of the same source to compare with. When you import a newer report of the same file share or database, this tab shows new personal-data stores, removed files and changed counts.
      </Callout>
    )
  }
  const deltaChips = (d: Record<string, number>) => (
    <div className="row-wrap" style={{ gap: 4 }}>
      {Object.entries(d).map(([k, n]) => (
        <Badge key={k} tone={n > 0 ? 'warning' : 'success'} size="sm" icon={n > 0 ? ArrowUpRight : ArrowDownRight}>
          {idLabel(k)} {n > 0 ? '+' : ''}
          {n.toLocaleString('en-IN')}
        </Badge>
      ))}
    </div>
  )
  return (
    <div className="stack">
      <div className="small muted">
        Compared with <Link to={p(`discovery/${baseline?.id}`)}>{baseline?.data?.name || 'the previous scan'}</Link> ({fmtDate(baseline?.data?.importedAt)}).
      </div>
      <Grid cols={4} gap={10}>
        <Stat label="New locations" value={diff.added.length} tone={diff.added.length ? 'warning' : undefined} />
        <Stat label="Removed" value={diff.removed.length} tone={diff.removed.length ? 'success' : undefined} />
        <Stat label="Changed counts" value={diff.changed.length} />
        <Stat label="Unchanged" value={diff.unchanged} />
      </Grid>
      <Card title={`New since the last scan (${diff.added.length})`} subtitle="Personal data in places it was not before — check whether each one is expected.">
        <Table
          dense
          rows={diff.added}
          empty="Nothing new."
          columns={[
            { key: 'l', label: 'Location', render: (f: any) => <span className="mono tiny strong">{f.data.location}</span> },
            { key: 'i', label: 'What was found', width: 320, render: (f: any) => <IdChips counts={f.data.counts} /> },
            { key: 'r', label: 'Who can read it', width: 200, render: (f: any) => <span className="small">{(f.data.readers || 0) >= 50 && <Badge tone="danger" size="sm">broad</Badge>} {f.data.readableBy}</span> },
          ]}
        />
      </Card>
      <Grid cols={2}>
        <Card title={`Removed (${diff.removed.length})`} subtitle="In the last scan but not in this one — deleted or moved.">
          <Table dense rows={diff.removed} empty="Nothing removed." columns={[{ key: 'l', label: 'Location', render: (f: any) => <span className="mono tiny">{f.data.location}</span> }, { key: 'i', label: 'Had', width: 220, render: (f: any) => <IdChips counts={f.data.counts} max={2} /> }]} />
        </Card>
        <Card title={`Changed (${diff.changed.length})`} subtitle="Same location, different counts.">
          <Table dense rows={diff.changed} rowKey={(x: any) => x.f.id} empty="No counts changed." columns={[{ key: 'l', label: 'Location', render: (x: any) => <span className="mono tiny">{x.f.data.location}</span> }, { key: 'd', label: 'Change', width: 220, render: (x: any) => <div className="stack-sm">{deltaChips(x.deltas)}{x.filesDelta ? <span className="tiny muted">{x.filesDelta > 0 ? '+' : ''}{x.filesDelta} files</span> : null}</div> }]} />
        </Card>
      </Grid>
    </div>
  )
}

function ClusterCard({ c, findings }: { c: any; findings: any[] }) {
  const d = c.data
  const p = useOrgPath()
  const catalog = useCatalog()
  const countryName = (code: string) => catalog.countries.find((x: any) => x.code === code)?.name || code || '—'
  const [accepting, setAccepting] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const reopen = useAction('discovery', 'reopenCluster')
  const locs = findings.filter((f) => (d.findingIds || []).includes(f.id))
  const sys = d.suggestedSystem || {}
  const act = d.suggestedActivity || {}
  const fpTone = d.falsePositiveRisk === 'high' ? 'danger' : d.falsePositiveRisk === 'medium' ? 'warning' : 'success'
  return (
    <>
      <AiCard
        title={
          <span className="row-wrap" style={{ gap: 8 }}>
            <span>{d.name}</span>
            <Badge size="sm">{d.locations} location{d.locations === 1 ? '' : 's'}</Badge>
            <Badge size="sm">{(d.totalCount || 0).toLocaleString('en-IN')} identifiers</Badge>
            <Badge tone={fpTone as any} size="sm">
              false-positive risk: {d.falsePositiveRisk}
            </Badge>
          </span>
        }
        confidence={d.confidence}
        reason={d.reason}
        status={d.status === 'accepted' ? 'accepted' : d.status === 'rejected' ? 'dismissed' : null}
        acceptLabel="Accept…"
        dismissLabel="Reject…"
        onAccept={() => setAccepting(true)}
        onDismiss={() => setRejecting(true)}
      >
        <div className="stack">
          <div className="row-wrap" style={{ gap: 4 }}>
            {(d.dataTypes || []).map((t: string) => (
              <IdChip key={t} type={t} count={d.totals?.[t]} />
            ))}
          </div>
          <div className="tiny muted">{d.falsePositiveNote}</div>
          <Grid cols={2} gap={10}>
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, background: 'var(--surface)' }}>
              <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {sys.matchSystemId ? 'Matches an existing system' : 'Suggested system'}
              </div>
              <div className="small strong" style={{ marginTop: 2 }}>
                {sys.name}
              </div>
              <div className="tiny muted">
                {countryName(sys.country)} · {hostingLabel(sys.hosting)}
              </div>
              <div className="row tiny muted" style={{ gap: 6, marginTop: 4 }}>
                Owner: {sys.ownerPersonId ? <PersonName id={sys.ownerPersonId} /> : <Badge tone="warning" size="sm">to be named</Badge>}
              </div>
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, background: 'var(--surface)' }}>
              <div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {act.matchActivityId ? `Matches register record ${act.matchActivityRef}` : 'Suggested register record'}
              </div>
              <div className="small strong" style={{ marginTop: 2 }}>
                {act.name}
              </div>
              <div className="tiny muted">{act.purpose}</div>
            </div>
          </Grid>
          <details>
            <summary className="small" style={{ cursor: 'pointer' }}>
              Locations in this cluster ({locs.length})
            </summary>
            <div className="stack-sm" style={{ marginTop: 6 }}>
              {locs.map((f) => (
                <div key={f.id} className="row-wrap" style={{ gap: 6 }}>
                  <span className="mono tiny">{f.data.location}</span>
                  {!f.data.parsed && <Badge tone="warning" size="sm">not parsed</Badge>}
                  {(f.data.readers || 0) >= 50 && <Badge tone="danger" size="sm">open to {f.data.readers}</Badge>}
                </div>
              ))}
            </div>
          </details>
          {d.status === 'accepted' && (
            <Callout tone="success" icon={Check}>
              Accepted by {d.decidedBy} on {fmtDate(d.decidedAt)} → system{' '}
              <Link to={p('inventory')}>{d.acceptedSystemName}</Link>
              {d.acceptedActivityId ? (
                <>
                  {' '}
                  · register record <Link to={p(`ropa/${d.acceptedActivityId}`)}>{d.acceptedActivityRef}</Link>
                </>
              ) : (
                ' · not added to the register yet'
              )}
            </Callout>
          )}
          {d.status === 'rejected' && (
            <Callout tone="neutral" icon={X} action={<Button size="sm" variant="ghost" onClick={async () => { await reopen({ clusterId: c.id }); toast('Cluster reopened', 'info') }}>Reopen</Button>}>
              Rejected by {d.decidedBy}: {d.rejectReason}
            </Callout>
          )}
        </div>
      </AiCard>
      <AcceptModal c={accepting ? c : null} onClose={() => setAccepting(false)} />
      <RejectModal c={rejecting ? c : null} onClose={() => setRejecting(false)} />
    </>
  )
}

function AcceptModal({ c, onClose }: { c: any | null; onClose: () => void }) {
  const catalog = useCatalog()
  const { items: systems } = useRecords<any>('system')
  const { items: activities } = useRecords<any>('activity')
  const accept = useAction('discovery', 'acceptCluster')
  const sys = c?.data?.suggestedSystem || {}
  const act = c?.data?.suggestedActivity || {}
  const [mode, setMode] = useState<string>('')
  const [systemId, setSystemId] = useState('')
  const [form, setForm] = useState<any>({})
  const [actMode, setActMode] = useState<string>('')
  const [activityId, setActivityId] = useState('')
  const [activityName, setActivityName] = useState('')
  const key = c?.id
  const [initFor, setInitFor] = useState<string | null>(null)
  if (c && initFor !== key) {
    setInitFor(key)
    setMode(sys.matchSystemId ? 'existing' : 'new')
    setSystemId(sys.matchSystemId || '')
    setForm({ name: sys.name || '', ownerPersonId: sys.ownerPersonId || '', country: sys.country || 'IN', kind: sys.kind || 'file_share', hosting: sys.hosting || 'on_premise' })
    setActMode(act.matchActivityId ? 'existing' : 'new')
    setActivityId(act.matchActivityId || '')
    setActivityName(act.name || '')
  }
  if (!c) return null
  const set = (k: string) => (v: any) => setForm((f: any) => ({ ...f, [k]: v }))
  return (
    <Modal
      open={!!c}
      onClose={onClose}
      width={660}
      icon={Check}
      title={`Accept “${c.data.name}”`}
      subtitle="Accepting turns the cluster into an inventory entry (source: discovery) and, if you like, a register record."
      footer={
        <>
          <div className="grow" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={Check}
            onClick={async () => {
              const r: any = await accept({ clusterId: c.id, mode, systemId, system: { ...form, ownerPersonId: form.ownerPersonId || null }, activity: actMode, activityId, activityName })
              toast(`${mode === 'existing' ? 'Linked to the existing system' : 'System added to the inventory'}${r.activityRef ? ` · ${actMode === 'new' ? 'draft record' : 'linked to'} ${r.activityRef}` : ''}`)
              onClose()
            }}
          >
            Accept
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Which system is this?">
          <RadioCards
            value={mode}
            onChange={setMode}
            cols={2}
            options={[
              { value: 'new', label: 'A new system', hint: 'Add it to the inventory with source “discovery”.' },
              { value: 'existing', label: 'An existing system', hint: sys.matchSystemId ? 'The AI matched it to a system already listed.' : 'Link the findings to a listed system.' },
            ]}
          />
        </Field>
        {mode === 'existing' ? (
          <Field label="Existing system">
            <Select value={systemId} onChange={setSystemId} options={systems.map((s) => ({ value: s.id, label: s.data.name }))} placeholder="Choose a system…" />
          </Field>
        ) : (
          <div className="stack-sm">
            <Field label="Name">
              <TextInput value={form.name} onChange={set('name')} />
            </Field>
            <FormRow cols={2}>
              <Field label="Owner" hint={form.ownerPersonId ? 'Suggested from the department that owns the folder' : 'Nobody suggested — choose one'}>
                <PersonSelect value={form.ownerPersonId} onChange={set('ownerPersonId')} employeesOnly />
              </Field>
              <Field label="Country">
                <Select value={form.country} onChange={set('country')} options={(catalog.countries || []).map((x: any) => ({ value: x.code, label: x.name }))} />
              </Field>
            </FormRow>
            <FormRow cols={2}>
              <Field label="Kind">
                <Select value={form.kind} onChange={set('kind')} options={KIND_OPTIONS} allowEmpty={false} />
              </Field>
              <Field label="Hosting">
                <Select value={form.hosting} onChange={set('hosting')} options={HOSTING_OPTIONS} allowEmpty={false} />
              </Field>
            </FormRow>
          </div>
        )}
        <Field label="Register of processing">
          <RadioCards
            value={actMode}
            onChange={setActMode}
            cols={3}
            options={[
              { value: 'new', label: 'Create a draft record', hint: 'The owner confirms purpose, basis and retention.' },
              { value: 'existing', label: 'Link to a record', hint: act.matchActivityRef ? `Suggested: ${act.matchActivityRef}` : 'Add the system to an existing record.' },
              { value: 'none', label: 'Not now', hint: 'Only add the system.' },
            ]}
          />
        </Field>
        {actMode === 'new' && (
          <Field label="Name of the draft record">
            <TextInput value={activityName} onChange={setActivityName} />
          </Field>
        )}
        {actMode === 'existing' && (
          <Field label="Register record">
            <Select value={activityId} onChange={setActivityId} options={activities.map((a) => ({ value: a.id, label: `${a.data.ref} ${a.data.name}` }))} placeholder="Choose a record…" />
          </Field>
        )}
        {c.data.falsePositiveRisk !== 'low' && (
          <Callout tone="warning" icon={AlertTriangle}>
            {c.data.falsePositiveNote}
          </Callout>
        )}
        <KeyValue cols={2} items={[{ label: 'Kinds of data', value: (c.data.dataTypes || []).map(idLabel).join(', ') }, { label: 'Locations', value: c.data.locations }]} />
      </div>
    </Modal>
  )
}

function RejectModal({ c, onClose }: { c: any | null; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const reject = useAction('discovery', 'rejectCluster')
  if (!c) return null
  const presets = ['Not personal data (test or dummy values)', 'Business identifiers only', 'Already covered by another system', 'Duplicate of another cluster']
  return (
    <Modal
      open={!!c}
      onClose={onClose}
      icon={X}
      title={`Reject “${c.data.name}”`}
      subtitle="Rejected clusters stay in the scan history with your reason; you can reopen them later."
      footer={
        <>
          <div className="grow" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!reason.trim()} onClick={async () => { await reject({ clusterId: c.id, reason }); toast('Cluster rejected', 'info'); setReason(''); onClose() }}>
            Reject
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="row-wrap" style={{ gap: 6 }}>
          {presets.map((x) => (
            <Button key={x} size="sm" variant={reason === x ? 'primary' : 'secondary'} onClick={() => setReason(x)}>
              {x}
            </Button>
          ))}
        </div>
        <Field label="Reason">
          <TextArea value={reason} onChange={setReason} rows={3} />
        </Field>
      </div>
    </Modal>
  )
}
