// /outbox — the demo mailbox: every email the app "sends" lands here, with clickable links.
import { ArrowLeft, ExternalLink, Inbox, Mail } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApi, useMe } from '../api'
import { markOutboxSeen } from '../shell/chrome'
import { ExternalShell } from '../shell/ExternalShell'
import { Badge, Button, Card, EmptyState, fmtDateTime, humanize, LoadingBlock, Markdown, SearchInput, Select, timeAgo, Toolbar } from '../ui'

const KIND_LABELS: Record<string, string> = {
  hod: 'Head of department',
  process_owner: 'Process owner',
  signer: 'Signing authority',
  vendor: 'Vendor questionnaire',
  contract_signer: 'Contract signature',
  rights_search: 'System owner search',
  'rights.download': 'Secure download',
  'incidents.urgent': 'Urgent deadline',
}

function kindLabel(kind: string) {
  if (!kind) return 'Email'
  if (kind.startsWith('link:')) return `Private link · ${KIND_LABELS[kind.slice(5)] || humanize(kind.slice(5))}`
  return KIND_LABELS[kind] || humanize(kind.replace(/:/g, ' '))
}

export function Outbox() {
  const { data, loading } = useApi<{ items: any[] }>('/api/outbox?limit=500')
  const { me } = useMe()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [org, setOrg] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const items = data?.items || []

  useEffect(() => {
    if (data) markOutboxSeen(items.length)
  }, [data])

  const orgs = useMemo(() => [...new Set(items.map((m) => m.data.orgName).filter(Boolean))], [items])
  const rows = items.filter((m) => (!org || m.data.orgName === org) && (!q || `${m.data.to} ${m.data.subject} ${m.data.body}`.toLowerCase().includes(q.toLowerCase())))
  const cur = rows.find((m) => m.id === sel) || rows[0]
  const back = me?.user ? (me.firmRole ? '/firm' : me.orgs[0] ? `/o/${me.orgs[0].id}` : '/') : '/login'

  return (
    <ExternalShell
      orgName="Demo mailbox"
      mark={
        <span className="sb-logo" style={{ width: 32, height: 32 }}>
          <Mail size={17} />
        </span>
      }
      subtitle="Every email the app sends lands here — nothing leaves your computer"
      right={
        <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(back))}>
          Back to the app
        </Button>
      }
    >
      <Toolbar right={<span className="muted small">{rows.length} emails</span>}>
        <SearchInput value={q} onChange={setQ} placeholder="Search to, subject or text…" />
        <Select value={org} onChange={setOrg} placeholder="All clients" options={orgs} />
      </Toolbar>
      <div className="mailbox mt-16">
        <Card padded={false}>
          {loading && !data ? (
            <LoadingBlock />
          ) : !rows.length ? (
            <EmptyState icon={Inbox} title="No emails yet" text="When the app sends a link or a notice, it shows up here." />
          ) : (
            <div className="mail-list">
              {rows.map((m) => (
                <div key={m.id} className={`mail-item ${cur?.id === m.id ? 'is-active' : ''}`} onClick={() => setSel(m.id)}>
                  <div className="mail-meta">
                    <span className="truncate">To {m.data.to}</span>
                    <span className="nowrap">{timeAgo(m.createdAt)}</span>
                  </div>
                  <div className="mail-subject">{m.data.subject}</div>
                  <div className="row-wrap" style={{ gap: 4 }}>
                    <Badge size="sm" tone={String(m.data.kind || '').startsWith('link:') ? 'primary' : 'neutral'}>
                      {kindLabel(m.data.kind)}
                    </Badge>
                    {m.data.orgName && <span className="tiny muted">{m.data.orgName}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
        {cur ? (
          <Card>
            <div className="mail-view-head">
              <div className="mail-view-subject">{cur.data.subject}</div>
              <div className="row-wrap small muted">
                <Mail size={14} />
                <span>
                  To <strong style={{ color: 'var(--text)' }}>{cur.data.to}</strong>
                </span>
                <span>·</span>
                <span>{fmtDateTime(cur.createdAt)}</span>
                {cur.data.orgName && (
                  <>
                    <span>·</span>
                    <span>{cur.data.orgName}</span>
                  </>
                )}
              </div>
            </div>
            <Markdown text={cur.data.body} />
            {cur.data.link && (
              <div className="row mt-24">
                <Button variant="primary" icon={ExternalLink} to={cur.data.link}>
                  {String(cur.data.link).startsWith('/l/') ? 'Open the private link' : 'Open'}
                </Button>
                <span className="muted small">
                  or copy <Link to={cur.data.link}>{cur.data.link}</Link>
                </span>
              </div>
            )}
          </Card>
        ) : (
          <Card>
            <EmptyState icon={Mail} title="Select an email" />
          </Card>
        )}
      </div>
    </ExternalShell>
  )
}
