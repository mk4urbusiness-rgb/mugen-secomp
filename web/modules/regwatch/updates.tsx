// Client → Law updates: what each new law-library release means for this client, with links, tasks and the
// explicit "Adopt this version" step.
import { ArrowRight, BookCheck, CheckCircle2, ClipboardList, Eye, Newspaper, Scale } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAction, useCatalog, useOrg, useRecords } from '../../api'
import { Badge, Button, Callout, Card, Divider, EmptyState, LoadingBlock, Markdown, Modal, Page, StatusPill, toast, fmtDate } from '../../ui'

const STATUS: Record<string, { label: string; tone: any }> = {
  new: { label: 'Not reviewed yet', tone: 'warning' },
  reviewed: { label: 'Reviewed — not adopted', tone: 'info' },
  adopted: { label: 'Adopted', tone: 'success' },
}

export function LawUpdatesPage() {
  const { org, role } = useOrg()
  const catalog = useCatalog()
  const { items, loading } = useRecords('regwatch.impact')
  const { items: tasks } = useRecords('task', { refType: 'regwatch.impact' })
  const createTasks = useAction('regwatch', 'createTasks')
  const adopt = useAction('regwatch', 'adopt')
  const reviewed = useAction('regwatch', 'markReviewed')
  const [notes, setNotes] = useState<any>(null)
  const writer = !['auditor', 'executive'].includes(String(role))
  const version = (org as any)?.data?.catalogVersion || catalog.version
  const latest = items[0]?.data?.version
  const upToDate = !latest || version === latest

  return (
    <Page
      title="Law updates"
      subtitle={`When a law changes, Secomp Advisory updates the law library. Here you see what each new version means for ${(org as any)?.data?.name || 'you'} — and you decide when to adopt it.`}
    >
      <Callout tone={upToDate ? 'success' : 'warning'} icon={Scale} title={upToDate ? `You are on the latest law library (${version})` : `You are on law library ${version} — ${latest} is available`}>
        {upToDate ? 'Every requirement, rule and template you see is the current reviewed version.' : 'Nothing changes in your workspace until you adopt the new version. Review what it affects first.'}
      </Callout>
      {loading && !items.length ? (
        <LoadingBlock />
      ) : !items.length ? (
        <Card>
          <EmptyState icon={Newspaper} title="No law updates yet" text="When a release of the law library affects you, it shows up here with what it changes." />
        </Card>
      ) : (
        items.map((imp) => {
          const d = imp.data
          const st = STATUS[d.status] || STATUS.new
          const myTasks = tasks.filter((t) => t.data.refId === imp.id)
          const reqChanges = (d.changes || []).filter((c: any) => c.op === 'update_requirement')
          const other = (d.changes || []).filter((c: any) => c.op !== 'update_requirement')
          return (
            <Card
              key={imp.id}
              title={`Law library ${d.version}`}
              subtitle={`${d.releaseTitle} · published ${fmtDate(d.publishedAt)} by Secomp Advisory`}
              icon={BookCheck}
              actions={<StatusPill status={d.status} tone={st.tone} label={st.label} />}
              footer={
                <div className="row-between" style={{ width: '100%', flexWrap: 'wrap', gap: 8 }}>
                  <span className="small muted">
                    {d.status === 'adopted' ? `Adopted by ${d.adoptedBy} on ${fmtDate(d.adoptedAt)}` : d.reviewedBy ? `Reviewed by ${d.reviewedBy} on ${fmtDate(d.reviewedAt)}` : 'Waiting for your review'}
                    {myTasks.length ? ` · ${myTasks.filter((t) => t.data.status === 'done').length} of ${myTasks.length} tasks done` : ''}
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <Button size="sm" variant="ghost" icon={Eye} onClick={() => setNotes(d)}>
                      Release notes
                    </Button>
                    {writer && !d.tasksCreated && (
                      <Button
                        size="sm"
                        icon={ClipboardList}
                        onClick={async () => {
                          await createTasks({ impactId: imp.id })
                          toast(`${d.items.length} task${d.items.length === 1 ? '' : 's'} created — one per affected area`, 'success')
                        }}
                      >
                        Create tasks
                      </Button>
                    )}
                    {writer && d.status === 'new' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await reviewed({ impactId: imp.id })
                          toast('Marked as reviewed')
                        }}
                      >
                        Mark as reviewed
                      </Button>
                    )}
                    {writer && d.status !== 'adopted' && (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={CheckCircle2}
                        onClick={async () => {
                          await adopt({ impactId: imp.id })
                          toast(`You are now on law library ${d.version}`, 'success')
                        }}
                      >
                        Adopt this version
                      </Button>
                    )}
                  </span>
                </div>
              }
            >
              <div className="strong" style={{ fontSize: 16, marginBottom: 12 }}>
                {d.summary.charAt(0).toUpperCase() + d.summary.slice(1)}.
              </div>
              <div className="stack">
                {(d.items || []).map((it: any) => {
                  const t = myTasks.find((x) => x.id === it.taskId)
                  return (
                    <div key={it.area} className="row" style={{ gap: 12, alignItems: 'flex-start', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div className="strong">{it.title}</div>
                        <div className="small muted" style={{ marginTop: 2 }}>
                          {it.detail}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 8, flex: 'none' }}>
                        {t && <Badge tone={t.data.status === 'done' ? 'success' : 'info'} size="sm">{t.data.status === 'done' ? 'Task done' : 'Task open'}</Badge>}
                        <Link to={it.href} className="small">
                          Open <ArrowRight size={12} />
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </div>
              {!!reqChanges.length && (
                <>
                  <Divider label="Requirements that changed" />
                  <div className="stack-sm">
                    {reqChanges.map((c: any) => (
                      <details key={c.id}>
                        <summary className="small" style={{ cursor: 'pointer' }}>
                          <span className="strong">{c.label}</span> <span className="muted">— {c.rationale}</span>
                        </summary>
                        <div className="small" style={{ background: 'var(--success-bg)', padding: '8px 10px', borderRadius: 6, marginTop: 6 }}>
                          {c.after}
                        </div>
                        {c.before && (
                          <div className="tiny muted" style={{ marginTop: 4 }}>
                            Before: {c.before}
                          </div>
                        )}
                      </details>
                    ))}
                  </div>
                </>
              )}
              {!!other.length && (
                <div className="small muted mt-16">
                  Also in this release: {other.map((c: any) => c.label.replace(/^New deadline$/, `New deadline — ${c.after}`)).join(' · ')}
                </div>
              )}
            </Card>
          )
        })
      )}
      <Modal open={!!notes} onClose={() => setNotes(null)} title={notes ? `Release notes — ${notes.version}` : ''} subtitle={notes?.releaseTitle} width={760}>
        {notes && <Markdown text={notes.releaseNotes || ''} />}
      </Modal>
    </Page>
  )
}
