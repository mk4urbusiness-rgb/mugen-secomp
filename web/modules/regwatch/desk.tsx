// Firm → Law updates: the regulatory-watch desk. Sources are checked, AI triages each detected change and
// proposes law-library edits, the content editor accepts / edits / rejects each one, then publishes a release.
import { ArrowRight, Check, ExternalLink, Globe2, Inbox, Pencil, RefreshCw, Rocket, Scale, Sparkles, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, useApi } from '../../api'
import { AiCard, Badge, Button, Callout, Card, EmptyState, Field, Grid, LoadingBlock, Markdown, Modal, Page, Section, Stat, StatusPill, Table, Tabs, Tag, TextArea, TextInput, timeAgo, toast, fmtDate } from '../../ui'

const ITEM_STATUS: Record<string, { label: string; tone: any }> = {
  new: { label: 'New', tone: 'info' },
  triaged: { label: 'Waiting for review', tone: 'warning' },
  in_review: { label: 'In review', tone: 'warning' },
  approved: { label: 'Approved — ready to release', tone: 'success' },
  released: { label: 'Released', tone: 'primary' },
  rejected: { label: 'Rejected', tone: 'neutral' },
  ignored: { label: 'Not relevant', tone: 'neutral' },
}
const CHANGE_STATUS: Record<string, { label: string; tone: any }> = {
  proposed: { label: 'Proposed', tone: 'ai' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'neutral' },
}
const OP_LABEL: Record<string, string> = {
  update_requirement: 'Requirement text',
  add_deadline: 'New deadline',
  update_deadline: 'Deadline',
  update_country: 'Country rule',
  update_notice_section: 'Notice guidance',
  update_rule: 'Breach rule',
  update_source: 'Source',
}
const RELEVANCE_TONE: Record<string, any> = { high: 'danger', medium: 'warning', low: 'neutral' }
const AREA_LABEL: Record<string, string> = { consent: 'Consent', notices: 'Notices', flows: 'Transfers', dpia: 'DPIA', retention: 'Retention', incidents: 'Incidents', governance: 'Governance' }

function useDesk() {
  const { data, loading, reload } = useApi<any>('/api/firm/regwatch')
  return { desk: data, loading, reload }
}
const post = (action: string, body: any) => api.post(`/api/firm/regwatch/${action}`, body)

