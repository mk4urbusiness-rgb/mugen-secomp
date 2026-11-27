// Cookie scan and inventory: scan the website, classify cookies from the cookie library, AI for unknown ones,
// and generate the cookie notice from the inventory.
import { AlertTriangle, FileText, Globe, Info, Radar, ShieldAlert, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useOrg, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { AiCard, Badge, Button, Callout, Card, fmtDateTime, Grid, Markdown, Modal, Page, SearchInput, Select, Stat, StatusPill, Table, Tabs, Tag, TextInput, timeAgo, toast, Toolbar } from '../../ui'
import { CATEGORY_LABEL, CATEGORY_TONE, ConsentTabs } from './shared'

const CATS = ['necessary', 'functional', 'analytics', 'marketing']
const CAT_OPTIONS = CATS.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))

export function CookiesPage() {
  const { org } = useOrg()
  const { items: cookies, loading } = useRecords('consent.cookie')
  const { items: scans } = useRecords('consent.scan')
  const { items: banners } = useRecords('consent.banner')
  const { items: docs } = useRecords('document', { kind: 'cookie_notice' })
  const scan = useAction('consent', 'scan')
  const classify = useAction('consent', 'classifyCookies')
  const acceptCookie = useAction('consent', 'acceptCookie')
  const dismissCookie = useAction('consent', 'dismissCookie')
  const setCategory = useAction('consent', 'setCookieCategory')
  const generate = useAction('consent', 'generateCookieNotice')
  const publish = useAction('consent', 'publishCookieNotice')
  const [url, setUrl] = useState<string>('')
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [classifying, setClassifying] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(false)

  const site = url || org?.data?.website || ''
  const last = scans[0]
  const mode = banners[0]?.data?.mode || 'listen'
  const unknown = cookies.filter((c) => c.data.category === 'unknown')
  const proposals = unknown.filter((c) => c.data.status === 'proposed' && c.data.aiProposal)
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: cookies.length, necessary: 0, functional: 0, analytics: 0, marketing: 0, unknown: 0 }
    for (const c of cookies) m[c.data.category] = (m[c.data.category] || 0) + 1
    return m
  }, [cookies])
  const rows = cookies
    .filter((c) => filter === 'all' || c.data.category === filter)
    .filter((c) => !q || `${c.data.name} ${c.data.provider} ${c.data.domain} ${c.data.purpose}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => CATS.concat('unknown').indexOf(a.data.category) - CATS.concat('unknown').indexOf(b.data.category) || String(a.data.name).localeCompare(String(b.data.name)))
  const notice = docs[0]

  const runScan = async () => {
    const r = await scan({ url: site })
    toast(r.added?.length ? `Scan finished — ${r.added.length} new cookie${r.added.length === 1 ? '' : 's'} found: ${r.added.join(', ')}` : 'Scan finished — no new cookies since the last scan', r.added?.length ? 'warning' : 'success')
  }
  const runClassify = async () => {
    setClassifying(true)
    try {
      const r = await classify()
      toast(r.proposed ? `AI suggested a category for ${r.proposed} cookie${r.proposed === 1 ? '' : 's'}` : r.message, 'ai')
    } finally {
      setClassifying(false)
    }
  }

  return (
    <Page
      title="Cookie scan and inventory"
      subtitle="Secomp scans the website, lists every cookie and script, and sorts them into categories using the cookie library. Anything it doesn't recognise needs a category before the banner can control it."
      actions={
        <>
          <Button
            icon={FileText}
            onClick={async () => {
              await generate()
              setNoticeOpen(true)
              toast('Cookie notice drafted from the inventory', 'success')
            }}
          >
            {notice ? 'Update cookie notice' : 'Generate cookie notice'}
          </Button>
          <Button variant="primary" icon={Radar} onClick={runScan}>
            Scan website
          </Button>
        </>
      }
    >
      <ConsentTabs active="cookies" />

      <Card>
        <Toolbar
          right={
            last ? (
              <span className="small muted">
                Last scan {timeAgo(last.data.scannedAt)} by {last.data.by} · {last.data.pages?.length || 0} pages · {last.data.cookies} cookies
              </span>
            ) : (
              <span className="small muted">Not scanned yet</span>
            )
          }
        >
          <div style={{ minWidth: 320, flex: 1, maxWidth: 460 }}>
            <TextInput value={site} onChange={setUrl} prefix={<Globe size={14} />} placeholder="https://www.example.com" />
          </div>
          <Button icon={Radar} onClick={runScan}>
            Scan
          </Button>
        </Toolbar>
        {last?.data?.newCookies?.length > 0 && (
          <div className="small mt-8">
            New in the last scan: {last.data.newCookies.map((n: string) => <Tag key={n} tone="warning">{n}</Tag>)}
          </div>
        )}
      </Card>

      <Grid cols={5}>
        {CATS.map((c) => (
          <Stat key={c} label={CATEGORY_LABEL[c]} value={counts[c] || 0} onClick={() => setFilter(c)} hint={c === 'necessary' ? 'Always on' : 'Needs consent'} />
        ))}
        <Stat label="Unknown" value={counts.unknown || 0} tone={counts.unknown ? 'warning' : 'success'} onClick={() => setFilter('unknown')} hint={counts.unknown ? 'Blocked in strict mode' : 'All sorted'} />
      </Grid>

      {unknown.length > 0 && !proposals.length && (
        <Callout
          tone="warning"
          title={`${unknown.length} cookie${unknown.length === 1 ? ' is' : 's are'} not in the cookie library`}
          action={
            <Button variant="ai" size="sm" icon={Sparkles} onClick={runClassify} loading={classifying}>
              Classify with AI
            </Button>
          }
        >
          {unknown.map((c) => c.data.name).join(', ')} — give {unknown.length === 1 ? 'it' : 'them'} a category. In strict mode, anything without one is blocked.
        </Callout>
      )}
      {classifying && !proposals.length && <AiCard title="Looking at names, domains and lifetimes…" loading />}
      {proposals.map((c) => (
        <CookieProposal key={c.id} rec={c} onAccept={(category) => acceptCookie({ id: c.id, category })} onDismiss={() => dismissCookie({ id: c.id })} />
      ))}

      <Card title="Cookie inventory" subtitle={`${cookies.length} cookies on ${org?.data?.website || 'the website'}`} padded={false}>
        <div style={{ padding: '12px 16px 0' }}>
          <Toolbar right={<SearchInput value={q} onChange={setQ} placeholder="Search cookies…" />}>
            <Tabs
              variant="pills"
              value={filter}
              onChange={setFilter}
              tabs={[{ key: 'all', label: 'All', count: counts.all }, ...CATS.map((c) => ({ key: c, label: CATEGORY_LABEL[c], count: counts[c] || 0 })), { key: 'unknown', label: 'Unknown', count: counts.unknown || 0 }]}
            />
          </Toolbar>
        </div>
        <Table
          loading={loading}
          rows={rows}
          empty={cookies.length ? 'No cookies match.' : 'No cookies yet — press “Scan website”.'}
          columns={[
            { key: 'name', label: 'Cookie', render: (r) => <span className="stack-sm" style={{ gap: 0 }}><span className="mono strong">{r.data.name}</span><span className="tiny muted">{r.data.domain}{r.data.thirdParty ? ' · third party' : ''}</span></span> },
            { key: 'provider', label: 'Set by', width: 170 },
            {
              key: 'category',
              label: 'Category',
              width: 170,
              render: (r) =>
                r.data.category === 'unknown' ? (
                  <Select value="" placeholder="Choose…" options={CAT_OPTIONS} onChange={async (v) => { await setCategory({ id: r.id, category: v }); toast(`${r.data.name} marked as ${CATEGORY_LABEL[v].toLowerCase()}`, 'success') }} />
                ) : (
                  <Badge tone={CATEGORY_TONE[r.data.category]}>{CATEGORY_LABEL[r.data.category]}</Badge>
                ),
            },
            { key: 'purpose', label: 'What it does', render: (r) => <span className="small">{r.data.purpose || <span className="muted">Unknown</span>}</span> },
            { key: 'duration', label: 'Lasts', width: 90 },
            { key: 'classifiedBy', label: 'Sorted by', width: 110, render: (r) => (r.data.classifiedBy === 'catalog' ? <Tag>Cookie library</Tag> : r.data.classifiedBy === 'ai' ? <Tag tone="ai" icon={Sparkles}>AI, approved</Tag> : r.data.classifiedBy === 'human' ? <Tag tone="info">{r.data.classifiedByName || 'Person'}</Tag> : <StatusPill status="open" label="Not yet" />) },
            { key: 'lastSeen', label: 'Last seen', width: 110, render: (r) => <span className="small muted" title={fmtDateTime(r.data.lastSeen)}>{timeAgo(r.data.lastSeen)}</span> },
          ]}
        />
      </Card>

      {last && (
        <div className="stack">
          <Card title="Scripts found on the last scan" subtitle={`${last.data.scripts?.length || 0} scripts · ${last.data.iframes?.length || 0} embedded frames`} padded={false}>
            <Table
              dense
              rows={(last.data.scripts || []).map((s: any, i: number) => ({ id: String(i), ...s }))}
              columns={[
                { key: 'provider', label: 'Script', render: (r: any) => <span className="stack-sm" style={{ gap: 0 }}><strong className="small">{r.provider}{r.isNew && <Badge size="sm" tone="warning"> new</Badge>}</strong><span className="tiny muted mono truncate" style={{ maxWidth: 560, display: 'inline-block' }}>{r.src}</span></span> },
                { key: 'category', label: 'Category', width: 120, render: (r: any) => (r.category ? <Badge tone={CATEGORY_TONE[r.category]}>{CATEGORY_LABEL[r.category]}</Badge> : <Badge tone="warning">Not tagged</Badge>) },
                {
                  key: 'before',
                  label: 'Before consent',
                  width: 130,
                  render: (r: any) => (r.category === 'necessary' ? <span className="small muted">Allowed</span> : mode === 'strict' && r.category ? <StatusPill status="pass" label="Held back" /> : <StatusPill status="fail" label={r.category ? 'Loads anyway' : 'Blocked in strict'} />),
                },
              ]}
            />
          </Card>
          <Card title="What the scan found" subtitle={`${last.data.url} · ${fmtDateTime(last.data.scannedAt)}`}>
            <div className="stack-sm">
              {(last.data.findings || []).map((f: any, i: number) => (
                <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 10, padding: '6px 0' }}>
                  {f.severity === 'high' ? <ShieldAlert size={17} style={{ color: 'var(--danger)', flex: '0 0 auto' }} /> : f.severity === 'medium' ? <AlertTriangle size={17} style={{ color: 'var(--warning)', flex: '0 0 auto' }} /> : <Info size={17} style={{ color: 'var(--info)', flex: '0 0 auto' }} />}
                  <span className="small">{f.text}</span>
                </div>
              ))}
              <div className="tiny muted mt-8">Pages scanned: {(last.data.pages || []).join(' · ')}</div>
            </div>
          </Card>
        </div>
      )}

      {noticeOpen && notice && <NoticeModal rec={notice} onClose={() => setNoticeOpen(false)} onPublish={async () => { await publish({ id: notice.id }); toast(`Cookie notice v${notice.data.version} published`, 'success'); setNoticeOpen(false) }} />}
      {notice && !noticeOpen && (
        <Callout
          tone={notice.data.status === 'published' ? 'success' : 'info'}
          title={`Cookie notice v${notice.data.version} — ${notice.data.status === 'published' ? 'published' : 'draft'}`}
          action={
            <Button size="sm" icon={FileText} onClick={() => setNoticeOpen(true)}>
              Open
            </Button>
          }
        >
          Built from this inventory. Re-generate it after each scan so the notice always matches what the site sets.
        </Callout>
      )}
    </Page>
  )
}

function CookieProposal({ rec, onAccept, onDismiss }: { rec: Rec<any>; onAccept: (category?: string) => Promise<any>; onDismiss: () => Promise<any> }) {
  const p = rec.data.aiProposal
  const [cat, setCat] = useState<string>(p.category)
  return (
    <AiCard
      title={`${rec.data.name} → ${CATEGORY_LABEL[cat]}`}
      confidence={p.confidence}
      reason={p.reason}
      acceptLabel={cat === p.category ? 'Accept' : `Save as ${CATEGORY_LABEL[cat].toLowerCase()}`}
      onAccept={async () => {
        await onAccept(cat)
        toast(`${rec.data.name} is now ${CATEGORY_LABEL[cat].toLowerCase()}`, 'success')
      }}
      onDismiss={onDismiss}
      footer={
        <div style={{ width: 190 }}>
          <Select value={cat} onChange={setCat} options={CAT_OPTIONS} allowEmpty={false} />
        </div>
      }
    >
      <div className="small">
        <strong>{p.provider}</strong> · set on <span className="mono">{rec.data.domain}</span> · lasts {rec.data.duration}
        <div className="muted">{p.purpose}</div>
      </div>
    </AiCard>
  )
}

function NoticeModal({ rec, onClose, onPublish }: { rec: Rec<any>; onClose: () => void; onPublish: () => Promise<any> }) {
  const published = rec.data.status === 'published'
  return (
    <Modal
      open
      onClose={onClose}
      width={760}
      icon={FileText}
      title={`Cookie notice — version ${rec.data.version}`}
      subtitle={published ? `Published ${fmtDateTime(rec.data.publishedAt)}` : 'Draft generated from the cookie inventory'}
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          {!published && (
            <Button variant="primary" onClick={onPublish}>
              Publish notice
            </Button>
          )}
        </>
      }
    >
      <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
        <Markdown text={rec.data.bodyMd} />
      </div>
    </Modal>
  )
}
