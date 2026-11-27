// Firm → Work queue: every client's open work items in one list — DSR desk, vendor reassessments, DPIA
// refreshes, TIAs, incidents — filtered by client, module, severity and consultant.
import { ArrowRight, ListChecks } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useApi } from '../../api'
import { Badge, Button, Card, Countdown, EmptyState, Grid, LoadingBlock, Page, SearchInput, Select, Stat, Table, Toolbar } from '../../ui'
import { moduleLabel } from '../assurance/bits'

const SEV_TONE: Record<string, any> = { high: 'danger', medium: 'warning', low: 'info' }

export function QueuePage() {
  const { data, loading } = useApi<any>('/api/firm/queue')
  const [sp, setSp] = useSearchParams()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const org = sp.get('org') || ''
  const mod = sp.get('module') || ''
  const sev = sp.get('severity') || ''
  const who = sp.get('consultant') || ''
  const set = (k: string) => (v: string) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v)
    else n.delete(k)
    setSp(n, { replace: true })
  }
  const items: any[] = data?.items || []
  const modules = useMemo(() => [...new Set(items.map((i) => i.module))].sort((a, b) => moduleLabel(a).localeCompare(moduleLabel(b))), [items])
  const rows = items.filter((i) => (!org || i.orgId === org) && (!mod || i.module === mod) && (!sev || i.severity === sev) && (!who || (who === 'none' ? !i.consultantId : i.consultantId === who)) && (!q || `${i.title} ${i.orgName}`.toLowerCase().includes(q.toLowerCase())))
  const count = (s: string) => rows.filter((i) => i.severity === s).length
  if (loading && !data) return <LoadingBlock text="Collecting work from every client…" height={300} />

  return (
    <Page title="Work queue" subtitle="Everything waiting across all clients, most urgent first. Click a row to jump straight into the client's workspace.">
      <Grid cols={4}>
        <Stat label="Open items" value={rows.length} icon={ListChecks} hint={rows.length !== items.length ? `of ${items.length} in total` : 'across all clients'} />
        <Stat label="High" value={count('high')} tone="danger" onClick={() => set('severity')(sev === 'high' ? '' : 'high')} hint="click to filter" />
        <Stat label="Medium" value={count('medium')} tone="warning" onClick={() => set('severity')(sev === 'medium' ? '' : 'medium')} />
        <Stat label="Low" value={count('low')} tone="info" onClick={() => set('severity')(sev === 'low' ? '' : 'low')} />
      </Grid>
      <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search work…" />}>
        <Select value={org} onChange={set('org')} placeholder="All clients" options={(data?.orgs || []).map((o: any) => ({ value: o.id, label: o.name }))} style={{ width: 200 }} />
        <Select value={mod} onChange={set('module')} placeholder="All modules" options={modules.map((m) => ({ value: m, label: moduleLabel(m) }))} style={{ width: 180 }} />
        <Select value={sev} onChange={set('severity')} placeholder="Any severity" options={[{ value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }]} style={{ width: 150 }} />
        <Select value={who} onChange={set('consultant')} placeholder="Any consultant" options={[...(data?.consultants || []).map((u: any) => ({ value: u.id, label: u.name })), { value: 'none', label: 'Self-serve (no consultant)' }]} style={{ width: 200 }} />
        {(org || mod || sev || who) && (
          <Button size="sm" variant="ghost" onClick={() => setSp(new URLSearchParams(), { replace: true })}>
            Clear filters
          </Button>
        )}
      </Toolbar>
      <Card padded={false}>
        {!rows.length ? (
          <EmptyState icon={ListChecks} title="Nothing in the queue" text="No open work matches these filters." />
        ) : (
          <Table
            rows={rows}
            rowKey={(r: any, i: number) => `${r.orgId}:${r.module}:${i}`}
            onRowClick={(r: any) => navigate(r.href)}
            columns={[
              { key: 'severity', label: 'Severity', width: 110, render: (r: any) => <Badge tone={SEV_TONE[r.severity]} size="sm">{r.severity}</Badge>, sort: (r: any) => ({ high: 0, medium: 1, low: 2 })[r.severity as 'high'] ?? 3 },
              { key: 'title', label: 'What needs doing', render: (r: any) => <span className="strong" style={{ fontWeight: 500 }}>{r.title}</span> },
              { key: 'orgName', label: 'Client', width: 190, render: (r: any) => r.orgName },
              { key: 'module', label: 'Module', width: 150, render: (r: any) => moduleLabel(r.module) },
              { key: 'due', label: 'Due', width: 150, render: (r: any) => (r.due ? <Countdown deadline={r.due} compact /> : <span className="muted">—</span>), sort: (r: any) => r.due || '9999' },
              { key: 'consultantName', label: 'Consultant', width: 140, render: (r: any) => r.consultantName || <span className="muted">Self-serve</span> },
              { key: 'go', label: '', width: 50, sort: false, render: () => <ArrowRight size={15} className="muted" /> },
            ]}
          />
        )}
      </Card>
    </Page>
  )
}