export function LawDesk() {
  const { desk, loading } = useDesk()
  const navigate = useNavigate()
  const [tab, setTab] = useState('inbox')
  const [filter, setFilter] = useState('open')
  const [publishOpen, setPublishOpen] = useState(false)
  if (loading && !desk) return <LoadingBlock text="Opening the law-update desk…" height={300} />
  if (!desk) return <Page title="Law updates" />
  const items: any[] = desk.items || []
  const counts = {
    new: items.filter((i) => i.data.status === 'new').length,
    review: items.filter((i) => ['triaged', 'in_review'].includes(i.data.status)).length,
    ready: desk.readyToRelease,
  }
  const shown = items.filter((i) => (filter === 'open' ? !['released', 'rejected', 'ignored'].includes(i.data.status) : filter === 'done' ? ['released', 'rejected', 'ignored'].includes(i.data.status) : true))

  const check = async () => {
    const r = await post('check', {})
    toast(r.found.length ? `Checked ${r.checked} sources — found: ${r.found[0]}` : `Checked ${r.checked} sources — no new changes`, r.found.length ? 'info' : 'success')
  }

  return (
    <Page
      title="Law updates"
      subtitle={`We watch ${desk.sources.length} official sources. AI summarises each change and proposes edits to the law library; ${desk.editorName}, the content editor, approves every edit before it reaches a client.`}
      actions={
        <>
          <Button icon={RefreshCw} onClick={check}>
            Check sources now
          </Button>
          <Button variant="primary" icon={Rocket} disabled={!desk.readyToRelease} onClick={() => setPublishOpen(true)} title={desk.readyToRelease ? '' : 'Approve at least one change first'}>
            Publish release {desk.nextVersion}
          </Button>
        </>
      }
    >
      <Grid cols={4}>
        <Stat label="New changes" value={counts.new} icon={Inbox} tone={counts.new ? 'info' : undefined} hint="not triaged yet" />
        <Stat label="Waiting for review" value={counts.review} icon={Scale} tone={counts.review ? 'warning' : undefined} hint={`by ${desk.editorName}`} />
        <Stat label="Ready to release" value={counts.ready} icon={Rocket} tone={counts.ready ? 'success' : undefined} hint={counts.ready ? `goes out as ${desk.nextVersion}` : 'nothing approved yet'} />
        <Stat label="Law library" value={desk.latestVersion} icon={Globe2} hint={`${desk.releases.length} release${desk.releases.length === 1 ? '' : 's'} since ${desk.baseVersion}`} />
      </Grid>
      {!desk.canApprove && (
        <Callout tone="info" title="You can triage, the content editor approves">
          Only {desk.editorName} (the firm admin) can accept changes and publish releases. Nothing reaches clients unreviewed.
        </Callout>
      )}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'inbox', label: 'Inbox', count: counts.new + counts.review + counts.ready },
          { key: 'releases', label: 'Releases', count: desk.releases.length },
          { key: 'sources', label: 'Sources', count: desk.sources.length },
          { key: 'clients', label: 'Clients', count: desk.orgs.length },
        ]}
      />
      {tab === 'inbox' && (
        <>
          <Tabs
            variant="pills"
            value={filter}
            onChange={setFilter}
            tabs={[
              { key: 'open', label: 'To do' },
              { key: 'done', label: 'Done' },
              { key: 'all', label: 'All' },
            ]}
          />
          {!shown.length ? (
            <Card>
              <EmptyState icon={Inbox} title="Inbox zero" text="No changes waiting. Check the sources to look for new ones." />
            </Card>
          ) : (
            <div className="stack">
              {shown.map((i) => (
                <Card key={i.id} to={`/firm/regwatch/${i.id}`}>
                  <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6, marginBottom: 4 }}>
                        <StatusPill status={i.data.status} tone={ITEM_STATUS[i.data.status]?.tone} label={ITEM_STATUS[i.data.status]?.label} />
                        <Badge size="sm">{i.data.jurisdiction}</Badge>
                        {i.data.triage?.relevance && (
                          <Badge size="sm" tone={RELEVANCE_TONE[i.data.triage.relevance]}>
                            {i.data.triage.relevance} relevance
                          </Badge>
                        )}
                        {i.data.releaseVersion && <Badge size="sm" tone="primary">in {i.data.releaseVersion}</Badge>}
                      </div>
                      <div className="strong" style={{ fontSize: 15 }}>
                        {i.data.title}
                      </div>
                      <div className="small muted" style={{ marginTop: 2 }}>
                        {i.data.sourceName} · published {fmtDate(i.data.publishedAt)} · {i.data.backfill ? 'found in the first crawl of the sources' : `detected ${timeAgo(i.data.detectedAt)}`}
                      </div>
                      <div className="small" style={{ marginTop: 6 }}>
                        {i.data.triage?.summary ? i.data.triage.summary.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.') : i.data.excerpt}
                      </div>
                    </div>
                    <div className="stack-sm" style={{ alignItems: 'flex-end', flex: 'none' }}>
                      {i.data.changes?.length ? <span className="small muted">{i.data.changes.length} proposed change{i.data.changes.length === 1 ? '' : 's'}</span> : <span className="small muted">not triaged</span>}
                      <Button size="sm" iconRight={ArrowRight} to={`/firm/regwatch/${i.id}`}>
                        {i.data.status === 'new' ? 'Triage' : ['triaged', 'in_review'].includes(i.data.status) ? 'Review' : 'Open'}
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
      {tab === 'releases' && (
        <div className="stack">
          {!desk.releases.length && (
            <Card>
              <EmptyState icon={Rocket} title="No releases yet" text="Approved changes go out together as a numbered release of the law library." />
            </Card>
          )}
          {desk.releases.map((r: any) => (
            <Card key={r.id} title={`${r.data.version} · ${r.data.title}`} subtitle={`Published ${fmtDate(r.data.publishedAt)} by ${r.data.publishedBy} · ${r.data.changes.length} change${r.data.changes.length === 1 ? '' : 's'}`} icon={Rocket} actions={<StatusPill status="published" />}>
              <Markdown text={r.data.notes} />
              <div className="mt-16 small muted">
                Clients affected:{' '}
                {desk.orgs
                  .filter((o: any) => o.impact?.version === r.data.version)
                  .map((o: any) => `${o.name} (${o.impact.status === 'adopted' ? 'adopted' : o.impact.status === 'reviewed' ? 'reviewed' : 'not reviewed yet'})`)
                  .join(', ') || 'none'}
              </div>
            </Card>
          ))}
        </div>
      )}
      {tab === 'sources' && <SourcesTab sources={desk.sources} />}
      {tab === 'clients' && (
        <Card padded={false}>
          <Table
            rows={desk.orgs}
            rowKey={(o: any) => o.id}
            onRowClick={(o: any) => navigate(`/o/${o.id}/law-updates`)}
            columns={[
              { key: 'name', label: 'Client', render: (o: any) => <span className="strong">{o.name}</span> },
              { key: 'catalogVersion', label: 'Library version', render: (o: any) => <span className="mono">{o.catalogVersion}</span> },
              { key: 'impact', label: 'Latest release', render: (o: any) => (o.impact ? <span className="small">{o.impact.version}: {o.impact.summary}</span> : <span className="muted small">Not affected</span>) },
              { key: 'status', label: 'Client status', width: 160, render: (o: any) => (o.impact ? <StatusPill status={o.impact.status === 'new' ? 'open' : o.impact.status === 'adopted' ? 'approved' : 'in_progress'} label={o.impact.status === 'new' ? 'Not reviewed' : o.impact.status === 'adopted' ? 'Adopted' : 'Reviewed'} /> : null) },
            ]}
          />
        </Card>
      )}
      <PublishModal open={publishOpen} onClose={() => setPublishOpen(false)} desk={desk} />
    </Page>
  )
}

function SourcesTab({ sources }: { sources: any[] }) {
  return (
    <Card padded={false} title="Official sources watched" subtitle="Each source is fetched daily; a change in the page fingerprint creates an inbox item.">
      <Table
        rows={sources}
        rowKey={(s: any) => s.key}
        columns={[
          {
            key: 'name',
            label: 'Source',
            render: (s: any) => (
              <div>
                <div className="strong">{s.name}</div>
                <a className="tiny" href={s.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                  {String(s.url).replace(/^https?:\/\//, '').slice(0, 60)} <ExternalLink size={11} />
                </a>
              </div>
            ),
          },
          { key: 'jurisdiction', label: 'Where', width: 90, render: (s: any) => <Badge size="sm">{s.jurisdiction}</Badge> },
          { key: 'lastCheckedAt', label: 'Last checked', width: 140, render: (s: any) => (s.lastCheckedAt ? timeAgo(s.lastCheckedAt) : 'never') },
          { key: 'lastChangeAt', label: 'Last change', width: 140, render: (s: any) => (s.lastChangeAt ? fmtDate(s.lastChangeAt) : '—') },
          { key: 'items', label: 'Changes found', width: 120, align: 'right', render: (s: any) => s.items },
          {
            key: 'go',
            label: '',
            width: 120,
            sort: false,
            render: (s: any) => (
              <Button
                size="sm"
                variant="ghost"
                icon={RefreshCw}
                onClick={async () => {
                  const r = await post('check', { sourceKey: s.key })
                  toast(r.found.length ? `New change on ${s.name}: ${r.found[0]}` : `${s.name}: no change since the last check`, r.found.length ? 'info' : 'success')
                }}
              >
                Check now
              </Button>
            ),
          },
        ]}
      />
    </Card>
  )
}

function PublishModal({ open, onClose, desk }: { open: boolean; onClose: () => void; desk: any }) {
  const ready = useMemo(() => (desk?.items || []).filter((i: any) => i.data.status === 'approved' && !i.data.releaseId), [desk])
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const navigate = useNavigate()
  useEffect(() => {
    if (!open) return
    setTitle(`Law library ${desk.nextVersion}`)
    setNotes(
      ready
        .map((it: any) => `### ${it.data.title}\n${it.data.triage?.summary || ''}\n\n${(it.data.changes || []).filter((c: any) => c.status === 'accepted').map((c: any) => `- **${c.label}**${c.edited ? ' (edited)' : ''}: ${c.rationale}`).join('\n')}`)
        .join('\n\n'),
    )
  }, [open])
  if (!open) return null
  const changes = ready.reduce((n: number, it: any) => n + (it.data.changes || []).filter((c: any) => c.status === 'accepted').length, 0)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Publish law library ${desk.nextVersion}`}
      subtitle={`${ready.length} approved item${ready.length === 1 ? '' : 's'} · ${changes} change${changes === 1 ? '' : 's'}. Every affected client sees what it means for them and chooses when to adopt it.`}
      width={720}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={Rocket}
            onClick={async () => {
              const r = await post('publish', { title, notes })
              toast(`Released ${r.release.data.version} — ${r.orgs} client${r.orgs === 1 ? '' : 's'} told what changed`, 'success')
              onClose()
              navigate('/firm/regwatch')
            }}
          >
            Publish release
          </Button>
        </>
      }
    >
      <Field label="Release name">
        <TextInput value={title} onChange={setTitle} />
      </Field>
      <Field label="Changelog" hint="Markdown. Clients see it on their Law updates page.">
        <TextArea value={notes} onChange={setNotes} rows={12} mono />
      </Field>
    </Modal>
  )
}

// ------------------------------------------------------------------ one detected change
export function LawItemPage() {
  const { itemId } = useParams()
  const { desk, loading } = useDesk()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [publishOpen, setPublishOpen] = useState(false)
  const item = (desk?.items || []).find((i: any) => i.id === itemId)
  if (loading && !desk) return <LoadingBlock text="Opening…" height={300} />
  if (!item) return <Page title="Change not found" back="/firm/regwatch" />
  const d = item.data
  const editor = desk.canApprove
  const proposed = (d.changes || []).filter((c: any) => c.status === 'proposed').length

  const triage = async () => {
    setBusy(true)
    try {
      await post('triage', { itemId: item.id })
      toast('AI triage done — review the proposed changes', 'ai')
    } finally {
      setBusy(false)
    }
  }
  const review = async (changeId: string | null, decision: string, after?: string) => {
    const r = await post('review', { itemId: item.id, changeId, decision, after })
    if (r.data.status === 'approved') toast(`All changes reviewed — ready for release ${desk.nextVersion}`, 'success')
    else if (decision === 'accept') toast('Change accepted', 'success')
    else if (decision === 'reject') toast('Change rejected')
  }

  return (
    <Page
      title={d.title}
      back={{ to: '/firm/regwatch', label: 'Law updates' }}
      badge={<StatusPill status={d.status} tone={ITEM_STATUS[d.status]?.tone} label={ITEM_STATUS[d.status]?.label} />}
      subtitle={`${d.sourceName} · published ${fmtDate(d.publishedAt)} · ${d.backfill ? 'found in the first crawl' : `detected ${fmtDate(d.detectedAt)}`} · fingerprint ${d.contentHash}`}
      actions={
        <>
          {d.url && (
            <Button icon={ExternalLink} href={d.url}>
              Open the source
            </Button>
          )}
          {['new', 'triaged', 'in_review'].includes(d.status) && (
            <Button
              variant="ghost"
              icon={X}
              onClick={async () => {
                await post('ignore', { itemId: item.id, reason: 'Not relevant to the library' })
                toast('Marked as not relevant')
              }}
            >
              Not relevant
            </Button>
          )}
          {d.status === 'ignored' && (
            <Button
              variant="ghost"
              icon={Undo2}
              onClick={async () => {
                await post('ignore', { itemId: item.id, undo: true })
              }}
            >
              Back to the inbox
            </Button>
          )}
          {d.status === 'new' && (
            <Button variant="ai" icon={Sparkles} onClick={triage} loading={busy}>
              Triage with AI
            </Button>
          )}
          {d.status === 'approved' && editor && (
            <Button variant="primary" icon={Rocket} onClick={() => setPublishOpen(true)}>
              Publish release {desk.nextVersion}
            </Button>
          )}
        </>
      }
    >
      <Card title="What changed on the source" subtitle="The watcher compares each fetch with the last one and keeps the difference.">
        <div className="small" style={{ marginBottom: 10 }}>
          {d.excerpt}
        </div>
        <div className="stack-sm">
          {(d.diff?.removed || []).map((l: string, i: number) => (
            <div key={`r${i}`} className="mono" style={{ background: 'var(--danger-bg)', borderLeft: '3px solid var(--danger)', padding: '6px 10px', borderRadius: 4, whiteSpace: 'pre-wrap' }}>
              − {l}
            </div>
          ))}
          {(d.diff?.added || []).map((l: string, i: number) => (
            <div key={`a${i}`} className="mono" style={{ background: 'var(--success-bg)', borderLeft: '3px solid var(--success)', padding: '6px 10px', borderRadius: 4, whiteSpace: 'pre-wrap' }}>
              + {l}
            </div>
          ))}
        </div>
      </Card>

      {d.triage ? (
        <AiCard title="AI triage" body={d.triage.summary} confidence={d.triage.confidence ?? 0.75} reason={d.triage.relevanceReason}>
          <div className="row-wrap mt-8" style={{ gap: 6 }}>
            <Badge tone={RELEVANCE_TONE[d.triage.relevance]}>{d.triage.relevance} relevance</Badge>
            {(d.triage.jurisdictions || []).map((j: string) => (
              <Badge key={j}>{j}</Badge>
            ))}
            {(d.triage.topics || []).map((t: string) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
          <div className="tiny muted mt-8">
            Triaged {fmtDate(d.triage.at)} by {d.triage.by || 'AI'} — a draft for the content editor, not legal advice.
          </div>
        </AiCard>
      ) : (
        d.status !== 'ignored' && (
          <Card>
            <EmptyState icon={Sparkles} title="Not triaged yet" text="AI reads the change, says who it matters to, and proposes exact edits to the law library. A person reviews every edit." action={<Button variant="ai" icon={Sparkles} onClick={triage} loading={busy}>Triage with AI</Button>} />
          </Card>
        )
      )}

      {!!d.changes?.length && (
        <Section
          title="Proposed law-library changes"
          subtitle="Nothing reaches clients until the content editor accepts it. Edit the wording before accepting if needed."
          actions={
            editor &&
            proposed > 1 && (
              <Button size="sm" icon={Check} onClick={() => review(null, 'accept')}>
                Accept all {proposed}
              </Button>
            )
          }
        >
          {d.releaseVersion && <Callout tone="success" title={`Released in law library ${d.releaseVersion}`}>Clients can see these changes on their Law updates page.</Callout>}
          <div className="stack">
            {d.changes.map((c: any) => (
              <Card
                key={c.id}
                title={c.label}
                subtitle={`${OP_LABEL[c.op] || c.op} · ${c.jurisdictions.join(', ')}${c.affects?.length ? ` · affects ${c.affects.map((a: string) => AREA_LABEL[a] || a).join(', ')}` : ''}`}
                actions={
                  <span className="row" style={{ gap: 6 }}>
                    {c.edited && <Badge size="sm">edited</Badge>}
                    <StatusPill status={c.status} tone={CHANGE_STATUS[c.status]?.tone} label={CHANGE_STATUS[c.status]?.label} />
                  </span>
                }
                footer={
                  editor &&
                  !d.releaseId && (
                    <div className="row" style={{ justifyContent: 'flex-end', width: '100%', gap: 6 }}>
                      {c.status === 'proposed' ? (
                        <>
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(c)}>
                            Edit
                          </Button>
                          <Button size="sm" variant="ghost" icon={X} onClick={() => review(c.id, 'reject')}>
                            Reject
                          </Button>
                          <Button size="sm" variant="primary" icon={Check} onClick={() => review(c.id, 'accept')}>
                            Accept
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="ghost" icon={Undo2} onClick={() => review(c.id, 'reset')}>
                          Undo decision
                        </Button>
                      )}
                    </div>
                  )
                }
              >
                <div className="small" style={{ marginBottom: 8 }}>
                  <strong>Why:</strong> {c.rationale}
                </div>
                <Grid cols={2} gap={10}>
                  <div>
                    <div className="tiny muted strong" style={{ marginBottom: 4 }}>
                      NOW IN THE LIBRARY
                    </div>
                    <div className="small" style={{ background: 'var(--surface-3)', padding: '8px 10px', borderRadius: 6, minHeight: 40 }}>
                      {c.before || <span className="muted">— (new item)</span>}
                    </div>
                  </div>
                  <div>
                    <div className="tiny muted strong" style={{ marginBottom: 4 }}>
                      PROPOSED
                    </div>
                    <div className="small" style={{ background: 'var(--success-bg)', padding: '8px 10px', borderRadius: 6, minHeight: 40 }}>
                      {c.after}
                    </div>
                  </div>
                </Grid>
                {c.reviewedBy && (
                  <div className="tiny muted mt-8">
                    {c.status === 'accepted' ? 'Accepted' : c.status === 'rejected' ? 'Rejected' : 'Reviewed'} by {c.reviewedBy} on {fmtDate(c.reviewedAt)}
                    {c.note ? ` — ${c.note}` : ''}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </Section>
      )}
      <EditChange change={editing} onClose={() => setEditing(null)} onSave={async (after) => {
        await review(editing.id, 'accept', after)
        setEditing(null)
      }} />
      <PublishModal open={publishOpen} onClose={() => setPublishOpen(false)} desk={desk} />
    </Page>
  )
}

function EditChange({ change, onClose, onSave }: { change: any; onClose: () => void; onSave: (after: string) => any }) {
  const [text, setText] = useState('')
  useEffect(() => setText(change?.after || ''), [change])
  if (!change) return null
  return (
    <Modal
      open={!!change}
      onClose={onClose}
      title="Edit the proposed wording"
      subtitle={change.label}
      width={680}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={Check} onClick={() => onSave(text)}>
            Accept with my edits
          </Button>
        </>
      }
    >
      {change.before && (
        <Field label="Now in the library">
          <div className="small" style={{ background: 'var(--surface-3)', padding: '8px 10px', borderRadius: 6 }}>
            {change.before}
          </div>
        </Field>
      )}
      <Field label="New wording">
        <TextArea value={text} onChange={setText} rows={6} />
      </Field>
    </Modal>
  )
}
