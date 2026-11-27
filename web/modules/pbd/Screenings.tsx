// pbd — list of privacy screenings (features, purchases, changes).
import { Lightbulb, Plus, Ticket } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAction, useOrgPath, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { Button, Callout, Card, Grid, Page, Stat, StatusPill, Table, Tabs, timeAgo, toast } from '../../ui'
import { purchaseChecklist } from './rules'
import { OutcomeBadge, PbdTabs, SourceBadge } from './shared'

const STATUS_LABEL: Record<string, string> = { open: 'Waiting for review', approved: 'Approved', needs_update: 'Changes needed', closed: 'Closed' }

export function ScreeningsPage() {
  const { items, loading } = useRecords('pbd.screening')
  const { items: purchases } = useRecords('pbd.procurement')
  const { items: vendors } = useRecords('vendor')
  const { items: assessments } = useRecords('vendors.assessment')
  const { items: hooks } = useRecords('pbd.webhook')
  const simulate = useAction('pbd', 'simulate')
  const nav = useNavigate()
  const p = useOrgPath()
  const [tab, setTab] = useState('all')

  const sorted = useMemo(() => [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [items])
  const since = Date.now() - 90 * 86400000
  const recent = items.filter((s) => new Date(s.createdAt).getTime() >= since).length
  const open = items.filter((s) => s.data.status === 'open')
  const dpia = items.filter((s) => s.data.dpiaRequested).length
  const blocked = purchases.filter((pr) => pr.data.status !== 'po_approved' && !purchaseChecklist(pr, vendors.find((v) => v.id === pr.data.vendorId), assessments).ready).length
  const rows = tab === 'open' ? sorted.filter((s) => s.data.status === 'open') : tab === 'decided' ? sorted.filter((s) => s.data.status !== 'open') : sorted

  const runJira = async () => {
    const r = await simulate({ kind: 'jira' })
    toast(r.duplicate ? `Already screened: ${r.screening.data.ref}` : `Jira ticket ${r.screening.data.externalRef} screened → ${r.screening.data.ref}`, 'success')
    nav(p(`pbd/${r.screening.id}`))
  }

  return (
    <Page
      title="Privacy by design"
      subtitle="Every new feature, purchase and system change gets a five-question privacy check. A “yes” opens the right follow-up by itself — a draft register change, a vendor assessment or a DPIA screening."
      actions={
        <>
          <Button icon={Ticket} onClick={runJira}>
            Simulate a Jira ticket
          </Button>
          <Button variant="primary" icon={Plus} to={p('pbd/new')}>
            New feature screen
          </Button>
        </>
      }
    >
      <PbdTabs active="screenings" />
      <Grid cols={4}>
        <Stat label="Screenings in the last 90 days" value={recent} tone="primary" hint={hooks.length ? `${hooks.length} tools send tickets automatically` : 'No tools connected yet'} />
        <Stat label="Waiting for privacy review" value={open.length} tone={open.length ? 'warning' : 'success'} onClick={() => setTab('open')} />
        <Stat label="DPIA screenings requested" value={dpia} tone={dpia ? 'danger' : undefined} />
        <Stat label="Purchases blocked" value={blocked} tone={blocked ? 'danger' : 'success'} to={p('pbd/procurement')} />
      </Grid>
      {!loading && !items.length && (
        <Callout tone="info" icon={Lightbulb} title="No screenings yet">
          Start one by hand, or connect Jira or GitHub so every new ticket is screened automatically.
        </Callout>
      )}
      <Card padded={false}>
        <div style={{ padding: '4px 16px 0' }}>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'all', label: 'All', count: items.length },
              { key: 'open', label: 'Waiting for review', count: open.length },
              { key: 'decided', label: 'Decided', count: items.length - open.length },
            ]}
          />
        </div>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={(r: Rec<any>) => nav(p(`pbd/${r.id}`))}
          empty="No screenings here."
          columns={[
            { key: 'ref', label: 'Ref', width: 90, render: (r) => <span className="mono">{r.data.ref}</span> },
            {
              key: 'title',
              label: 'Feature or change',
              render: (r) => (
                <div style={{ minWidth: 240 }}>
                  <div className="cell-title">{r.data.title}</div>
                  {r.data.description && <div className="cell-sub truncate" style={{ maxWidth: 420 }}>{r.data.description}</div>}
                </div>
              ),
            },
            {
              key: 'source',
              label: 'From',
              render: (r) => (
                <div className="stack-sm" style={{ gap: 2 }}>
                  <SourceBadge source={r.data.source} kind={r.data.kind} />
                  {r.data.externalRef && <span className="tiny muted mono">{r.data.externalRef}</span>}
                </div>
              ),
            },
            { key: 'outcome', label: 'Outcome', render: (r) => <OutcomeBadge outcome={r.data.outcome} size="sm" /> },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.data.status} label={STATUS_LABEL[r.data.status]} size="sm" /> },
            { key: 'requestedByName', label: 'Raised by', render: (r) => <span className="small">{r.data.requestedByName || '—'}</span> },
            { key: 'createdAt', label: 'When', render: (r) => <span className="small muted nowrap">{timeAgo(r.createdAt)}</span>, sort: (r) => r.createdAt },
          ]}
        />
      </Card>
    </Page>
  )
}
