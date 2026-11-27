// training — one module: content, quiz preview, completion and the assign dialog.
import { Check, CheckCircle2, Clock, Sparkles, UserPlus, X } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { useAction, useOrgPath } from '../../api'
import { Badge, Button, Callout, Card, EmptyState, fmtDate, Grid, LoadingBlock, Markdown, Page, PersonChip, Stat, StatusPill, Table } from '../../ui'
import { AssignModal } from './Assignments'
import { effStatus, STATUS_LABEL } from './rules'
import { AudienceTags, moduleStats, OriginBadge, useTraining } from './shared'

export function ModulePage() {
  const { id = '' } = useParams()
  const p = useOrgPath()
  // Tasks raised from employee concerns link to training/<concernId> — show them on the portal page.
  if (id.startsWith('concern_')) return <Navigate to={p('training/portal')} replace />
  return <ModuleDetail id={id} />
}

function ModuleDetail({ id }: { id: string }) {
  const p = useOrgPath()
  const t = useTraining()
  const approve = useAction('training', 'approveModule')
  const dismiss = useAction('training', 'dismissModule')
  const [assignOpen, setAssignOpen] = useState(false)
  const m = t.modules.find((x) => x.ref === id)
  if (t.loading && !m) return <LoadingBlock />
  if (!m) return <EmptyState title="Training module not found" action={<Button to={p('training')}>Back to the library</Button>} />
  const s = moduleStats(m, t.assignments)
  const rows = [...s.list].sort((a, b) => effStatus(a.data).localeCompare(effStatus(b.data)))
  const src = m.rec?.data

  return (
    <Page
      title={m.title}
      back={{ to: p('training'), label: 'Training library' }}
      subtitle={
        <span className="row-wrap">
          <OriginBadge m={m} />
          <AudienceTags audience={m.audience} />
          <span className="row small muted">
            <Clock size={13} /> {m.minutes} min
          </span>
        </span>
      }
      actions={
        m.status === 'proposed' ? (
          <>
            <Button icon={X} onClick={() => dismiss({ id: m.ref })}>
              Dismiss
            </Button>
            <Button variant="ai" icon={Check} onClick={() => approve({ id: m.ref })}>
              Approve for staff
            </Button>
          </>
        ) : m.status === 'approved' ? (
          <Button variant="primary" icon={UserPlus} onClick={() => setAssignOpen(true)}>
            Assign
          </Button>
        ) : (
          <Badge>Dismissed</Badge>
        )
      }
    >
      {m.origin === 'ai' && (
        <Callout tone="ai" icon={Sparkles} title={m.status === 'proposed' ? 'AI draft — not visible to staff yet' : `Approved by ${src?.approvedBy || 'the privacy team'}${src?.approvedAt ? ` on ${fmtDate(src.approvedAt)}` : ''}`}>
          Written by AI from {(src?.sourceTitles || []).join(', ') || "the client's register and contacts"}. Read it for accuracy before approving — the AI only uses what your policies say.
        </Callout>
      )}
      <Grid cols={4}>
        <Stat label="Assigned" value={s.assigned} />
        <Stat label="Completed" value={s.done} tone="success" />
        <Stat label="Completion" value={s.pct} unit="%" tone={s.pct >= 90 ? 'success' : s.pct >= 60 ? 'warning' : s.assigned ? 'danger' : undefined} />
        <Stat label="Average quiz score" value={s.avg || '—'} unit={s.avg ? '%' : undefined} />
      </Grid>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <Card title="What staff read">
          <Markdown text={m.body} />
        </Card>
        <Card title="Quiz" subtitle="Staff need 80% to pass. The correct answers are marked here; staff don't see them.">
          <div className="stack">
            {m.quiz.map((q, i) => (
              <div key={i}>
                <div className="small strong">
                  {i + 1}. {q.q}
                </div>
                <ul style={{ margin: '4px 0 0', paddingLeft: 0, listStyle: 'none' }}>
                  {q.options.map((o, j) => (
                    <li key={j} className="row small" style={{ padding: '2px 0', color: j === q.answer ? 'var(--success)' : undefined }}>
                      {j === q.answer ? <CheckCircle2 size={13} /> : <span style={{ width: 13, display: 'inline-block' }} />} {o}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      </div>
      {s.assigned > 0 && (
        <Card title="Who has it" padded={false}>
          <Table
            rows={rows}
            dense
            columns={[
              { key: 'personId', label: 'Person', render: (a) => <PersonChip name={t.personById.get(a.data.personId)?.data?.name || '—'} sub={t.personById.get(a.data.personId)?.data?.title} />, sort: (a) => t.personById.get(a.data.personId)?.data?.name || '' },
              { key: 'dept', label: 'Department', render: (a) => <span className="small">{t.depById.get(a.data.departmentId)?.data?.name || '—'}</span> },
              { key: 'status', label: 'Status', render: (a) => <StatusPill status={effStatus(a.data) === 'completed' ? 'closed' : effStatus(a.data)} label={STATUS_LABEL[effStatus(a.data)]} tone={effStatus(a.data) === 'completed' ? 'success' : effStatus(a.data) === 'overdue' ? 'danger' : 'info'} size="sm" />, sort: (a) => effStatus(a.data) },
              { key: 'score', label: 'Score', render: (a) => (a.data.score != null ? `${a.data.score}%` : '—') },
              { key: 'when', label: 'Due / done', render: (a) => <span className="small muted">{a.data.completedAt ? `Done ${fmtDate(a.data.completedAt)}` : `Due ${fmtDate(a.data.dueAt)}`}</span> },
              { key: 'cert', label: 'Certificate', render: (a) => (a.data.certificateId ? <span className="mono tiny">{a.data.certificateId}</span> : <span className="muted">—</span>) },
            ]}
          />
        </Card>
      )}
      <AssignModal open={assignOpen} onClose={() => setAssignOpen(false)} initialRef={m.ref} />
    </Page>
  )
}
