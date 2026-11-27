// pbd — one screening: answers, what the rules decided, follow-ups, AI triage, code findings, decision.
import { Bug, Check, CheckCircle2, CircleSlash, ExternalLink, FileWarning, Sparkles, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useAction, useCatalog, useOrgPath, useRecord, useRecords } from '../../api'
import type { Rec } from '../../shell/types'
import { AiCard, Badge, Button, Callout, Card, EmptyState, Field, fmtDateTime, KeyValue, LoadingBlock, Modal, Page, StatusPill, Table, TextArea, timeAgo, toast } from '../../ui'
import { FINDING_KIND_LABEL, OUTCOME_HELP, OUTCOME_LABEL, QUESTIONS, SOURCE_LABEL } from './rules'
import type { Outcome } from './rules'
import { CodeText, OutcomeBadge, SourceBadge, TierBadge } from './shared'

const STATUS_LABEL: Record<string, string> = { open: 'Waiting for review', approved: 'Approved', needs_update: 'Changes needed', closed: 'Closed' }
const FINDING_TONE: Record<string, string> = { new_pii_field: 'warning', new_sdk: 'info', pii_in_logs: 'danger' }
const FINDING_STATUS: Record<string, { label: string; tone: string }> = { open: { label: 'To triage', tone: 'warning' }, fixed: { label: 'Fixed', tone: 'success' }, false_positive: { label: 'False positive', tone: 'neutral' }, accepted: { label: 'Accepted risk', tone: 'info' } }

export function ScreeningPage() {
  const { id = '' } = useParams()
  const p = useOrgPath()
  if (id.startsWith('procurement_')) return <Navigate to={p(`pbd/procurement/${id}`)} replace />
  return <ScreeningDetail id={id} />
}

