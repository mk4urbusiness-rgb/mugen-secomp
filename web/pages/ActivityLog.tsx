// Settings › Activity log: every change to this client's records (automatic audit trail).
import { Download, History } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApi, useOrg } from '../api'
import { Badge, Button, Card, fmtDateTime, humanize, Page, PersonChip, SearchInput, Select, Table, timeAgo, Toolbar } from '../ui'

const ACTION_TONE: Record<string, string> = { create: 'success', update: 'info', remove: 'danger', sign: 'ai', import: 'primary', approve: 'success', submit: 'ai' }

export function ActivityLog() {
  const { orgId } = useOrg()
  const { data, loading } = useApi<{ items: any[] }>(`/api/activity?orgId=${orgId}&limit=1000`)
  const [q, setQ] = useState('')
  const [actor, setActor] = useState('')
  const [type, setType] = useState('')
  const [action, setAction] = useState('')
  const items = data?.items || []
  const actors = useMemo(() => [...new Set(items.map((a) => a.data.actor).filter(Boolean))].sort(), [items])
  const types = useMemo(() => [...new Set(items.map((a) => a.data.recType).filter(Boolean))].sort(), [items])
  const actions = useMemo(() => [...new Set(items.map((a) => a.data.action).filter(Boolean))].sort(), [items])
  const rows = items.filter((a) => (!actor || a.data.actor === actor) && (!type || a.data.recType === type) && (!action || a.data.action === action) && (!q || String(a.data.summary).toLowerCase().includes(q.toLowerCase())))

  const exportCsv = () => {
    const lines = [['when', 'who', 'action', 'record type', 'record id', 'what'].join(',')]
    for (const a of rows) lines.push([a.createdAt, a.data.actor, a.data.action, a.data.recType, a.data.recId, `"${String(a.data.summary || '').replace(/"/g, '""')}"`].join(','))
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const el = document.createElement('a')
    el.href = url
    el.download = `activity-log-${orgId}.csv`
    el.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Page
      title="Activity log"
      subtitle="Who changed what, and when. Written automatically for every change — nobody can edit it."
      actions={
        <Button icon={Download} onClick={exportCsv}>
          Export CSV
        </Button>
      }
    >
      <Toolbar right={<span className="muted small">{rows.length} entries</span>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search the log…" />
        <Select value={actor} onChange={setActor} placeholder="Anyone" options={actors} />
        <Select value={type} onChange={setType} placeholder="All record types" options={types.map((t) => ({ value: t, label: humanize(t) }))} />
        <Select value={action} onChange={setAction} placeholder="All actions" options={actions.map((t) => ({ value: t, label: humanize(t) }))} />
      </Toolbar>
      <Card padded={false} title="History" icon={History}>
        <Table
          loading={loading}
          rows={rows}
          empty="Nothing logged yet."
          columns={[
            { key: 'createdAt', label: 'When', width: 150, render: (a) => <span title={fmtDateTime(a.createdAt)} className="nowrap">{timeAgo(a.createdAt)}</span> },
            { key: 'actor', label: 'Who', width: 200, render: (a) => <PersonChip name={a.data.actor || 'System'} size={24} /> },
            { key: 'action', label: 'Action', width: 100, render: (a) => <Badge tone={ACTION_TONE[a.data.action] || 'neutral'} size="sm">{humanize(a.data.action)}</Badge> },
            { key: 'summary', label: 'What happened', render: (a) => <span>{a.data.summary}</span> },
            { key: 'recType', label: 'Record', width: 140, render: (a) => <span className="muted small">{humanize(a.data.recType)}</span> },
          ]}
        />
      </Card>
    </Page>
  )
}
