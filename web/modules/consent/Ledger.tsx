// Consent ledger explorer: hash-chained entries, integrity check (with a tamper demo), search, withdrawals, receipts.
import { Download, Hammer, Link2, RotateCcw, ShieldCheck, ShieldX, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAction, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { Badge, Button, Callout, Card, ConfirmButton, Divider, Drawer, fmtDateTime, Grid, KeyValue, Page, SearchInput, Select, Stat, Table, Tag, timeAgo, toast, Toolbar } from '../../ui'
import { ACTION_LABEL, ACTION_TONE, CHANNEL_LABEL, ChoiceChips, Code, ConsentTabs, latestBySubject, shortHash, usePurposeLabels } from './shared'

function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function LedgerPage() {
  const { items, loading } = useRecords('consent.ledger')
  const { items: checks } = useRecords('consent.check')
  const labels = usePurposeLabels()
  const verify = useAction('consent', 'verify')
  const tamper = useAction('consent', 'tamper')
  const untamper = useAction('consent', 'untamper')
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [channel, setChannel] = useState('')
  const [action, setAction] = useState('')
  const [open, setOpen] = useState<Rec<any> | null>(null)

  const asc = useMemo(() => [...items].sort((a, b) => a.data.seq - b.data.seq), [items])
  const desc = useMemo(() => [...asc].reverse(), [asc])
  const check = [...checks].sort((a, b) => String(b.data.at).localeCompare(String(a.data.at)))[0]
  const tampered = items.find((i) => i.data._tampered)
  const staleCheck = check && (check.data.total !== items.length || (tampered && check.data.ok))
  const rows = desc.filter((e) => {
    const d = e.data
    if (channel && d.channel !== channel) return false
    if (action && d.action !== action) return false
    if (!q) return true
    const s = q.toLowerCase()
    return `${d.subjectRef} ${d.receiptId} ${d.hash} ${d.visitorId || ''} ${d.source || ''} #${d.seq}`.toLowerCase().includes(s)
  })
  const web = latestBySubject(items.filter((e) => e.data.channel === 'web'))
  const optIn = web.length ? Math.round((100 * web.filter((e) => e.data.purposes?.analytics).length) / web.length) : 0
  const since = Date.now() - 30 * 86400000
  const withdrawals = items.filter((e) => e.data.action === 'withdraw' && Date.parse(e.data.at) >= since).length
  const gpcCount = items.filter((e) => e.data.gpc).length
  const brokenSeq = check && !check.data.ok ? check.data.brokenAt : null

  return (
    <Page
      title="Consent ledger"
      subtitle="Every yes, no and withdrawal, in order. Each entry carries the hash of the one before it, so changing any past entry breaks the chain — and the check shows exactly where."
      actions={
        <Button icon={Download} onClick={() => download('consent-ledger.json', JSON.stringify(asc.map((e) => e.data), null, 2))}>
          Export
        </Button>
      }
    >
      <ConsentTabs active="ledger" />

      <Card
        tone={!check ? undefined : check.data.ok && !staleCheck ? 'success' : !check.data.ok ? 'danger' : undefined}
        icon={check && !check.data.ok ? ShieldX : ShieldCheck}
        title={!check ? 'Not verified yet' : !check.data.ok ? `Chain broken at entry #${check.data.brokenAt}` : `Chain intact — ${check.data.total} of ${check.data.total} entries check out`}
        subtitle={check ? `Last checked ${timeAgo(check.data.at)} by ${check.data.by}${staleCheck ? ' · the ledger changed since — check again' : ''}` : 'Press “Verify integrity” to recompute every hash.'}
        actions={
          <>
            {tampered ? (
              <Button
                icon={Undo2}
                onClick={async () => {
                  const r = await untamper()
                  toast(`Entry #${r.restored.join(', #')} restored. Verify again to see the chain heal.`, 'info')
                }}
              >
                Undo the tampering
              </Button>
            ) : (
              <ConfirmButton
                variant="ghost"
                icon={Hammer}
                title="Tamper with one entry?"
                confirm="This changes one past entry directly in the database — the way an attacker or a careless admin might — without updating its hash. Then press Verify integrity to see the chain catch it. You can undo it afterwards."
                confirmLabel="Tamper with an entry"
                onConfirm={async () => {
                  const r = await tamper()
                  toast(`Entry #${r.seq} changed: ${r.field} ${r.from} → ${r.to}. Now press “Verify integrity”.`, 'warning')
                }}
              >
                Tamper one entry (demo)
              </ConfirmButton>
            )}
            <Button
              variant="primary"
              icon={ShieldCheck}
              onClick={async () => {
                const r = await verify()
                toast(r.ok ? r.reason : `Broken at entry #${r.brokenAt}`, r.ok ? 'success' : 'danger')
              }}
            >
              Verify integrity
            </Button>
          </>
        }
      >
        <div className="stack">
          {check && !check.data.ok && <Callout tone="danger" title="What happened">{check.data.reason}</Callout>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} aria-label="Hash chain">
            {asc.map((e) => {
              const bad = brokenSeq !== null && e.data.seq >= brokenSeq
              const first = brokenSeq !== null && e.data.seq === brokenSeq
              const unchecked = !!check && check.data.ok && e.data.seq > (check.data.total || 0)
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setOpen(e)}
                  title={`#${e.data.seq} · ${ACTION_LABEL[e.data.action] || e.data.action} · ${e.data.subjectRef}\nhash ${shortHash(e.data.hash, 16)}`}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 6,
                    border: first ? '2px solid var(--danger)' : '1px solid var(--border)',
                    background: !check || unchecked ? 'var(--surface-3)' : first ? 'var(--danger)' : bad ? 'var(--danger-bg)' : 'var(--success-bg)',
                    color: first ? '#fff' : 'var(--text-2)',
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {e.data.seq}
                </button>
              )
            })}
          </div>
          <div className="tiny muted">
            {check?.data?.headHash ? (
              <>
                Head of the chain: <span className="mono">{check.data.headHash}</span>
              </>
            ) : (
              'Each square is one entry. Click one to see its receipt and how it links to the previous entry.'
            )}
          </div>
        </div>
      </Card>

      <Grid cols={4}>
        <Stat label="Entries" value={items.length} hint="Append-only" />
        <Stat label="Website analytics opt-in" value={optIn} unit="%" hint={`${web.length} website visitors`} />
        <Stat label="Withdrawals (30 days)" value={withdrawals} good="down" />
        <Stat label="Global Privacy Control signals" value={gpcCount} hint="Marketing kept off" />
      </Grid>

      <Card title="Entries" padded={false}>
        <div style={{ padding: '12px 16px 0' }}>
          <Toolbar
            right={
              <span className="small muted">
                {rows.length} of {items.length}
              </span>
            }
          >
            <SearchInput value={q} onChange={setQ} placeholder="Subject, receipt, hash or #number…" style={{ minWidth: 280 }} />
            <div style={{ width: 170 }}>
              <Select value={channel} onChange={setChannel} placeholder="Every channel" options={Object.entries(CHANNEL_LABEL).map(([value, label]) => ({ value, label }))} />
            </div>
            <div style={{ width: 170 }}>
              <Select value={action} onChange={setAction} placeholder="Every action" options={Object.entries(ACTION_LABEL).map(([value, label]) => ({ value, label }))} />
            </div>
          </Toolbar>
        </div>
        <Table
          loading={loading}
          rows={rows}
          onRowClick={setOpen}
          empty="No entries match."
          columns={[
            { key: 'seq', label: '#', width: 52, render: (r) => <span className="mono">{r.data.seq}</span> },
            { key: 'at', label: 'When', width: 120, render: (r) => <span className="small" title={fmtDateTime(r.data.at)}>{timeAgo(r.data.at)}</span> },
            { key: 'subjectRef', label: 'Who', render: (r) => <span className="stack-sm" style={{ gap: 0 }}><span className="mono small">{r.data.subjectRef}</span><span className="tiny muted">{r.data.source}</span></span> },
            { key: 'channel', label: 'Channel', width: 120, render: (r) => <Tag>{CHANNEL_LABEL[r.data.channel] || r.data.channel}</Tag> },
            { key: 'action', label: 'Action', width: 130, render: (r) => <Badge tone={ACTION_TONE[r.data.action]}>{ACTION_LABEL[r.data.action] || r.data.action}</Badge> },
            { key: 'purposes', label: 'Choices', sort: false, render: (r) => <ChoiceChips purposes={r.data.purposes} labels={labels} /> },
            { key: 'gpc', label: 'GPC', width: 56, render: (r) => (r.data.gpc ? <Badge tone="success" size="sm">GPC</Badge> : <span className="muted">—</span>) },
            { key: 'hash', label: 'Hash', width: 110, render: (r) => <span className="mono tiny">{shortHash(r.data.hash)}</span> },
          ]}
        />
      </Card>

      {open && <EntryDrawer rec={items.find((i) => i.id === open.id) || open} prev={asc.find((e) => e.data.seq === open.data.seq - 1) || null} labels={labels} onClose={() => setOpen(null)} />}
    </Page>
  )
}