function ScreeningDetail({ id }: { id: string }) {
  const p = useOrgPath()
  const catalog = useCatalog()
  const { rec: s, loading } = useRecord('pbd.screening', id)
  const { items: findings } = useRecords('pbd.finding', { screeningId: id })
  const { items: tasks } = useRecords('task')
  const { items: systems } = useRecords('system')
  const { items: activities } = useRecords('activity')
  const { rec: vendor } = useRecord('vendor', s?.data?.vendorId || s?.data?.createdVendorId || null)
  const triage = useAction('pbd', 'triage')
  const acceptTriage = useAction('pbd', 'acceptTriage')
  const dismissTriage = useAction('pbd', 'dismissTriage')
  const decide = useAction('pbd', 'decide')
  const triageFinding = useAction('pbd', 'triageFinding')
  const scan = useAction('pbd', 'simulateScan')
  const [decision, setDecision] = useState<null | 'approved' | 'needs_update'>(null)
  const [note, setNote] = useState('')
  const [thinking, setThinking] = useState(false)

  if (loading && !s) return <LoadingBlock />
  if (!s) return <EmptyState title="Screening not found" action={<Button to={p('pbd')}>Back to screenings</Button>} />
  const d = s.data
  const act = d.createdActivityId ? activities.find((a) => a.id === d.createdActivityId) : null
  const related = (d.relatedActivityIds || []).map((aid: string) => activities.find((a) => a.id === aid)).filter(Boolean) as Rec<any>[]
  const myTasks = tasks.filter((t) => (d.taskIds || []).includes(t.id))
  const sysNames = (d.details?.systemIds || []).map((sid: string) => systems.find((x) => x.id === sid)?.data?.name).filter(Boolean)
  const catLabel = (k: string) => catalog.dataCategories.find((c: any) => c.key === k)?.label || k
  const tr = d.triage

  const runTriage = async () => {
    setThinking(true)
    try {
      await triage({ id })
      toast('AI triage ready', 'ai')
    } finally {
      setThinking(false)
    }
  }
  const doDecide = async () => {
    await decide({ id, decision, note })
    toast(decision === 'approved' ? `${d.ref} approved` : `${d.ref}: changes requested`, 'success')
    setDecision(null)
    setNote('')
  }

  return (
    <Page
      title={`${d.ref} · ${d.title}`}
      badge={<OutcomeBadge outcome={d.outcome} />}
      back={{ to: p('pbd'), label: 'Privacy by design' }}
      subtitle={
        <span className="row-wrap">
          <SourceBadge source={d.source} kind={d.kind} />
          {d.externalRef && (d.externalUrl ? (
            <a href={d.externalUrl} target="_blank" rel="noreferrer" className="mono small">
              {d.externalRef} <ExternalLink size={11} />
            </a>
          ) : d.procurementId ? (
            <Link to={p(`pbd/procurement/${d.procurementId}`)} className="mono small">{d.externalRef}</Link>
          ) : (
            <span className="mono small">{d.externalRef}</span>
          ))}
          <span className="muted small">
            {d.requestedByName ? `Raised by ${d.requestedByName} · ` : ''}
            {timeAgo(s.createdAt)}
          </span>
          <StatusPill status={d.status} label={STATUS_LABEL[d.status]} size="sm" />
        </span>
      }
      actions={
        d.status === 'open' ? (
          <>
            <Button icon={XCircle} onClick={() => setDecision('needs_update')}>
              Needs changes
            </Button>
            <Button variant="primary" icon={Check} onClick={() => setDecision('approved')}>
              Approve
            </Button>
          </>
        ) : undefined
      }
    >
      {d.inferred && (
        <Callout tone="warning" title="Answers inferred from the ticket text">
          The ticket arrived without the five answers, so they were guessed from its wording. Check them with {d.requestedByName || 'the team'} before deciding.
        </Callout>
      )}
      {d.status !== 'open' && d.decidedAt && (
        <Callout tone={d.status === 'needs_update' ? 'warning' : 'success'} title={`${STATUS_LABEL[d.status]} by ${d.reviewerName || 'the privacy team'} · ${fmtDateTime(d.decidedAt)}`}>
          {d.decisionNote || 'No note.'}
        </Callout>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', alignItems: 'start', gap: 16 }}>
        <div className="stack-lg">
          <Card title="The five questions">
            <div className="stack-sm">
              {QUESTIONS.map((q) => (
                <div key={q.key} className="row-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span className="small">{q.text}</span>
                  <Badge tone={d.answers?.[q.key] ? 'warning' : 'neutral'} size="sm">
                    {d.answers?.[q.key] ? 'Yes' : 'No'}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Details">
            <KeyValue
              cols={1}
              items={[
                { label: 'What it does', value: d.description || '—' },
                d.details?.dataCategories?.length ? { label: 'Personal data', value: <span className="row-wrap">{d.details.dataCategories.map((k: string) => <Badge key={k} size="sm" tone={catalog.dataCategories.find((c: any) => c.key === k)?.special ? 'danger' : 'neutral'}>{catLabel(k)}</Badge>)}</span> } : null,
                d.details?.purpose ? { label: 'New purpose', value: d.details.purpose } : null,
                d.details?.vendorName ? { label: 'Vendor or SDK', value: `${d.details.vendorName}${d.details.vendorCountry ? ` (${d.details.vendorCountry})` : ''}` } : null,
                d.details?.aiDetail ? { label: 'AI or automated decision', value: d.details.aiDetail } : null,
                d.details?.children ? { label: 'Children', value: 'Users under 18 may use it' } : null,
                sysNames.length ? { label: 'Systems it changes', value: sysNames.join(', ') } : null,
              ]}
            />
          </Card>
        </div>

        <div className="stack-lg">
          <Card title="What the rules decided" subtitle="Fixed rules set the minimum outcome. The AI triage can raise it, never lower it.">
            <div className="stack">
              <div className="row">
                <OutcomeBadge outcome={d.ruleOutcome} />
                {d.outcome !== d.ruleOutcome && (
                  <span className="small muted">
                    → raised to <strong>{OUTCOME_LABEL[d.outcome as Outcome]}</strong> by the accepted AI triage
                  </span>
                )}
              </div>
              <div className="small">{OUTCOME_HELP[d.outcome as Outcome]}</div>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {(d.reasons || []).map((r: string) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </Card>

          <Card title="Created automatically" subtitle="Follow-ups the screening opened in other parts of the app.">
            <div className="stack-sm">
              {act && (
                <FollowUp icon={CheckCircle2} label="Draft register change" to={p(`ropa/${act.id}`)}>
                  {act.data.ref} {act.data.name} · <StatusPill status={act.data.status} size="sm" />
                </FollowUp>
              )}
              {vendor && (
                <FollowUp icon={CheckCircle2} label={d.createdVendorId ? 'Vendor in onboarding' : 'Vendor'} to={p(`vendors/${vendor.id}`)}>
                  {vendor.data.name} · <TierBadge tier={vendor.data.tier} /> · <StatusPill status={vendor.data.status} size="sm" />
                </FollowUp>
              )}
              {related.map((a) => (
                <FollowUp key={a.id} icon={FileWarning} label="DPIA review reopened" to={p(`ropa/${a.id}`)}>
                  {a.data.ref} {a.data.name}
                </FollowUp>
              ))}
              {myTasks.map((t) => (
                <FollowUp key={t.id} icon={t.data.status === 'done' ? CheckCircle2 : CircleSlash} label={`Task · ${t.data.module === 'dpia' ? 'DPIA' : t.data.module === 'pbd' ? 'Privacy review' : t.data.module}`} to={p('settings/tasks')}>
                  {t.data.title} · <StatusPill status={t.data.status === 'done' ? 'closed' : 'open'} label={t.data.status === 'done' ? 'Done' : 'Open'} size="sm" />
                </FollowUp>
              ))}
              {!act && !vendor && !related.length && !myTasks.length && <div className="small muted">Nothing — no privacy impact, so no follow-ups were needed.</div>}
            </div>
          </Card>

          {tr ? (
            <AiCard
              title="AI triage"
              body={tr.summary}
              confidence={tr.confidence}
              status={tr.status === 'accepted' ? 'accepted' : tr.status === 'dismissed' ? 'dismissed' : null}
              reason={`AI suggests ${OUTCOME_LABEL[tr.suggestedOutcome as Outcome]}; the rules set ${OUTCOME_LABEL[d.ruleOutcome as Outcome]}. Final: ${OUTCOME_LABEL[tr.finalOutcome as Outcome]}.`}
              onAccept={async () => {
                await acceptTriage({ id })
                toast(tr.raised ? `Outcome raised to ${OUTCOME_LABEL[tr.finalOutcome as Outcome]}` : 'Triage accepted', 'success')
              }}
              onDismiss={async () => {
                await dismissTriage({ id })
                toast('Triage dismissed', 'info')
              }}
              onRegenerate={runTriage}
              loading={thinking}
            >
              {tr.lowered && (
                <Callout tone="info" className="mt-8">
                  The AI thought this was lower risk ({OUTCOME_LABEL[tr.suggestedOutcome as Outcome]}), but it cannot lower the rules' outcome. It stays <strong>{OUTCOME_LABEL[d.ruleOutcome as Outcome]}</strong>.
                </Callout>
              )}
              {tr.raised && (
                <Callout tone="warning" className="mt-8">
                  Accepting raises the outcome to <strong>{OUTCOME_LABEL[tr.finalOutcome as Outcome]}</strong>{tr.finalOutcome === 'dpia_screening' ? ' and requests a DPIA screening' : ''}.
                </Callout>
              )}
              {tr.questions?.length > 0 && (
                <div className="mt-8">
                  <div className="small strong">Questions for the team</div>
                  <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {tr.questions.map((q: string) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </AiCard>
          ) : (
            <Card title="AI triage" icon={Sparkles} subtitle="A short summary for the design review, with a suggested outcome and questions for the team.">
              {thinking ? <AiCard title="AI triage" loading /> : (
                <Button variant="ai" icon={Sparkles} onClick={runTriage}>
                  Run AI triage
                </Button>
              )}
            </Card>
          )}
        </div>
      </div>

      <Card
        title="Code findings from CI"
        icon={Bug}
        subtitle="The CI scanner comments on pull requests that add personal-data fields, third-party SDKs or personal data in logs. Triage each one."
        actions={
          <Button
            size="sm"
            icon={Bug}
            onClick={async () => {
              const r = await scan({ screeningId: id })
              toast(`CI scan found ${r.findings.length} things to check`, 'info')
            }}
          >
            Simulate a CI scan
          </Button>
        }
        padded={false}
      >
        <Table
          rows={findings}
          empty="No code findings for this screening."
          columns={[
            { key: 'kind', label: 'Finding', render: (f) => <Badge tone={FINDING_TONE[f.data.kind]} size="sm">{FINDING_KIND_LABEL[f.data.kind] || f.data.kind}</Badge> },
            { key: 'detail', label: 'Detail', render: (f) => <span className="small"><CodeText text={f.data.detail} /></span> },
            { key: 'filePath', label: 'Where', render: (f) => <span className="mono tiny">{f.data.filePath}{f.data.line ? `:${f.data.line}` : ''}</span> },
            { key: 'status', label: 'Status', render: (f) => <Badge tone={FINDING_STATUS[f.data.status]?.tone} size="sm">{FINDING_STATUS[f.data.status]?.label || f.data.status}</Badge> },
            {
              key: 'act',
              label: '',
              sort: false,
              align: 'right',
              render: (f) =>
                f.data.status === 'open' ? (
                  <span className="row" style={{ justifyContent: 'flex-end' }}>
                    <Button size="sm" variant="ghost" onClick={() => triageFinding({ id: f.id, status: 'false_positive' }).then(() => toast('Marked as a false positive', 'info'))}>
                      False positive
                    </Button>
                    <Button size="sm" onClick={() => triageFinding({ id: f.id, status: 'fixed' }).then(() => toast('Marked as fixed', 'success'))}>
                      Fixed
                    </Button>
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => triageFinding({ id: f.id, status: 'open' })}>
                    Reopen
                  </Button>
                ),
            },
          ]}
        />
      </Card>

      <Modal
        open={!!decision}
        onClose={() => setDecision(null)}
        title={decision === 'approved' ? `Approve ${d.ref}` : `Ask for changes on ${d.ref}`}
        subtitle={`${d.requestedByName || 'The requester'} gets an email with your decision. ${SOURCE_LABEL[d.source] || ''}`.trim()}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDecision(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={doDecide}>
              {decision === 'approved' ? 'Approve' : 'Send back'}
            </Button>
          </>
        }
      >
        <Field label="Note for the team" hint={decision === 'approved' ? 'Conditions, if any — e.g. "photos stay in the clinic portal, links expire after 7 days".' : 'What needs to change before it can ship?'}>
          <TextArea value={note} onChange={setNote} rows={4} autoFocus />
        </Field>
      </Modal>
    </Page>
  )
}

function FollowUp({ icon: Icon, label, to, children }: { icon: any; label: string; to: string; children: any }) {
  return (
    <Link to={to} className="row" style={{ alignItems: 'flex-start', padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', color: 'inherit', textDecoration: 'none' }}>
      <Icon size={15} style={{ marginTop: 2, color: 'var(--accent)', flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div className="tiny muted">{label}</div>
        <div className="small row-wrap" style={{ gap: 6 }}>{children}</div>
      </div>
    </Link>
  )
}
