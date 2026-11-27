// Per-law view (requirements with status derived from their controls), the exclusion modal with the AI check,
// and the exclusions list.
import { Ban, CalendarClock, Check, Info, Sparkles, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useAction, useMe, useRecords } from '../../api'
import { AiCard, Badge, Button, Callout, ConfirmButton, DateInput, EmptyState, Field, Grid, Modal, PersonSelect, SearchInput, Select, Stat, Table, Tabs, TextArea, toast, Toolbar } from '../../ui'
import { ControlStatusPill, daysLeft, fmtShortDate, MaturityMeter, ReqStatusPill, VerdictBadge } from './bits'
import { REQ_STATUS_LABELS } from './logic'
import type { ControlRow, GapExclusion, GapView, ReqRow, ReqStatus } from './logic'

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All statuses' },
  ...(['gap', 'partial', 'not_assessed', 'met', 'excluded', 'no_control'] as ReqStatus[]).map((s) => ({ value: s, label: REQ_STATUS_LABELS[s] })),
]

export function ByLawTab({ view, assessmentId, onOpenControl }: { view: GapView; assessmentId: string; onOpenControl: (row: ControlRow) => void }) {
  const [fwId, setFwId] = useState(view.frameworks[0]?.id || '')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [detail, setDetail] = useState<ReqRow | null>(null)
  const [excluding, setExcluding] = useState<ReqRow | null>(null)
  const fw = view.frameworks.find((f) => f.id === fwId) || view.frameworks[0]
  const sum = view.perFramework.find((p) => p.fw.id === fw?.id)
  const rows = useMemo(() => {
    const all = view.reqRows[fw?.id || ''] || []
    const term = q.trim().toLowerCase()
    return all.filter((r) => (!status || r.status === status) && (!term || `${r.req.ref} ${r.req.title} ${r.req.text}`.toLowerCase().includes(term)))
  }, [view, fw, q, status])
  const upcomingCount = (view.reqRows[fw?.id || ''] || []).filter((r) => r.upcoming).length
  const { items: custom } = useRecords('requirement')
  if (!fw || !sum) return <EmptyState title="No laws in scope" text="Add a law or standard to this assessment." />
  const firstUpcoming = (view.reqRows[fw.id] || []).filter((r) => r.upcoming).map((r) => r.req.effectiveFrom!).sort()

  return (
    <div className="stack-lg">
      <Tabs
        variant="pills"
        value={fw.id}
        onChange={setFwId}
        tabs={view.frameworks.map((f) => ({ key: f.id, label: f.shortName, count: f.requirements.length }))}
      />
      <Grid cols={5}>
        <Stat label="Met" value={sum.met} tone="success" hint={`${sum.pctMet}% incl. exclusions`} />
        <Stat label="Partly met" value={sum.partial} tone="warning" />
        <Stat label="Gaps" value={sum.gap} tone="danger" />
        <Stat label="Not assessed" value={sum.notAssessed} hint={sum.noControl ? `+${sum.noControl} outside the control set` : undefined} />
        <Stat label="Average maturity" value={sum.avgMaturity ?? '—'} unit="/5" hint={sum.excluded ? `${sum.excluded} excluded` : 'of assessed controls'} />
      </Grid>
      {upcomingCount > 0 && (
        <Callout tone="warning" icon={CalendarClock} title={`${upcomingCount} of ${fw.requirements.length} ${fw.shortName} requirements are upcoming`}>
          They apply from {fmtShortDate(firstUpcoming[0])}
          {firstUpcoming[firstUpcoming.length - 1] !== firstUpcoming[0] ? ` to ${fmtShortDate(firstUpcoming[firstUpcoming.length - 1])}` : ''}. They are marked <strong>Upcoming</strong> but you can assess them now — most of the work has to be done before the date.
        </Callout>
      )}
      {sum.noControl > 0 && (
        <Callout tone="neutral" icon={Info}>
          {sum.noControl} {fw.shortName} clauses are pure management-system items that the privacy control set does not cover (for example ISMS scope and internal audit planning). They stay in your ISMS; you can also mark them not applicable here.
        </Callout>
      )}
      <Toolbar right={<span className="small muted">{rows.length} shown</span>}>
        <SearchInput value={q} onChange={setQ} placeholder={`Search ${fw.shortName} requirements…`} />
        <Select value={status} onChange={setStatus} options={STATUS_FILTERS} allowEmpty={false} style={{ width: 200 }} />
      </Toolbar>
      <Table
        rows={rows}
        rowKey={(r) => r.req.id}
        onRowClick={(r) => setDetail(r)}
        columns={[
          { key: 'ref', label: 'Ref', width: 110, render: (r) => <span className="mono small">{r.req.ref}</span>, sort: (r) => r.req.ref },
          {
            key: 'title',
            label: 'Requirement',
            render: (r) => (
              <div>
                <div className="strong small">{r.req.title}</div>
                <div className="tiny muted truncate" style={{ maxWidth: 460 }}>
                  {r.req.text}
                </div>
              </div>
            ),
            sort: (r) => r.req.title,
          },
          { key: 'controls', label: 'Controls', width: 90, align: 'center', render: (r) => <span className="small">{r.controls.length || '—'}</span>, sort: (r) => r.controls.length },
          { key: 'maturity', label: 'Weakest', width: 120, render: (r) => <MaturityMeter value={r.maturity} />, sort: (r) => r.maturity ?? -1 },
          {
            key: 'status',
            label: 'Status',
            width: 190,
            render: (r) => (
              <div className="row-wrap" style={{ gap: 4 }}>
                <ReqStatusPill status={r.status} />
                {r.exclusion?.data.status === 'pending' && (
                  <Badge tone="info" size="sm">
                    Exclusion pending
                  </Badge>
                )}
              </div>
            ),
            sort: (r) => r.status,
          },
          {
            key: 'applies',
            label: 'Applies',
            width: 150,
            render: (r) =>
              r.upcoming ? (
                <Badge tone="warning" size="sm" icon={CalendarClock} title={`${daysLeft(r.req.effectiveFrom!)} days left`}>
                  Upcoming · {fmtShortDate(r.req.effectiveFrom)}
                </Badge>
              ) : (
                <span className="small muted">In force</span>
              ),
            sort: (r) => r.req.effectiveFrom || '',
          },
        ]}
      />
      {fw.id === view.frameworks[view.frameworks.length - 1]?.id && custom.length > 0 && (
        <div className="stack-sm">
          <div className="small strong">The client's own requirements</div>
          <Table
            dense
            rows={custom}
            columns={[
              { key: 'title', label: 'Requirement', render: (r: any) => <div><div className="small strong">{r.data.title}</div><div className="tiny muted">{r.data.text}</div></div> },
              { key: 'domain', label: 'Domain', width: 140 },
              { key: 'status', label: 'Status', width: 120, render: (r: any) => <Badge size="sm">{r.data.status || 'active'}</Badge> },
            ]}
          />
        </div>
      )}

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        width={680}
        title={detail ? `${detail.fw.shortName} ${detail.req.ref} — ${detail.req.title}` : ''}
        subtitle={detail ? <ReqStatusPill status={detail.status} /> : null}
        footer={
          detail && !detail.exclusion ? (
            <>
              <div className="grow" />
              <Button icon={Ban} onClick={() => { setExcluding(detail); setDetail(null) }}>
                Mark not applicable
              </Button>
            </>
          ) : undefined
        }
      >
        {detail && (
          <div className="stack">
            <div className="small" style={{ color: 'var(--text-2)' }}>
              {detail.req.text}
            </div>
            {detail.upcoming && (
              <Callout tone="warning" icon={CalendarClock}>
                Applies from {fmtShortDate(detail.req.effectiveFrom)} — {daysLeft(detail.req.effectiveFrom!)} days from today.
              </Callout>
            )}
            <div className="small strong">Controls that satisfy it ({detail.controls.length})</div>
            {detail.controls.length ? (
              <Table
                dense
                rows={detail.controls}
                rowKey={(c) => c.control.id}
                onRowClick={(c) => { setDetail(null); onOpenControl(c) }}
                columns={[
                  { key: 'title', label: 'Control', render: (c) => <span className="small strong">{c.control.title}</span> },
                  { key: 'status', label: 'Status', width: 150, render: (c) => <ControlStatusPill status={c.status} /> },
                  { key: 'maturity', label: 'Maturity', width: 120, render: (c) => <MaturityMeter value={c.maturity} /> },
                ]}
              />
            ) : (
              <div className="small muted">No control in the library maps to this clause.</div>
            )}
            {detail.exclusion && <ExclusionCard ex={detail.exclusion} />}
          </div>
        )}
      </Modal>
      <ExclusionModal row={excluding} assessmentId={assessmentId} onClose={() => setExcluding(null)} />
    </div>
  )
}