function EntryDrawer({ rec, prev, labels, onClose }: { rec: Rec<any>; prev: Rec<any> | null; labels: Record<string, string>; onClose: () => void }) {
  const d = rec.data
  const receiptFn = useAction('consent', 'receipt')
  const withdraw = useAction('consent', 'withdraw')
  const { items: all } = useRecords('consent.ledger', { subjectRef: d.subjectRef })
  const [receipt, setReceipt] = useState<any>(null)
  const latest = [...all].sort((a, b) => b.data.seq - a.data.seq)[0]
  const isLatest = !latest || latest.id === rec.id
  const canWithdraw = isLatest && Object.entries(d.purposes || {}).some(([k, v]) => v && k !== 'necessary' && k !== 'cycle_tracking')
  return (
    <Drawer
      open
      onClose={onClose}
      width={640}
      title={`Entry #${d.seq} · ${ACTION_LABEL[d.action] || d.action}`}
      subtitle={`${fmtDateTime(d.at)} · ${CHANNEL_LABEL[d.channel] || d.channel}`}
      footer={
        <div className="row-between" style={{ width: '100%' }}>
          <Button
            icon={Download}
            onClick={async () => {
              const r = receipt || (await receiptFn({ id: rec.id }))
              setReceipt(r)
              download(`${d.receiptId}.json`, JSON.stringify(r, null, 2))
            }}
          >
            Download receipt
          </Button>
          {canWithdraw && (
            <ConfirmButton
              variant="secondary"
              icon={RotateCcw}
              title="Record a withdrawal?"
              confirm={`Use this when the person asks you (by email, phone or at a branch) to withdraw. Everything optional they agreed to is switched off, a new entry is added to the chain, and the connected systems are told by webhook.`}
              confirmLabel="Record withdrawal"
              onConfirm={async () => {
                const r = await withdraw({ subjectRef: d.subjectRef, note: 'Requested through support' })
                toast(`Withdrawal recorded as entry #${r.entry.data.seq} — ${r.webhooks} connected system${r.webhooks === 1 ? '' : 's'} told by webhook`, 'success')
                onClose()
              }}
            >
              Record a withdrawal
            </ConfirmButton>
          )}
        </div>
      }
    >
      <div className="stack">
        {d._tampered && (
          <Callout tone="danger" title="This entry was tampered with (demo)">
            {d._tampered.field} was changed directly in the database {timeAgo(d._tampered.at)}. Its stored hash still describes the original content, so verification fails here.
          </Callout>
        )}
        <KeyValue
          items={[
            { label: 'Who', value: <span className="mono">{d.subjectRef}</span> },
            { label: 'Receipt', value: <span className="mono">{d.receiptId}</span> },
            { label: 'Source', value: d.source },
            { label: 'Country', value: d.country },
            { label: 'Privacy notice shown', value: d.noticeVersion },
            { label: 'Banner', value: d.bannerVersion ? `v${d.bannerVersion}${d.bannerMode ? ` · ${d.bannerMode} mode` : ''}` : null },
            { label: 'Global Privacy Control', value: d.gpc ? 'Signal received — marketing kept off' : 'No signal' },
            { label: 'Browser (hashed)', value: d.userAgentHash ? <span className="mono">{d.userAgentHash}</span> : null },
            d.artefactId ? { label: 'Consent Manager artefact', value: <span className="mono">{d.artefactId}</span> } : null,
            d.validUntil ? { label: 'Valid until', value: fmtDateTime(d.validUntil) } : null,
          ]}
        />
        <div>
          <div className="small strong mb-8">Choices</div>
          <ChoiceChips purposes={d.purposes} labels={labels} hideNecessary={false} />
        </div>
        <Divider label="How it links into the chain" />
        <div className="stack-sm small">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <Link2 size={15} style={{ marginTop: 2, flex: '0 0 auto' }} />
            <span>
              Previous entry {prev ? `#${prev.data.seq}` : '(none — this is the first)'} has hash <span className="mono">{d.prevHash}</span>
            </span>
          </div>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <ShieldCheck size={15} style={{ marginTop: 2, flex: '0 0 auto' }} />
            <span>
              This entry's hash = SHA-256(previous hash + this entry) = <span className="mono">{d.hash}</span>
            </span>
          </div>
        </div>
        {all.length > 1 && (
          <>
            <Divider label={`History of ${d.subjectRef}`} />
            <div className="stack-sm">
              {[...all]
                .sort((a, b) => a.data.seq - b.data.seq)
                .map((e) => (
                  <div key={e.id} className="row-between small">
                    <span>
                      #{e.data.seq} · {fmtDateTime(e.data.at)} · <Badge tone={ACTION_TONE[e.data.action]} size="sm">{ACTION_LABEL[e.data.action]}</Badge>
                    </span>
                    <ChoiceChips purposes={e.data.purposes} labels={labels} />
                  </div>
                ))}
            </div>
          </>
        )}
        <Divider label="Receipt the person can keep" />
        {receipt ? (
          <Code maxHeight={260}>{JSON.stringify(receipt, null, 2)}</Code>
        ) : (
          <Button size="sm" onClick={async () => setReceipt(await receiptFn({ id: rec.id }))}>
            Show receipt
          </Button>
        )}
      </div>
    </Drawer>
  )
}
