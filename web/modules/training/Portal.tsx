// training — the employee portal from the privacy team's side: the link, policy acceptance per version, concerns raised.
import { BellRing, CheckCircle2, ExternalLink, FileCheck2, MessageSquareWarning, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useOrg, useRecords } from '../../api'
import { Badge, Button, Callout, Card, CopyButton, EmptyState, Field, fmtDate, Grid, Modal, Page, ProgressBar, Stat, StatusPill, Table, TextArea, timeAgo, toast } from '../../ui'
import { attestationDocs, attestedCurrent, attestedOlder, concernLabel, effStatus, TARGET } from './rules'
import { TrainingTabs } from './shared'

export function PortalPage() {
  const { org } = useOrg()
  const { items: docs } = useRecords('document', { status: 'published' })
  const { items: atts } = useRecords('training.attestation')
  const { items: people } = useRecords('person', { isEmployee: true })
  const { items: concerns, loading: cl } = useRecords('training.concern')
  const { items: assignments } = useRecords('training.assignment')
  const remindAtt = useAction('training', 'remindAttestation')
  const resolve = useAction('training', 'resolveConcern')
  const [closing, setClosing] = useState<any>(null)
  const [note, setNote] = useState('')
  const [showAll, setShowAll] = useState<string | null>(null)

  const slug = org?.data?.slug || ''
  const portal = typeof window !== 'undefined' ? `${window.location.origin}/e/${slug}` : `/e/${slug}`
  const required = attestationDocs(docs).sort((a, b) => String(b.data.publishedAt || '').localeCompare(String(a.data.publishedAt || '')))
  const perDoc = useMemo(
    () =>
      required.map((doc) => {
        const accepted = people.filter((p) => attestedCurrent(atts, p.id, doc))
        const older = people.filter((p) => !attestedCurrent(atts, p.id, doc) && attestedOlder(atts, p.id, doc))
        const pending = people.filter((p) => !attestedCurrent(atts, p.id, doc))
        return { doc, accepted, older, pending, pct: people.length ? Math.round((accepted.length / people.length) * 100) : 0 }
      }),
    [required, people, atts],
  )
  const totalReq = perDoc.length * people.length
  const totalOk = perDoc.reduce((s, d) => s + d.accepted.length, 0)
  const pct = totalReq ? Math.round((totalOk / totalReq) * 100) : 0
  // A sample employee with something still to do, for the "open as" shortcut.
  const sample = people.find((p) => p.data.email?.startsWith('meera.')) || people.find((p) => perDoc.some((d) => d.pending.includes(p)) && !p.data.userId) || people[0]
  const openConcerns = concerns.filter((c) => c.data.status === 'open')
  const tasksDone = (pid: string) => {
    const a = assignments.filter((x) => x.data.personId === pid)
    return { done: a.filter((x) => x.data.status === 'completed').length + perDoc.filter((d) => d.accepted.some((p) => p.id === pid)).length, total: a.length + perDoc.length, overdue: a.filter((x) => effStatus(x.data) === 'overdue').length }
  }

  return (
    <Page title="Training & awareness" subtitle="Employees don't need an account. They open the portal, type their work email, enter the code we send, and see only their own tasks: policies to accept, training to finish, and a form to raise a concern.">
      <TrainingTabs active="portal" />
      <Callout
        tone="info"
        icon={Users}
        title="Employee portal link"
        action={
          <span className="row">
            <CopyButton text={portal} label="Copy link" />
            {sample && (
              <Button size="sm" variant="primary" icon={ExternalLink} href={`/e/${slug}?as=${encodeURIComponent(sample.data.email)}`}>
                Open as {sample.data.name.split(' ')[0]}
              </Button>
            )}
          </span>
        }
      >
        <span className="mono small">{portal}</span> — share it on the intranet or in the welcome email. Sign-in is by a one-time code sent to the work email (demo code 246810).
      </Callout>
      <Grid cols={3}>
        <Stat label="Policy acceptance" value={pct} unit="%" tone={pct >= TARGET ? 'success' : pct >= 60 ? 'warning' : 'danger'} hint={`${totalOk} of ${totalReq} (${perDoc.length} ${perDoc.length === 1 ? 'policy' : 'policies'} × ${people.length} staff)`} />
        <Stat label="Employees with everything done" value={people.filter((p) => { const t = tasksDone(p.id); return t.total > 0 && t.done === t.total }).length} hint={`of ${people.length} employees`} tone="success" />
        <Stat label="Open concerns" value={openConcerns.length} tone={openConcerns.length ? 'warning' : 'success'} />
      </Grid>

      <Card title="Policies staff must accept" icon={FileCheck2} subtitle="Each acceptance is recorded against the policy version. When a new version is published, everyone is asked again.">
        {!perDoc.length ? (
          <EmptyState compact icon={FileCheck2} title="No published policy needs acceptance yet" text="Publish a policy with “staff must accept” switched on and it appears here and in the portal." />
        ) : (
          <div className="stack">
            {perDoc.map(({ doc, accepted, older, pending, pct: dp }) => (
              <div key={doc.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div className="strong">
                      {doc.data.title} <Badge size="sm">v{doc.data.version || 1}</Badge>
                    </div>
                    <div className="tiny muted">Published {fmtDate(doc.data.publishedAt || doc.createdAt)}{older.length ? ` · ${older.length} accepted an older version and must accept again` : ''}</div>
                  </div>
                  {pending.length > 0 ? (
                    <Button size="sm" icon={BellRing} onClick={async () => { const r = await remindAtt({ documentId: doc.id }); toast(`Reminder sent to ${r.reminded} people`, 'success') }}>
                      Remind {pending.length}
                    </Button>
                  ) : (
                    <Badge tone="success" icon={CheckCircle2}>Everyone accepted</Badge>
                  )}
                </div>
                <div className="mt-8">
                  <ProgressBar value={dp} label={`${accepted.length} of ${people.length} accepted`} tone={dp >= TARGET ? 'success' : dp >= 60 ? 'warning' : 'danger'} size="sm" />
                </div>
                {pending.length > 0 && (
                  <div className="row-wrap tiny mt-8" style={{ gap: 4 }}>
                    <span className="muted">Still to accept:</span>
                    {(showAll === doc.id ? pending : pending.slice(0, 8)).map((p) => (
                      <Badge key={p.id} size="sm" tone={older.includes(p) ? 'warning' : 'neutral'} title={older.includes(p) ? 'Accepted an older version' : undefined}>
                        {p.data.name}
                      </Badge>
                    ))}
                    {pending.length > 8 && showAll !== doc.id && (
                      <Button size="sm" variant="link" onClick={() => setShowAll(doc.id)}>
                        and {pending.length - 8} more
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Concerns raised by employees" icon={MessageSquareWarning} subtitle="From the “Raise a privacy concern” form in the portal. Each one also opened a task for the privacy team." padded={false}>
        <Table
          loading={cl}
          rows={[...concerns].sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
          empty="No concerns raised yet."
          columns={[
            { key: 'ref', label: 'Ref', width: 80, render: (c) => <span className="mono">{c.data.ref}</span> },
            { key: 'category', label: 'Concern', render: (c) => <div style={{ minWidth: 260 }}><div className="cell-title">{concernLabel(c.data.category)}</div><div className="cell-sub">{c.data.description}</div>{c.data.where && <div className="tiny muted">Where: {c.data.where}</div>}</div> },
            { key: 'personName', label: 'Raised by', render: (c) => (c.data.anonymous ? <Badge size="sm">Anonymous</Badge> : <span className="small">{c.data.personName}</span>) },
            { key: 'createdAt', label: 'When', render: (c) => <span className="small muted nowrap">{timeAgo(c.createdAt)}</span> },
            { key: 'status', label: 'Status', render: (c) => <StatusPill status={c.data.status} size="sm" /> },
            {
              key: 'act',
              label: '',
              sort: false,
              align: 'right',
              render: (c) =>
                c.data.status === 'open' ? (
                  <Button size="sm" onClick={() => { setClosing(c); setNote('') }}>
                    Close
                  </Button>
                ) : (
                  <span className="tiny muted">{c.data.resolution}</span>
                ),
            },
          ]}
        />
      </Card>

      <Modal
        open={!!closing}
        onClose={() => setClosing(null)}
        title={`Close ${closing?.data?.ref || ''}`}
        subtitle="Say what was done. The linked task is closed too."
        footer={
          <>
            <Button variant="ghost" onClick={() => setClosing(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={async () => { await resolve({ id: closing.id, note }); toast('Concern closed', 'success'); setClosing(null) }}>
              Close concern
            </Button>
          </>
        }
      >
        <Field label="What was done">
          <TextArea value={note} onChange={setNote} rows={3} placeholder="e.g. Reminded the support team; screenshots now go through the HelpHub internal notes only." autoFocus />
        </Field>
      </Modal>
    </Page>
  )
}