function ExclusionCard({ ex }: { ex: { id: string; data: GapExclusion } }) {
  const d = ex.data
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12 }} className="stack-sm">
      <div className="row">
        <span className="small strong grow">Marked not applicable by {d.recordedBy}</span>
        <VerdictBadge v={d.aiVerdict} />
        <Badge tone={d.status === 'approved' ? 'success' : d.status === 'rejected' ? 'danger' : 'info'} size="sm">
          {d.status === 'pending' ? `Waiting for ${d.approverName}` : d.status === 'approved' ? `Approved by ${d.decidedBy}` : `Rejected by ${d.decidedBy}`}
        </Badge>
      </div>
      <div className="small">"{d.justification}"</div>
      <div className="tiny muted">AI: {d.aiReason}</div>
      <div className="tiny muted">Review by {fmtShortDate(d.reviewDate)}</div>
    </div>
  )
}

export function ExclusionModal({ row, assessmentId, onClose }: { row: ReqRow | null; assessmentId: string; onClose: () => void }) {
  const [text, setText] = useState('')
  const [approver, setApprover] = useState('')
  const [review, setReview] = useState(() => new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10))
  const [check, setCheck] = useState<{ verdict: string; reason: string; suggestion: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const checkExclusion = useAction('gap', 'checkExclusion')
  const propose = useAction('gap', 'proposeExclusion')
  const { me } = useMe()
  const len = text.trim().length
  const na = /\bn\s*\/\s*a\b/i.test(text)
  const reset = () => {
    setText('')
    setApprover('')
    setCheck(null)
    onClose()
  }
  if (!row) return null
  const problems: string[] = []
  if (len < 80) problems.push(`at least 80 characters (${len} so far)`)
  if (na) problems.push("no 'N/A' — write the reason in full")
  if (!approver) problems.push('a named approver')
  return (
    <Modal
      open={!!row}
      onClose={reset}
      width={640}
      icon={Ban}
      title={`Mark ${row.fw.shortName} ${row.req.ref} not applicable`}
      subtitle={row.req.title}
      footer={
        <>
          <span className="tiny muted grow">{problems.length ? `Still needed: ${problems.join(', ')}.` : 'Ready to send for approval.'}</span>
          <Button variant="ghost" onClick={reset}>
            Cancel
          </Button>
          <Button
            variant="ai"
            icon={Sparkles}
            loading={checking}
            disabled={len < 20}
            onClick={async () => {
              setChecking(true)
              try {
                setCheck(await checkExclusion({ assessmentId, requirementId: row.req.id, justification: text, approverPersonId: approver, reviewDate: review }))
              } finally {
                setChecking(false)
              }
            }}
          >
            Check with AI
          </Button>
          <Button
            variant="primary"
            disabled={problems.length > 0}
            onClick={async () => {
              const rec: any = await propose({ assessmentId, requirementId: row.req.id, justification: text, approverPersonId: approver, reviewDate: review })
              toast(`Sent to ${rec.data.approverName} for approval — AI judged it "${rec.data.aiVerdict}"`)
              reset()
            }}
          >
            Send for approval
          </Button>
        </>
      }
    >
      <div className="stack">
        <Callout tone="info">
          Explain the <strong>fact</strong> that makes this requirement not apply, how it was <strong>checked</strong>, and when it will be <strong>looked at again</strong>. Someone other than you must approve it.
        </Callout>
        <Field label="Justification" required hint={<span style={{ color: len >= 80 && !na ? 'var(--success)' : undefined }}>{len} / 80 characters minimum{na ? " · 'N/A' is not accepted" : ''}</span>}>
          <TextArea value={text} onChange={(v) => { setText(v); setCheck(null) }} rows={5} placeholder="e.g. Nirvaya has not been notified as a Significant Data Fiduciary under s.10(1). We check MeitY notifications monthly and will re-assess within 30 days of any notification." />
        </Field>
        <div className="row-wrap" style={{ gap: 12 }}>
          <div style={{ flex: 2, minWidth: 220 }}>
            <Field label="Approver" required hint={me?.user ? `Not you (${me.user.name})` : undefined}>
              <PersonSelect value={approver} onChange={setApprover} employeesOnly placeholder="Who approves this?" />
            </Field>
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <Field label="Review date">
              <DateInput value={review} onChange={setReview} />
            </Field>
          </div>
        </div>
        {(checking || check) && (
          <AiCard title="AI check of the justification" loading={checking} reason={check?.reason} confidence={check ? (check.verdict === 'acceptable' ? 0.82 : check.verdict === 'weak' ? 0.66 : 0.78) : null}>
            {check && (
              <div className="stack-sm">
                <div className="row">
                  <VerdictBadge v={check.verdict} />
                  <span className="small">
                    {check.verdict === 'acceptable' ? 'An auditor could accept this.' : check.verdict === 'weak' ? 'Could pass, but strengthen it first.' : 'Unlikely to survive an audit.'}
                  </span>
                </div>
                {check.verdict !== 'acceptable' && check.suggestion && (
                  <div className="stack-sm">
                    <div className="small strong">Suggested wording</div>
                    <div className="small" style={{ background: 'var(--surface-2)', borderRadius: 6, padding: 8 }}>
                      {check.suggestion}
                    </div>
                    <div>
                      <Button size="sm" variant="ai" icon={Check} onClick={() => { setText(check.suggestion); setCheck(null); toast('Wording replaced — check the facts are true before sending', 'ai') }}>
                        Use this wording
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </AiCard>
        )}
      </div>
    </Modal>
  )
}

export function ExclusionsTab({ view, exclusions }: { view: GapView; exclusions: Array<{ id: string; data: GapExclusion; createdAt?: string }> }) {
  const decide = useAction('gap', 'decideExclusion')
  const withdraw = useAction('gap', 'withdrawExclusion')
  const remind = useAction('gap', 'remindApprover')
  const { me } = useMe()
  const myName = me?.user?.name || ''
  const fwName = (id: string) => view.frameworks.find((f) => f.id === id)?.shortName || id
  const reqOf = (id: string) => {
    for (const rows of Object.values(view.reqRows)) {
      const hit = rows.find((r) => r.req.id === id)
      if (hit) return hit.req
    }
    return null
  }
  if (!exclusions.length) return <EmptyState icon={Ban} title="No exclusions" text="Open a requirement in the By law tab and choose “Mark not applicable” to exclude it with a justification." />
  const pending = exclusions.filter((e) => e.data.status === 'pending').length
  return (
    <div className="stack">
      <Callout tone="info">
        A requirement can only be marked not applicable with a justification of at least 80 characters, a named approver who is not the person recording it, and a review date. The AI rates each justification <strong>acceptable</strong>, <strong>weak</strong> or <strong>reject</strong>; a person always decides.
        {pending ? ` ${pending} waiting for approval.` : ''}
      </Callout>
      <Table
        rows={exclusions}
        columns={[
          {
            key: 'req',
            label: 'Requirement',
            width: 230,
            render: (e) => (
              <div>
                <div className="small strong">
                  {fwName(e.data.frameworkId)} {reqOf(e.data.requirementId)?.ref}
                </div>
                <div className="tiny muted">{reqOf(e.data.requirementId)?.title}</div>
              </div>
            ),
          },
          { key: 'justification', label: 'Justification', render: (e) => <div className="small" style={{ maxWidth: 420 }}>{e.data.justification}</div> },
          { key: 'aiVerdict', label: 'AI judgement', width: 170, render: (e) => <div className="stack-sm"><VerdictBadge v={e.data.aiVerdict} /><span className="tiny muted" title={e.data.aiReason}>{e.data.aiReason.slice(0, 90)}{e.data.aiReason.length > 90 ? '…' : ''}</span></div> },
          { key: 'approverName', label: 'Approver', width: 130, render: (e) => <span className="small">{e.data.approverName}</span> },
          { key: 'reviewDate', label: 'Review by', width: 110, render: (e) => <span className="small">{fmtShortDate(e.data.reviewDate)}</span> },
          {
            key: 'status',
            label: 'Decision',
            width: 200,
            render: (e) =>
              e.data.status === 'pending' && e.data.recordedBy === myName ? (
                <div className="stack-sm">
                  <span className="tiny muted">Waiting for {e.data.approverName} — you recorded it, so someone else decides.</span>
                  <div>
                    <Button size="sm" onClick={async () => { const r: any = await remind({ id: e.id }); toast(`Reminder sent to ${r.to}`) }}>
                      Send a reminder
                    </Button>
                  </div>
                </div>
              ) : e.data.status === 'pending' ? (
                <div className="row-wrap" style={{ gap: 6 }}>
                  <Button size="sm" variant="primary" icon={Check} onClick={async () => { await decide({ id: e.id, decision: 'approved' }); toast('Exclusion approved') }}>
                    Approve
                  </Button>
                  <Button size="sm" variant="ghost" icon={X} onClick={async () => { await decide({ id: e.id, decision: 'rejected' }); toast('Exclusion rejected — the requirement stays in scope', 'info') }}>
                    Reject
                  </Button>
                </div>
              ) : (
                <div className="row-wrap" style={{ gap: 6 }}>
                  <Badge tone={e.data.status === 'approved' ? 'success' : 'danger'} size="sm">
                    {e.data.status === 'approved' ? 'Approved' : 'Rejected'} · {e.data.decidedBy}
                  </Badge>
                  <ConfirmButton variant="ghost" size="sm" confirm="Withdraw this exclusion? The requirement goes back into scope." confirmLabel="Withdraw" onConfirm={async () => { await withdraw({ id: e.id }); toast('Exclusion withdrawn', 'info') }}>
                    Withdraw
                  </ConfirmButton>
                </div>
              ),
          },
        ]}
      />
    </div>
  )
}
